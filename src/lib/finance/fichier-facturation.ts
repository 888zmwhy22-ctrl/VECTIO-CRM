/**
 * =============================================================================
 *  Connecteur « export de facturation » — factures, lignes, encaissements
 * =============================================================================
 *  Le pendant de `fichier-paie.ts`, côté vente. Il lit un export de factures
 *  déposé — Qonto, Pennylane, ou un tableau de suivi — et rend exactement les
 *  mêmes types que le connecteur d'API rendra. C'est ce qui permet de tout
 *  exercer en local, sans aucun compte (principe 10).
 *
 *  UNE FACTURE TIENT SUR PLUSIEURS LIGNES DU FICHIER, et c'est le point
 *  technique de ce fichier. Un export de facturation a une ligne par
 *  PRESTATION : trois lignes consécutives portent le même numéro de facture,
 *  le même client, la même date, et trois intitulés différents. Le connecteur
 *  les regroupe par identifiant de facture. Les traiter à plat produirait
 *  trois factures et multiplierait le chiffre d'affaires par trois — l'erreur
 *  la plus coûteuse qu'un connecteur de ce genre puisse commettre.
 *
 *  LE MONTANT HORS TAXES EST CALCULÉ SI LE FICHIER NE LE DONNE PAS, par somme
 *  des lignes. Ce n'est pas une commodité : la documentation de Qonto ne
 *  prévoit AUCUN total HT au niveau de la facture — seulement `total_amount`,
 *  `vat_amount`, et un `subtotal` par ligne. Le connecteur d'API fera donc la
 *  même somme, avec le même code de préférence, pour que les deux chemins
 *  tombent sur le même chiffre (règle 21).
 *
 *  LECTURE SEULE (règle 26) : rien ne repart vers Qonto.
 * =============================================================================
 */

import { proposerCorrespondance } from "@/lib/import/champs-importables";
import { lireFichier } from "@/lib/import/lecteur-fichier";
import { lireDate, valeurChamp } from "@/lib/import/noyau-import";
import {
  COLONNES_FACTURES,
  COLONNES_PAIEMENTS,
  COLONNES_TIERS,
} from "@/lib/finance/colonnes";
import {
  cleFacture,
  clePaiement,
  cleTiers,
  lecture,
  refus,
  type ExportDepose,
  type LigneEcartee,
  type LigneFacture,
  type LignePaiement,
  type Periode,
  type PosteFacture,
  type SourceFacturation,
  type TiersExterne,
} from "@/lib/finance/source";
import {
  lireCentiemes,
  lireMontantCentimes,
  lireTauxCentiemes,
} from "@/lib/finance/valeurs";
import type { StatutFacture } from "@/lib/referentiels";
import { normaliser } from "@/lib/utils";

/**
 * Traductions EXACTES, pour la même raison que dans `fichier-paie.ts` :
 * « unpaid » CONTIENT « paid ». Une correspondance en sous-chaîne lirait
 * « payée » là où le fournisseur écrit « impayée », et le CA facturé
 * deviendrait du CA encaissé. On ne reconnaît donc que des valeurs entières.
 */
const STATUTS_FACTURE_RECONNUS: Record<string, StatutFacture> = {
  // Qonto : draft | unpaid | paid | canceled.
  draft: "BROUILLON",
  unpaid: "A_PAYER",
  paid: "PAYEE",
  canceled: "ANNULEE",
  cancelled: "ANNULEE",
  // Écritures françaises.
  brouillon: "BROUILLON",
  "a payer": "A_PAYER",
  impayee: "A_PAYER",
  "en attente": "A_PAYER",
  payee: "PAYEE",
  reglee: "PAYEE",
  annulee: "ANNULEE",
  avoir: "ANNULEE",
};

function lireStatutFacture(valeur: string | null): StatutFacture | null {
  if (!valeur) return null;
  return STATUTS_FACTURE_RECONNUS[normaliser(valeur)] ?? null;
}

/** Bornes incluses, sur la date d'émission. */
function dansLaPeriode(date: Date, { du, au }: Periode): boolean {
  return date >= du && date <= au;
}

/** Ce qu'on accumule pour une facture, le temps de lire toutes ses lignes. */
type FactureEnCours = {
  facture: LigneFacture;
  /** Montant HT lu dans le fichier, s'il y était : il l'emporte sur la somme. */
  htDeclare: number | null;
  ttcDeclare: number | null;
  tvaDeclaree: number | null;
};

export function sourceFacturationFichier({ outil, chemin }: ExportDepose): SourceFacturation {
  return {
    outil,

    async lireTiers() {
      const feuille = await lireFichier(chemin);
      const correspondance = proposerCorrespondance(feuille.enTetes, COLONNES_TIERS);

      const lignes: TiersExterne[] = [];
      const ecartees: LigneEcartee[] = [];

      feuille.lignes.forEach((ligne, index) => {
        const repere = `ligne ${index + 2}`;
        const valeur = (cle: string) => valeurChamp(ligne, correspondance, cle);

        const nom = valeur("nom");
        if (!nom) {
          ecartees.push({ repere, motif: "Aucun nom de client : la ligne ne désigne personne." });
          return;
        }

        // Sans identifiant chez l'outil, le nom normalisé fait la clé : moins
        // sûr qu'un identifiant, mais stable d'un export à l'autre, donc
        // idempotent. C'est ce que la clé demande.
        const tiersExterneId = valeur("tiersExterneId") ?? normaliser(nom);

        lignes.push({
          source: outil,
          sourceExterneId: cleTiers(outil, tiersExterneId),
          tiersExterneId,
          nom,
          email: valeur("email"),
          numeroTva: valeur("numeroTva"),
          identifiantFiscal: valeur("identifiantFiscal"),
          ville: valeur("ville"),
          codePays: valeur("codePays"),
        });
      });

      return lecture(lignes, ecartees);
    },

    async lireFactures(periode: Periode) {
      const feuille = await lireFichier(chemin);
      const correspondance = proposerCorrespondance(feuille.enTetes, COLONNES_FACTURES);

      const ecartees: LigneEcartee[] = [];
      // Map, donc ordre d'apparition conservé : les factures sortent dans
      // l'ordre du fichier, ce qui rend un bilan lisible à côté de l'export.
      const enCours = new Map<string, FactureEnCours>();

      feuille.lignes.forEach((ligne, index) => {
        const repere = `ligne ${index + 2}`;
        const valeur = (cle: string) => valeurChamp(ligne, correspondance, cle);

        const numero = valeur("numero");
        const identifiant = valeur("factureExterneId") ?? numero;
        if (!identifiant) {
          ecartees.push({
            repere,
            motif: "Ni identifiant ni numéro de facture : la ligne se dédoublerait à chaque import.",
          });
          return;
        }

        const poste = lirePoste(valeur);

        const dejaVue = enCours.get(identifiant);
        if (dejaVue) {
          // Ligne suivante de la même facture : on n'ajoute que la prestation.
          if (poste) dejaVue.facture.postes.push(poste);
          return;
        }

        const emiseLe = lireDate(valeur("emiseLe"));
        if (!emiseLe) {
          ecartees.push({
            repere,
            motif: `Facture ${numero ?? identifiant} : date d'émission absente ou illisible.`,
          });
          return;
        }

        if (!dansLaPeriode(emiseLe, periode)) return;

        const payeeLe = lireDate(valeur("payeeLe"));
        const statutLu = lireStatutFacture(valeur("statut"));

        enCours.set(identifiant, {
          htDeclare: lireMontantCentimes(valeur("montantHt")),
          ttcDeclare: lireMontantCentimes(valeur("montantTtc")),
          tvaDeclaree: lireMontantCentimes(valeur("montantTva")),
          facture: {
            source: outil,
            sourceExterneId: cleFacture(outil, identifiant),
            factureExterneId: identifiant,
            numero,
            tiersExterneId: valeur("tiersExterneId"),
            tiersExterneNom: valeur("tiersExterneNom"),
            tiersNumeroTva: valeur("tiersNumeroTva"),
            tiersIdentifiantFiscal: valeur("tiersIdentifiantFiscal"),
            tiersEmail: valeur("tiersEmail"),
            emiseLe,
            echeanceLe: lireDate(valeur("echeanceLe")),
            prestationDu: lireDate(valeur("prestationDu")),
            prestationAu: lireDate(valeur("prestationAu")),
            // Remplis à la clôture, quand toutes les lignes sont connues.
            montantHtCentimes: 0,
            montantTvaCentimes: 0,
            montantTtcCentimes: 0,
            devise: valeur("devise")?.toUpperCase() ?? "EUR",
            // Une date de paiement sans statut écrit vaut « payée » : c'est
            // la seule lecture possible, et elle est sûre dans ce sens-là.
            statut: statutLu ?? (payeeLe ? "PAYEE" : "A_PAYER"),
            payeeLe,
            montantPayeCentimes: lireMontantCentimes(valeur("montantPaye")) ?? 0,
            reference: valeur("reference"),
            postes: poste ? [poste] : [],
          },
        });
      });

      const lignes: LigneFacture[] = [];

      for (const { facture, htDeclare, ttcDeclare, tvaDeclaree } of enCours.values()) {
        const sommeDesPostes = facture.postes.reduce(
          (total, poste) => total + poste.montantHtCentimes,
          0,
        );

        // L'ORDRE DE PRÉFÉRENCE COMPTE. Un montant écrit dans le fichier est
        // ce que le fournisseur a facturé ; une somme de lignes est une
        // reconstitution. On préfère donc toujours le premier, et on ne
        // reconstitue que ce qui manque.
        const ht = htDeclare ?? (facture.postes.length > 0 ? sommeDesPostes : null);
        const tva = tvaDeclaree ?? (ttcDeclare !== null && ht !== null ? ttcDeclare - ht : null);
        const ttc = ttcDeclare ?? (ht !== null ? ht + (tva ?? 0) : null);

        if (ht === null && ttc === null) {
          ecartees.push({
            repere: `facture ${facture.numero ?? facture.factureExterneId}`,
            motif: "Aucun montant lisible, ni sur la facture ni sur ses lignes.",
          });
          continue;
        }

        facture.montantHtCentimes = ht ?? (ttc as number) - (tva ?? 0);
        facture.montantTvaCentimes = tva ?? 0;
        facture.montantTtcCentimes = ttc ?? facture.montantHtCentimes;

        // Une facture marquée payée sans montant réglé : le montant payé est
        // le total. Qonto prévient que `amount_paid` vaut 0 sur une facture
        // marquée payée à la main — s'en tenir au champ ferait apparaître des
        // encours sur des factures réglées.
        if (facture.statut === "PAYEE" && facture.montantPayeCentimes === 0) {
          facture.montantPayeCentimes = facture.montantTtcCentimes;
        }

        lignes.push(facture);
      }

      return lecture(lignes, ecartees);
    },

    async lirePaiements(periode: Periode) {
      const feuille = await lireFichier(chemin);
      const correspondance = proposerCorrespondance(feuille.enTetes, COLONNES_PAIEMENTS);

      if (!Object.values(correspondance).includes("montant")) {
        return refus<LignePaiement>(
          "Aucune colonne de montant reconnue dans ce fichier : ce n'est pas un export d'encaissements. Attendu « Montant », « Amount » ou « Crédit ».",
        );
      }

      const lignes: LignePaiement[] = [];
      const ecartees: LigneEcartee[] = [];

      feuille.lignes.forEach((ligne, index) => {
        const repere = `ligne ${index + 2}`;
        const valeur = (cle: string) => valeurChamp(ligne, correspondance, cle);

        const recuLe = lireDate(valeur("recuLe"));
        const montantCentimes = lireMontantCentimes(valeur("montant"));

        if (!recuLe || montantCentimes === null) {
          ecartees.push({
            repere,
            motif: "Date ou montant d'encaissement illisible : sans les deux, la ligne n'est pas identifiable.",
          });
          return;
        }

        if (!dansLaPeriode(recuLe, periode)) return;

        // Un débit n'est pas un encaissement. Un relevé bancaire mélange les
        // deux sens, et compter les sorties en recettes doublerait le CA
        // encaissé — on les écarte en le disant.
        if (montantCentimes <= 0) {
          ecartees.push({
            repere,
            motif: "Montant négatif ou nul : un décaissement n'est pas un encaissement client.",
          });
          return;
        }

        const facture = valeur("factureExterneId");

        lignes.push({
          source: outil,
          sourceExterneId: clePaiement(outil, facture, recuLe, montantCentimes),
          factureExterneId: facture,
          recuLe,
          montantCentimes,
          libelle: valeur("libelle"),
        });
      });

      return lecture(lignes, ecartees);
    },
  };
}

/**
 * La prestation portée par une ligne du fichier, ou `null` si la ligne ne
 * décrit aucune prestation — le cas d'un export qui n'a qu'une ligne par
 * facture, sans détail.
 *
 * Le montant HT de la ligne est reconstitué par quantité × prix unitaire
 * quand il n'est pas donné : c'est ce qui permet de lire un export qui ne
 * porte que « 20,5 jours à 620 € ».
 */
function lirePoste(valeur: (cle: string) => string | null): PosteFacture | null {
  const intitule = valeur("poste.intitule");
  const quantiteCentiemes = lireCentiemes(valeur("poste.quantite"));
  const prixUnitaireCentimes = lireMontantCentimes(valeur("poste.prixUnitaire"));
  const montantLu = lireMontantCentimes(valeur("poste.montantHt"));

  if (!intitule && quantiteCentiemes === null && montantLu === null) return null;

  const montantCalcule =
    quantiteCentiemes !== null && prixUnitaireCentimes !== null
      ? // La quantité est en centièmes : on divise par 100 après le produit,
        // et on arrondit au centime. Diviser avant perdrait les décimales.
        Math.round((quantiteCentiemes * prixUnitaireCentimes) / 100)
      : null;

  const montantHtCentimes = montantLu ?? montantCalcule;
  if (montantHtCentimes === null) return null;

  return {
    intitule: intitule ?? "Prestation",
    description: valeur("poste.description"),
    quantiteCentiemes: quantiteCentiemes ?? 100,
    unite: valeur("poste.unite"),
    prixUnitaireCentimes: prixUnitaireCentimes ?? montantHtCentimes,
    montantHtCentimes,
    tauxTvaCentiemes: lireTauxCentiemes(valeur("poste.tauxTva")),
  };
}
