/**
 * =============================================================================
 *  Connecteur « export de paie » — CRA et coûts depuis un fichier
 * =============================================================================
 *  LE CHEMIN RÉEL, PAS UN PIS-ALLER. La page « How to become a partner » de
 *  Payfit annonce qu'elle n'accepte temporairement plus de nouvelles demandes
 *  d'intégration par API, sans délai annoncé, et le bac à sable n'est fourni
 *  qu'aux partenaires validés. Tant que cela dure, les jours travaillés et le
 *  coût employeur entrent dans le CRM par un export mensuel déposé. Le
 *  connecteur d'API, lui, produira les MÊMES clés et les mêmes types — c'est
 *  tout l'intérêt de l'interface.
 *
 *  IL REÇOIT DEUX FORMES DE FICHIER POUR LES COÛTS, parce que les deux
 *  existent :
 *
 *    · un rapport PAR SALARIÉ, avec une colonne « coût employeur » ;
 *    · le JOURNAL DE PAIE, une ligne par écriture comptable — numéro de
 *      compte, débit, crédit. C'est ce que rend `accounting-v2` de Payfit, et
 *      ce que produit son export comptable. Le coût se reconstitue alors en
 *      additionnant les DÉBITS des comptes de charges de personnel (classe 64
 *      du plan comptable), par salarié et par mois.
 *
 *  La présence d'une colonne de compte décide de la forme. Demander à
 *  l'utilisateur de remettre son fichier en forme serait absurde — c'est déjà
 *  le parti pris du moteur d'import de contacts.
 *
 *  UN MOIS ABSENT DU FICHIER N'EST PAS UN FICHIER VIDE. Si l'on demande
 *  octobre à un export de septembre, le connecteur REFUSE en nommant les mois
 *  qu'il contient. Rendre « zéro ligne » laisserait croire que personne n'a
 *  travaillé.
 *
 *  LECTURE SEULE (règle 26) : rien ne repart vers Payfit.
 * =============================================================================
 */

import { proposerCorrespondance } from "@/lib/import/champs-importables";
import { lireFichier } from "@/lib/import/lecteur-fichier";
import { valeurChamp, type Correspondance } from "@/lib/import/noyau-import";
import {
  COLONNES_COUTS,
  COLONNES_CRA,
  comptesChargesPersonnel,
  estChargeDePersonnel,
} from "@/lib/finance/colonnes";
import {
  cleCout,
  cleCra,
  lecture,
  refus,
  type ExportDepose,
  type LigneCout,
  type LigneCra,
  type LigneEcartee,
  type SourcePaie,
} from "@/lib/finance/source";
import { lireCentiemes, lireMois, lireMontantCentimes, type Mois } from "@/lib/finance/valeurs";
import type { StatutCra, UniteTemps } from "@/lib/referentiels";
import { normaliser } from "@/lib/utils";

/**
 * Traductions EXACTES, et non « contient ».
 *
 * `lireReferentielLibre` du noyau d'import cherche ses synonymes en
 * sous-chaîne, ce qui convient à « Freelance » mais serait un piège ici :
 * « unpaid » contient « paid ». Un statut deviné à l'envers ferait facturer
 * sur un CRA non validé, ou taire une alerte qui doit sonner.
 */
const STATUTS_CRA_RECONNUS: Record<string, StatutCra> = {
  saisi: "SAISI",
  // « déclaré » une fois normalisé : minuscules, sans accent.
  declare: "SAISI",
  "en cours": "SAISI",
  brouillon: "SAISI",
  draft: "SAISI",
  valide: "VALIDE",
  validee: "VALIDE",
  paye: "VALIDE",
  payee: "VALIDE",
  cloture: "VALIDE",
  paid: "VALIDE",
};

const UNITES_RECONNUES: Record<string, UniteTemps> = {
  jours: "JOURS",
  jour: "JOURS",
  j: "JOURS",
  days: "JOURS",
  day: "JOURS",
  heures: "HEURES",
  heure: "HEURES",
  h: "HEURES",
  hours: "HEURES",
  hour: "HEURES",
};

function lireStatutCra(valeur: string | null): StatutCra | null {
  if (!valeur) return null;
  return STATUTS_CRA_RECONNUS[normaliser(valeur)] ?? null;
}

function lireUnite(valeur: string | null): UniteTemps | null {
  if (!valeur) return null;
  return UNITES_RECONNUES[normaliser(valeur)] ?? null;
}

/**
 * Comment on désigne un salarié quand le fichier ne porte pas de matricule.
 *
 * Le nom normalisé fait alors la clé. C'est moins sûr qu'un `contractId` —
 * deux homonymes se confondraient —, mais c'est stable d'un export à l'autre,
 * donc idempotent, et c'est ce dont la clé a besoin. Le rapprochement vers un
 * consultant du CRM, lui, est une étape à part, et c'est une personne qui le
 * confirme.
 */
function identifiantSalarie(id: string | null, nom: string | null): string | null {
  if (id) return id;
  return nom ? normaliser(nom) : null;
}

/** Les mois présents dans un fichier, pour le message de refus. */
function moisDuFichier(lignes: string[][], correspondance: Correspondance): string[] {
  const mois = new Set<string>();
  for (const ligne of lignes) {
    const lu = lireMois(valeurChamp(ligne, correspondance, "mois"));
    if (lu) mois.add(lu);
  }
  return [...mois].sort();
}

function refusDeMois<T>(mois: Mois, presents: string[]) {
  if (presents.length === 0) {
    return refus<T>(
      "Aucun mois lisible dans ce fichier : la colonne « Mois » est absente ou vide. Attendu « 2026-09 », « 09/2026 » ou « 202609 ».",
    );
  }

  return refus<T>(
    `Ce fichier ne contient rien pour ${mois} ; il porte sur ${presents.join(", ")}. Déposez l'export du bon mois, ou demandez l'un de ceux-là.`,
  );
}

export function sourcePaieFichier({ outil, chemin }: ExportDepose): SourcePaie {
  return {
    outil,

    async lireCra(mois: Mois) {
      const feuille = await lireFichier(chemin);
      const correspondance = proposerCorrespondance(feuille.enTetes, COLONNES_CRA);

      const lignes: LigneCra[] = [];
      const ecartees: LigneEcartee[] = [];

      feuille.lignes.forEach((ligne, index) => {
        // Le numéro affiché est celui du fichier, en-tête comprise : c'est
        // celui que l'utilisateur verra en ouvrant son export.
        const repere = `ligne ${index + 2}`;
        const valeur = (cle: string) => valeurChamp(ligne, correspondance, cle);

        const moisLigne = lireMois(valeur("mois"));
        if (!moisLigne || moisLigne !== mois) return;

        const nom = valeur("salarieExterneNom");
        const salarieExterneId = identifiantSalarie(valeur("salarieExterneId"), nom);
        if (!salarieExterneId) {
          ecartees.push({
            repere,
            motif: "Ni identifiant de contrat ni nom de salarié : la ligne ne désigne personne.",
          });
          return;
        }

        // Les jours PAYÉS font foi quand ils existent : c'est sur eux qu'on
        // facture (voir `COLONNES_CRA`). Un statut écrit dans le fichier
        // l'emporte tout de même, parce qu'il est explicite.
        const payes = lireCentiemes(valeur("joursPayes"));
        const declares = lireCentiemes(valeur("joursTravailles"));
        const quantiteCentiemes = payes ?? declares;

        if (quantiteCentiemes === null) {
          ecartees.push({
            repere,
            motif: `Aucun temps travaillé lisible pour ${nom ?? salarieExterneId}.`,
          });
          return;
        }

        lignes.push({
          source: outil,
          sourceExterneId: cleCra(outil, salarieExterneId, moisLigne),
          salarieExterneId,
          salarieExterneNom: nom,
          mois: moisLigne,
          quantiteCentiemes,
          unite: lireUnite(valeur("unite")) ?? "JOURS",
          statut: lireStatutCra(valeur("statut")) ?? (payes !== null ? "VALIDE" : "SAISI"),
        });
      });

      if (lignes.length === 0 && ecartees.length === 0) {
        return refusDeMois<LigneCra>(mois, moisDuFichier(feuille.lignes, correspondance));
      }

      return lecture(lignes, ecartees);
    },

    async lireCouts(mois: Mois) {
      const feuille = await lireFichier(chemin);
      const correspondance = proposerCorrespondance(feuille.enTetes, COLONNES_COUTS);

      // La présence d'une colonne de compte comptable décide de la forme du
      // fichier : journal de paie d'un côté, rapport par salarié de l'autre.
      const estJournal = Object.values(correspondance).includes("compte");

      const ecartees: LigneEcartee[] = [];
      /** Coût cumulé par salarié : un journal a plusieurs écritures par personne. */
      const parSalarie = new Map<string, { nom: string | null; centimes: number }>();

      feuille.lignes.forEach((ligne, index) => {
        const repere = `ligne ${index + 2}`;
        const valeur = (cle: string) => valeurChamp(ligne, correspondance, cle);

        const moisLigne = lireMois(valeur("mois"));
        if (!moisLigne || moisLigne !== mois) return;

        const nom = valeur("salarieExterneNom");
        const salarieExterneId = identifiantSalarie(valeur("salarieExterneId"), nom);
        if (!salarieExterneId) {
          ecartees.push({
            repere,
            motif: "Ni identifiant de contrat ni nom de salarié : la ligne ne désigne personne.",
          });
          return;
        }

        let centimes: number | null;

        if (estJournal) {
          // Hors charges de personnel, l'écriture n'est pas un coût : la
          // passer n'est pas une erreur, c'est le tri qu'on attend. Les
          // CRÉDITS de ces mêmes écritures sont des dettes (classes 42 et
          // 43), pas des charges : les compter paierait deux fois.
          if (!estChargeDePersonnel(valeur("compte"))) return;
          centimes = lireMontantCentimes(valeur("debit"));
        } else {
          centimes = lireMontantCentimes(valeur("coutEmployeur"));
        }

        if (centimes === null) {
          ecartees.push({
            repere,
            motif: `Aucun montant lisible pour ${nom ?? salarieExterneId}.`,
          });
          return;
        }

        const cumul = parSalarie.get(salarieExterneId);
        if (cumul) {
          cumul.centimes += centimes;
          cumul.nom = cumul.nom ?? nom;
        } else {
          parSalarie.set(salarieExterneId, { nom, centimes });
        }
      });

      const lignes: LigneCout[] = [...parSalarie.entries()].map(
        ([salarieExterneId, { nom, centimes }]) => ({
          source: outil,
          sourceExterneId: cleCout(outil, salarieExterneId, mois),
          salarieExterneId,
          salarieExterneNom: nom,
          mois,
          coutCentimes: centimes,
        }),
      );

      if (lignes.length === 0 && ecartees.length === 0) {
        const presents = moisDuFichier(feuille.lignes, correspondance);
        if (!presents.includes(mois)) return refusDeMois<LigneCout>(mois, presents);

        // Le mois est bien là, mais rien n'en est sorti. Dans un journal de
        // paie, c'est presque toujours le même motif : les comptes ne
        // commencent pas par le préfixe attendu. Le dire évite de chercher
        // du côté du fichier alors que c'est la configuration qui parle.
        if (estJournal) {
          return refus<LigneCout>(
            `Le journal porte bien sur ${mois}, mais aucune écriture ne tombe sur un compte de charges de personnel (préfixes attendus : ${comptesChargesPersonnel().join(", ")}). Vérifiez FINANCE_COMPTES_CHARGES si votre plan comptable diffère.`,
          );
        }
      }

      return lecture(lignes, ecartees);
    },
  };
}
