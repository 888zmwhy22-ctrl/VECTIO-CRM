/**
 * =============================================================================
 *  Service — Synchroniser les outils financiers
 * =============================================================================
 *  Le seul endroit qui écrit dans les tables miroir. Il demande les données à
 *  un connecteur (`src/lib/finance/`), les compare à ce qui est déjà en base,
 *  et n'écrit que ce qui a changé.
 *
 *  QUATRE DÉCISIONS PORTENT CE FICHIER.
 *
 *  1. UN RAPPROCHEMENT N'EST JAMAIS ÉCRASÉ. `candidatId`, `compteId` et
 *     `missionId` sont des décisions humaines ; une synchronisation ne les
 *     touche pas. Ils n'apparaissent donc dans AUCUNE charge de mise à jour de
 *     ce fichier — pas par discipline, mais parce que le code qui les écrirait
 *     n'existe pas. C'est le genre de règle qu'on oublie une fois, et qui fait
 *     perdre à chaque nuit le travail de rapprochement de la veille.
 *
 *  2. ON N'ÉCRIT QUE CE QUI A CHANGÉ. Une resynchronisation d'un mois déjà
 *     lu ne doit rien réécrire : sans cela, `modifieLe` avancerait sur toutes
 *     les lignes à chaque passage et ne répondrait plus à la seule question
 *     qu'on lui pose — qu'est-ce qui a bougé depuis hier ? `synchroniseLe`
 *     porte donc la date de la synchronisation qui a ÉTABLI ce contenu, et
 *     « quand a-t-on lu septembre pour la dernière fois ? » se lit dans
 *     `synchros_financieres`, qui existe précisément pour cela.
 *
 *  3. RIEN NE SE SUPPRIME (règle 8, et règle 26 pour les miroirs). Une facture
 *     que le fournisseur ne rend plus — Qonto permet d'effacer un brouillon —
 *     reçoit `absenteDepuisLe` et sort des totaux. L'effacer ferait changer un
 *     chiffre d'affaires passé sans que rien ne l'explique. Et l'absence ne se
 *     constate QUE sur la fenêtre demandée : marquer absente une facture
 *     qu'on n'a pas cherchée serait un contresens.
 *
 *  4. LA TRACE SURVIT À L'ÉCHEC. La ligne de `synchros_financieres` est créée
 *     AVANT la lecture, en échec, et confirmée à la fin. Une synchronisation
 *     interrompue laisse donc une ligne en échec, visible — plutôt que rien du
 *     tout, qui se confondrait avec « personne n'a essayé ».
 *
 *  AUCUN CHEMIN DE FICHIER NE VIENT DE L'APPELANT. Un export déposé arrive en
 *  OCTETS, comme pour l'import de contacts, et le nom du fichier est
 *  reconstruit depuis l'identifiant de la synchronisation. Un chemin accepté
 *  d'un appelant d'API serait une lecture arbitraire du disque.
 * =============================================================================
 */

import { fonctionActive, refusFonctionEteinte } from "@/lib/interrupteurs";
import { db } from "@/lib/db";
import {
  enregistrerFichierDepose,
  supprimerFichierDepose,
  verifierFichier,
} from "@/lib/import/lecteur-fichier";
import { refusSourceFinanciere } from "@/lib/finance/aucune";
import {
  cleFacture,
  sourceFacturation,
  sourcePaie,
  identifiantsPayfit,
  identifiantsQonto,
  typeConnecteurFacturation,
  typeConnecteurPaie,
  type ExportDepose,
  type LigneCout,
  type LigneCra,
  type LigneEcartee,
  type LigneFacture,
  type LignePaiement,
  type Periode,
  type TypeConnecteur,
} from "@/lib/finance/source";
import { estObjetDePaie, SOURCE_SAISIE, type ObjetFinancier, type SourceFinanciere } from "@/lib/referentiels";
import { numeroNormalise } from "@/lib/services/finance-saisie";
import { schemaSynchroFinance } from "@/lib/validations";
import {
  echec,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { exigerDroit, peutSynchroniserFinance, refusSansFinance } from "@/lib/services/droits";
import { appliquerRapprochements } from "@/lib/services/rapprochements";

/**
 * Au-delà de ce délai, les chiffres d'un écran financier sont dits PÉRIMÉS.
 *
 * Six heures : assez pour qu'une journée de travail ne relance pas la lecture
 * à chaque ouverture d'écran, assez peu pour que personne ne lise le chiffre
 * d'affaires d'avant-hier en croyant voir celui d'aujourd'hui. Réglable sans
 * toucher au code, parce que la bonne valeur dépend du rythme de facturation
 * et qu'on ne la connaîtra qu'à l'usage.
 */
const FRAICHEUR_HEURES_PAR_DEFAUT = 6;

export function fraicheurHeures(): number {
  const brut = Number(process.env.FINANCE_FRAICHEUR_HEURES);
  return Number.isFinite(brut) && brut > 0 ? brut : FRAICHEUR_HEURES_PAR_DEFAUT;
}

/** Un export déposé, en octets — jamais un chemin. */
export type ExportFinancier = {
  outil: SourceFinanciere;
  nom: string;
  tailleOctets: number;
  contenu: ArrayBuffer;
};

export type Compteurs = {
  creees: number;
  modifiees: number;
  inchangees: number;
  /** Lignes que la source ne rend plus, marquées absentes sans être effacées. */
  absentes: number;
};

export type BilanSynchro = Compteurs & {
  synchroId: string;
  objet: ObjetFinancier;
  source: SourceFinanciere;
  connecteur: string;
  lignesLues: number;
  /** Nommées, jamais seulement comptées. */
  ecartees: LigneEcartee[];
  /**
   * Lignes de miroir que les rapprochements déjà confirmés ont rattachées.
   * C'est ce qui dit à l'écran « 14 lignes rattachées d'elles-mêmes ».
   */
  rattachees: number;
};

const AUCUN_COMPTEUR: Compteurs = { creees: 0, modifiees: 0, inchangees: 0, absentes: 0 };

/**
 * L'outil derrière un connecteur d'API. « fichier » n'y figure pas : c'est
 * celui qui dépose l'export qui déclare de quel outil il vient, et le deviner
 * d'après les colonnes ferait ranger une facture Pennylane sous Qonto.
 */
const OUTIL_DU_CONNECTEUR: Partial<Record<TypeConnecteur, SourceFinanciere>> = {
  payfit: "PAYFIT",
  qonto: "QONTO",
  pennylane: "PENNYLANE",
};

// -----------------------------------------------------------------------------
//  Comparer avant d'écrire
// -----------------------------------------------------------------------------

function memeValeur(a: unknown, b: unknown): boolean {
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  return a === b;
}

/**
 * Vrai si l'un des champs de `voulu` diffère de ce qui est en base.
 *
 * NE COMPARE QUE LES CHAMPS DE `voulu`, et c'est tout l'intérêt : les colonnes
 * de rapprochement n'y sont pas, donc elles n'entrent jamais dans la décision
 * d'écrire, et `synchroniseLe` non plus — sinon tout différerait toujours.
 */
function aChange(existant: Record<string, unknown>, voulu: Record<string, unknown>): boolean {
  return Object.entries(voulu).some(([cle, valeur]) => !memeValeur(existant[cle], valeur));
}

// -----------------------------------------------------------------------------
//  L'écriture, objet par objet
// -----------------------------------------------------------------------------

async function ecrireCra(lignes: LigneCra[], maintenant: Date): Promise<Compteurs> {
  const compteurs = { ...AUCUN_COMPTEUR };

  for (const ligne of lignes) {
    const contenu = {
      salarieExterneId: ligne.salarieExterneId,
      salarieExterneNom: ligne.salarieExterneNom,
      mois: ligne.mois,
      quantiteCentiemes: ligne.quantiteCentiemes,
      unite: ligne.unite,
      statut: ligne.statut,
      sourceExterne: ligne.source,
    };

    const existant = await db.craMensuel.findUnique({
      where: { sourceExterneId: ligne.sourceExterneId },
    });

    if (!existant) {
      await db.craMensuel.create({
        data: { ...contenu, sourceExterneId: ligne.sourceExterneId, synchroniseLe: maintenant },
      });
      compteurs.creees += 1;
      continue;
    }

    if (!aChange(existant, contenu)) {
      compteurs.inchangees += 1;
      continue;
    }

    await db.craMensuel.update({
      where: { id: existant.id },
      data: { ...contenu, synchroniseLe: maintenant },
    });
    compteurs.modifiees += 1;
  }

  // AUCUNE ABSENCE N'EST CONSTATÉE ICI, et c'est volontaire : un export de CRA
  // peut être partiel (une agence, une population), et marquer absents les
  // consultants qu'il ne contient pas effacerait leurs jours. Payfit corrige
  // un mois, il ne retire pas une ligne.
  return compteurs;
}

async function ecrireCouts(lignes: LigneCout[], maintenant: Date): Promise<Compteurs> {
  const compteurs = { ...AUCUN_COMPTEUR };

  for (const ligne of lignes) {
    const contenu = {
      salarieExterneId: ligne.salarieExterneId,
      salarieExterneNom: ligne.salarieExterneNom,
      mois: ligne.mois,
      coutCentimes: ligne.coutCentimes,
      sourceExterne: ligne.source,
    };

    const existant = await db.coutConsultant.findUnique({
      where: { sourceExterneId: ligne.sourceExterneId },
    });

    if (!existant) {
      await db.coutConsultant.create({
        data: { ...contenu, sourceExterneId: ligne.sourceExterneId, synchroniseLe: maintenant },
      });
      compteurs.creees += 1;
      continue;
    }

    if (!aChange(existant, contenu)) {
      compteurs.inchangees += 1;
      continue;
    }

    await db.coutConsultant.update({
      where: { id: existant.id },
      data: { ...contenu, synchroniseLe: maintenant },
    });
    compteurs.modifiees += 1;
  }

  return compteurs;
}

/** Clé externe d'une ligne de facture : celle de la facture, plus son rang. */
function cleLigneFacture(cleDeLaFacture: string, rang: number): string {
  return `${cleDeLaFacture}:ligne:${rang}`;
}

/**
 * LOT 17 — UNE FACTURE SAISIE À LA MAIN NE SE DOUBLE PAS. Quand Qonto rend une
 * facture dont le CRM n'a pas la clé mais qu'une facture SAISIE porte le même
 * numéro, c'est la même : Qonto ne fait que dire si elle est RÉGLÉE (statut,
 * date, montant payé, source du règlement). Rien d'autre n'est réécrit — la
 * saisie reste celle de qui l'a tapée —, et un montant différent est NOMMÉ
 * dans le bilan, jamais remplacé.
 *
 * Rend `null` quand aucune facture saisie ne porte ce numéro : la facture
 * s'écrit alors comme toute autre.
 */
async function cocherFactureSaisie(
  facture: LigneFacture,
  maintenant: Date,
  signalees: LigneEcartee[],
): Promise<"modifiee" | "inchangee" | null> {
  if (!facture.numero) return null;
  const numero = numeroNormalise(facture.numero);
  const candidates = await db.factureClient.findMany({
    where: { sourceExterne: SOURCE_SAISIE, numero: { not: null } },
    select: { id: true, numero: true, montantHtCentimes: true, statut: true, payeeLe: true, montantPayeCentimes: true, reglementSource: true },
  });
  const saisie = candidates.find((candidate) => candidate.numero !== null && numeroNormalise(candidate.numero) === numero);
  if (!saisie) return null;

  if (saisie.montantHtCentimes !== facture.montantHtCentimes) {
    signalees.push({
      repere: `Facture n° ${facture.numero}`,
      motif: `montant différent : ${(facture.montantHtCentimes / 100).toLocaleString("fr-FR")} € HT chez Qonto, ${(saisie.montantHtCentimes / 100).toLocaleString("fr-FR")} € HT saisis — la saisie n'est pas remplacée, à vérifier.`,
    });
  }
  if (facture.statut !== "PAYEE") return "inchangee";

  const reglement = {
    statut: "PAYEE",
    payeeLe: facture.payeeLe,
    montantPayeCentimes: facture.montantPayeCentimes,
    reglementSource: "QONTO",
  };
  if (
    saisie.statut === reglement.statut &&
    saisie.reglementSource === "QONTO" &&
    saisie.montantPayeCentimes === reglement.montantPayeCentimes &&
    (saisie.payeeLe?.getTime() ?? null) === (reglement.payeeLe?.getTime() ?? null)
  ) {
    return "inchangee";
  }
  await db.factureClient.update({ where: { id: saisie.id }, data: { ...reglement, synchroniseLe: maintenant } });
  return "modifiee";
}

async function ecrireFactures(
  lignes: LigneFacture[],
  periode: Periode,
  source: SourceFinanciere,
  maintenant: Date,
  signalees: LigneEcartee[] = [],
): Promise<Compteurs> {
  const compteurs = { ...AUCUN_COMPTEUR };

  for (const facture of lignes) {
    const dejaConnue = await db.factureClient.findUnique({
      where: { sourceExterneId: facture.sourceExterneId },
      select: { id: true },
    });
    if (!dejaConnue) {
      const cochee = await cocherFactureSaisie(facture, maintenant, signalees);
      if (cochee === "modifiee") {
        compteurs.modifiees += 1;
        continue;
      }
      if (cochee === "inchangee") {
        compteurs.inchangees += 1;
        continue;
      }
    }

    const contenu = {
      tiersExterneId: facture.tiersExterneId,
      tiersExterneNom: facture.tiersExterneNom,
      tiersNumeroTva: facture.tiersNumeroTva,
      tiersIdentifiantFiscal: facture.tiersIdentifiantFiscal,
      tiersEmail: facture.tiersEmail,
      numero: facture.numero,
      emiseLe: facture.emiseLe,
      echeanceLe: facture.echeanceLe,
      prestationDu: facture.prestationDu,
      prestationAu: facture.prestationAu,
      montantHtCentimes: facture.montantHtCentimes,
      montantTvaCentimes: facture.montantTvaCentimes,
      montantTtcCentimes: facture.montantTtcCentimes,
      devise: facture.devise,
      statut: facture.statut,
      payeeLe: facture.payeeLe,
      montantPayeCentimes: facture.montantPayeCentimes,
      reference: facture.reference,
      sourceExterne: facture.source,
      // Une facture réapparue chez le fournisseur revient dans les totaux.
      absenteDepuisLe: null,
    };

    const existante = await db.factureClient.findUnique({
      where: { sourceExterneId: facture.sourceExterneId },
      include: { lignes: { select: { id: true, sourceExterneId: true, absenteDepuisLe: true } } },
    });

    // La facture et ses lignes dans UNE transaction : une facture à moitié
    // écrite afficherait un total qui ne correspond à aucune de ses lignes.
    await db.$transaction(async (transaction) => {
      const factureId = existante
        ? existante.id
        : (
            await transaction.factureClient.create({
              data: {
                ...contenu,
                sourceExterneId: facture.sourceExterneId,
                synchroniseLe: maintenant,
              },
            })
          ).id;

      if (existante) {
        if (aChange(existante, contenu)) {
          await transaction.factureClient.update({
            where: { id: existante.id },
            data: { ...contenu, synchroniseLe: maintenant },
          });
          compteurs.modifiees += 1;
        } else {
          compteurs.inchangees += 1;
        }
      } else {
        compteurs.creees += 1;
      }

      const clesVues = new Set<string>();

      for (const [index, poste] of facture.postes.entries()) {
        const rang = index + 1;
        const cle = cleLigneFacture(facture.sourceExterneId, rang);
        clesVues.add(cle);

        const contenuLigne = {
          rang,
          intitule: poste.intitule,
          description: poste.description,
          quantiteCentiemes: poste.quantiteCentiemes,
          unite: poste.unite,
          prixUnitaireCentimes: poste.prixUnitaireCentimes,
          montantHtCentimes: poste.montantHtCentimes,
          tauxTvaCentiemes: poste.tauxTvaCentiemes,
          sourceExterne: facture.source,
          absenteDepuisLe: null,
        };

        const ligneExistante = existante?.lignes.find(
          (candidate) => candidate.sourceExterneId === cle,
        );

        if (!ligneExistante) {
          await transaction.ligneFactureClient.create({
            data: { ...contenuLigne, factureId, sourceExterneId: cle, synchroniseLe: maintenant },
          });
          continue;
        }

        // `missionId` n'est pas dans `contenuLigne` : le rapprochement d'une
        // ligne vers une mission survit à toutes les resynchronisations.
        await transaction.ligneFactureClient.update({
          where: { id: ligneExistante.id },
          data: { ...contenuLigne, synchroniseLe: maintenant },
        });
      }

      // Les lignes que la facture ne porte plus : la facture a été corrigée et
      // raccourcie chez le fournisseur.
      const disparues = (existante?.lignes ?? []).filter(
        (ligne) => !clesVues.has(ligne.sourceExterneId) && ligne.absenteDepuisLe === null,
      );

      if (disparues.length > 0) {
        await transaction.ligneFactureClient.updateMany({
          where: { id: { in: disparues.map((ligne) => ligne.id) } },
          data: { absenteDepuisLe: maintenant },
        });
        compteurs.absentes += disparues.length;
      }
    });
  }

  compteurs.absentes += await marquerFacturesAbsentes(lignes, periode, source, maintenant);
  return compteurs;
}

/**
 * Marque absentes les factures de la fenêtre demandée que la source ne rend
 * plus.
 *
 * L'ENSEMBLE À ÉCARTER EST CALCULÉ EN MÉMOIRE, puis écarté par `id: { in … }`.
 * C'est le remède que les pièges connus d'AGENTS.md prescrivent : un
 * `notIn` écrit directement en SQL vaut NULL — donc faux — dès qu'une colonne
 * facultative s'en mêle, et des lignes disparaîtraient au lieu d'être
 * exclues.
 *
 * SEULEMENT SUR LA FENÊTRE DEMANDÉE : une facture qu'on n'a pas cherchée n'est
 * pas une facture absente.
 */
async function marquerFacturesAbsentes(
  lignes: LigneFacture[],
  { du, au }: Periode,
  source: SourceFinanciere,
  maintenant: Date,
): Promise<number> {
  const vues = new Set(lignes.map((facture) => facture.sourceExterneId));

  const existantes = await db.factureClient.findMany({
    where: {
      sourceExterne: source,
      emiseLe: { gte: du, lte: au },
      absenteDepuisLe: null,
    },
    select: { id: true, sourceExterneId: true },
  });

  const aEcarter = existantes
    .filter((facture) => !vues.has(facture.sourceExterneId))
    .map((facture) => facture.id);

  if (aEcarter.length === 0) return 0;

  await db.$transaction([
    db.factureClient.updateMany({
      where: { id: { in: aEcarter } },
      data: { absenteDepuisLe: maintenant },
    }),
    // Ses lignes partent avec elle : une ligne encore active sous une facture
    // absente apparaîtrait dans le détail d'un total qui ne la contient plus.
    db.ligneFactureClient.updateMany({
      where: { factureId: { in: aEcarter }, absenteDepuisLe: null },
      data: { absenteDepuisLe: maintenant },
    }),
  ]);

  return aEcarter.length;
}

async function ecrirePaiements(lignes: LignePaiement[], maintenant: Date): Promise<Compteurs> {
  const compteurs = { ...AUCUN_COMPTEUR };

  for (const paiement of lignes) {
    /**
     * Le rattachement à une facture est AUTOMATIQUE quand la référence
     * correspond, et c'est le seul rapprochement que ce service se permette :
     * il ne devine rien, il résout une clé. Quand elle ne correspond à rien,
     * l'encaissement reste « non affecté » — visible, et rapprochable à la
     * main plus tard.
     */
    const facture = paiement.factureExterneId
      ? await db.factureClient.findUnique({
          where: { sourceExterneId: cleFacture(paiement.source, paiement.factureExterneId) },
          select: { id: true },
        })
      : null;

    const contenu = {
      factureId: facture?.id ?? null,
      factureExterneRef: paiement.factureExterneId,
      recuLe: paiement.recuLe,
      montantCentimes: paiement.montantCentimes,
      libelle: paiement.libelle,
      sourceExterne: paiement.source,
    };

    const existant = await db.paiement.findUnique({
      where: { sourceExterneId: paiement.sourceExterneId },
    });

    if (!existant) {
      await db.paiement.create({
        data: { ...contenu, sourceExterneId: paiement.sourceExterneId, synchroniseLe: maintenant },
      });
      compteurs.creees += 1;
      continue;
    }

    if (!aChange(existant, contenu)) {
      compteurs.inchangees += 1;
      continue;
    }

    await db.paiement.update({
      where: { id: existant.id },
      data: { ...contenu, synchroniseLe: maintenant },
    });
    compteurs.modifiees += 1;
  }

  // Pas d'absence non plus : un relevé bancaire ne se réécrit pas, un
  // encaissement reçu ne se dé-reçoit pas.
  return compteurs;
}

// -----------------------------------------------------------------------------
//  Le point d'entrée
// -----------------------------------------------------------------------------

export async function synchroniserFinance(
  entree: unknown,
  contexte: Contexte,
  fichier?: ExportFinancier,
): Promise<ResultatService<BilanSynchro>> {
  // Le droit AVANT tout : une synchronisation appelle un service extérieur et
  // réécrit les miroirs dont tous les tableaux de bord dépendent.
  // Lot 15 : la finance est réservée (`VOIR_FINANCE`).
  const refus = refusSansFinance(contexte) ?? exigerDroit(contexte, "creer", "SYNCHRO_FINANCE");
  if (refus) return refus;

  const valide = schemaSynchroFinance.safeParse(entree);
  if (!valide.success) return echecValidation(valide.error);
  const demande = valide.data;

  const paie = estObjetDePaie(demande.objet);
  const connecteur: TypeConnecteur = fichier
    ? "fichier"
    : paie
      ? typeConnecteurPaie()
      : typeConnecteurFacturation();

  const source = fichier?.outil ?? OUTIL_DU_CONNECTEUR[connecteur] ?? null;

  // Lot « Connexions API » : l'API Qonto a son interrupteur (règle 40), et
  // sans ses clés elle n'a parlé à personne — refus sans trace, comme
  // « rien n'est configuré ».
  if (connecteur === "payfit" && !fichier) {
    const eteinte = refusFonctionEteinte("CONNEXION_PAYFIT");
    if (eteinte) return eteinte;
    if (!identifiantsPayfit()) return echec(refusSourceFinanciere("paie", connecteur));
  }
  if (connecteur === "qonto" && !fichier) {
    const eteinte = refusFonctionEteinte("CONNEXION_QONTO");
    if (eteinte) return eteinte;
    if (!identifiantsQonto()) return echec(refusSourceFinanciere("facturation", connecteur));
  }

  if (!source) {
    // Rien n'a été appelé, rien n'est entré : on ne trace pas une
    // synchronisation qui n'a parlé à personne. Le message dit quoi renseigner,
    // ou quoi déposer.
    return echec(refusSourceFinanciere(paie ? "paie" : "facturation", connecteur));
  }

  if (fichier) {
    const verification = verifierFichier(
    fichier.nom,
    fichier.tailleOctets,
    fonctionActive("CONTROLE_CONTENU_FICHIERS") ? fichier.contenu : undefined,
  );
    if (!verification.valide) return echec(verification.message);
  }

  const maintenant = new Date();

  // La trace est créée EN ÉCHEC, et confirmée à la fin : une synchronisation
  // interrompue laisse une ligne visible, là où l'absence de ligne se
  // confondrait avec « personne n'a essayé ».
  const trace = await db.synchroFinanciere.create({
    data: {
      sourceExterne: source,
      connecteur,
      objet: demande.objet,
      demandeParId: contexte.utilisateurId,
      debutLe: maintenant,
    },
  });

  // Le fichier est nommé d'après la SYNCHRONISATION, jamais d'après ce que
  // l'appelant a envoyé : c'est ce qui rend un « ../ » dans un nom de fichier
  // sans effet (même protection que l'import de contacts).
  let chemin: string | null = null;
  if (fichier) {
    chemin = await enregistrerFichierDepose(trace.id, fichier.nom, fichier.contenu);
  }

  try {
    const depot: ExportDepose | undefined =
      chemin && fichier ? { outil: fichier.outil, chemin } : undefined;

    const lecture = await lireDepuisLaSource(demande, source, depot, maintenant);
    if (!lecture.succes) {
      await db.synchroFinanciere.update({
        where: { id: trace.id },
        data: { finLe: new Date(), succes: false, message: lecture.message },
      });
      return echec(lecture.message);
    }

    const { compteurs, lignesLues, ecartees } = lecture;

    /**
     * LES RAPPROCHEMENTS DÉJÀ CONFIRMÉS S'APPLIQUENT AUX NOUVELLES LIGNES.
     *
     * Sans cet appel, le CRA d'octobre arriverait « non affecté » alors que
     * celui de septembre a été rapproché la semaine dernière : il faudrait
     * refaire le même geste douze fois par an, donc on ne le ferait pas. C'est
     * ce qui transforme un rapprochement en décision durable.
     */
    const rattachees = await appliquerRapprochements();

    await db.synchroFinanciere.update({
      where: { id: trace.id },
      data: {
        finLe: new Date(),
        succes: true,
        lignesLues,
        lignesEcrites: compteurs.creees + compteurs.modifiees,
        lignesInchangees: compteurs.inchangees,
        lignesEcartees: ecartees.length,
      },
    });

    return reussite({
      synchroId: trace.id,
      objet: demande.objet,
      source,
      connecteur,
      lignesLues,
      ecartees,
      rattachees,
      ...compteurs,
    });
  } catch (erreur) {
    const message = erreur instanceof Error ? erreur.message : "Erreur inconnue";
    await db.synchroFinanciere.update({
      where: { id: trace.id },
      data: { finLe: new Date(), succes: false, message },
    });
    throw erreur;
  } finally {
    // Les données de paie et de facturation ne traînent pas sur le disque :
    // même discipline que l'import de contacts, qui efface son fichier.
    if (chemin) await supprimerFichierDepose(chemin);
  }
}

type LectureAboutie = {
  succes: true;
  compteurs: Compteurs;
  lignesLues: number;
  ecartees: LigneEcartee[];
};

/** Aiguille vers le bon connecteur et la bonne écriture, et rien d'autre. */
async function lireDepuisLaSource(
  demande: { objet: ObjetFinancier; mois: string | null; du: Date | null; au: Date | null },
  source: SourceFinanciere,
  depot: ExportDepose | undefined,
  /** Celle de la synchronisation qui appelle : sa trace et sa lecture concordent. */
  maintenant: Date,
): Promise<LectureAboutie | { succes: false; message: string }> {

  if (estObjetDePaie(demande.objet)) {
    const adaptateur = await sourcePaie(depot);
    // `mois` est garanti par le schéma pour ces deux objets.
    const mois = demande.mois!;

    if (demande.objet === "CRA") {
      const lecture = await adaptateur.lireCra(mois);
      if (!lecture.succes) return lecture;
      return {
        succes: true,
        compteurs: await ecrireCra(lecture.lignes, maintenant),
        lignesLues: lecture.lignes.length,
        ecartees: lecture.ecartees,
      };
    }

    const lecture = await adaptateur.lireCouts(mois);
    if (!lecture.succes) return lecture;
    return {
      succes: true,
      compteurs: await ecrireCouts(lecture.lignes, maintenant),
      lignesLues: lecture.lignes.length,
      ecartees: lecture.ecartees,
    };
  }

  const adaptateur = await sourceFacturation(depot);
  const periode: Periode = { du: demande.du!, au: demande.au! };

  if (demande.objet === "FACTURES") {
    const lecture = await adaptateur.lireFactures(periode);
    if (!lecture.succes) return lecture;
    const signalees: LigneEcartee[] = [];
    return {
      succes: true,
      compteurs: await ecrireFactures(lecture.lignes, periode, source, maintenant, signalees),
      lignesLues: lecture.lignes.length,
      ecartees: [...lecture.ecartees, ...signalees],
    };
  }

  const lecture = await adaptateur.lirePaiements(periode);
  if (!lecture.succes) return lecture;
  return {
    succes: true,
    compteurs: await ecrirePaiements(lecture.lignes, maintenant),
    lignesLues: lecture.lignes.length,
    ecartees: lecture.ecartees,
  };
}

// -----------------------------------------------------------------------------
//  « Synchro il y a deux heures »
// -----------------------------------------------------------------------------

export type EtatObjetSynchro = {
  objet: ObjetFinancier;
  /** Dernière lecture RÉUSSIE, ou `null` si l'objet n'a jamais été lu. */
  derniereLe: Date | null;
  /** Son âge en heures, arrondi. */
  ageHeures: number | null;
  /** Vrai au-delà du délai de fraîcheur, ou si rien n'a jamais été lu. */
  perimee: boolean;
  /** Un échec PLUS RÉCENT que la dernière réussite, s'il y en a eu un. */
  dernierEchecLe: Date | null;
  dernierEchecMessage: string | null;
};

export type EtatSynchro = {
  objets: EtatObjetSynchro[];
  /** Vrai si au moins un objet est périmé : de quoi afficher une pastille. */
  perimee: boolean;
  /**
   * Si la personne peut déclencher une lecture. Décidé ICI, pas dans l'écran :
   * le bouton se cache pour ne pas promettre ce qui refusera, et le service
   * revérifie de son côté (règle 15).
   */
  peutSynchroniser: boolean;
};

/**
 * De quand datent les chiffres, objet par objet.
 *
 * AUCUN DROIT EXIGÉ : cette fonction ne dit pas ce que les données contiennent,
 * seulement QUAND elles ont été lues. La cacher reviendrait à laisser quelqu'un
 * lire un tableau de bord sans savoir qu'il a trois jours — exactement ce que
 * cet écran sert à éviter.
 *
 * L'âge se compte en HEURES, et c'est l'un des rares endroits du CRM où une
 * division par 3 600 000 est juste : une heure fait toujours une heure, alors
 * qu'un jour civil ne fait pas toujours 24 heures (voir `joursEntre`).
 */
export async function lireEtatSynchro(
  contexte: Contexte,
  objets: readonly ObjetFinancier[] = ["CRA", "COUTS", "FACTURES", "PAIEMENTS"],
  maintenant = new Date(),
): Promise<EtatSynchro> {
  const limite = fraicheurHeures();

  const lignes = await Promise.all(
    objets.map(async (objet) => {
      const [reussie, echouee] = await Promise.all([
        db.synchroFinanciere.findFirst({
          where: { objet, succes: true },
          orderBy: { debutLe: "desc" },
          select: { debutLe: true },
        }),
        db.synchroFinanciere.findFirst({
          where: { objet, succes: false, finLe: { not: null } },
          orderBy: { debutLe: "desc" },
          select: { debutLe: true, message: true },
        }),
      ]);

      const derniereLe = reussie?.debutLe ?? null;
      const ageHeures = derniereLe
        ? Math.round((maintenant.getTime() - derniereLe.getTime()) / 3_600_000)
        : null;

      // Un échec ANTÉRIEUR à la dernière réussite n'intéresse personne : il a
      // été rattrapé. On ne signale que celui qui l'a suivie.
      const echecPlusRecent =
        echouee && (!derniereLe || echouee.debutLe > derniereLe) ? echouee : null;

      return {
        objet,
        derniereLe,
        ageHeures,
        perimee: ageHeures === null || ageHeures >= limite,
        dernierEchecLe: echecPlusRecent?.debutLe ?? null,
        dernierEchecMessage: echecPlusRecent?.message ?? null,
      };
    }),
  );

  return {
    objets: lignes,
    perimee: lignes.some((ligne) => ligne.perimee),
    peutSynchroniser: peutSynchroniserFinance(contexte),
  };
}
