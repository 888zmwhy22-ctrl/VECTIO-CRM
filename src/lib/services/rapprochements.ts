/**
 * =============================================================================
 *  Service — Rapprocher ce qui vient des outils financiers
 * =============================================================================
 *  Les miroirs disent « contrat c-001, 20,5 jours en septembre » ; le CRM
 *  connaît « Nathan Perrin, consultant ». Rapprocher, c'est établir une fois
 *  que les deux sont la même personne — et ne plus jamais le redemander.
 *
 *  TROIS IDÉES PORTENT CE FICHIER.
 *
 *  1. L'OUTIL PROPOSE, UNE PERSONNE CONFIRME (règle 24). Le moteur de
 *     `src/lib/finance/rapprochement.ts` classe des propositions et ne décide
 *     rien. Aucun seuil n'écrit tout seul : un rapprochement faux déplace du
 *     chiffre d'affaires d'un client vers un autre, et personne ne s'en
 *     aperçoit avant la fin du trimestre. Un rapprochement MANQUANT, lui, se
 *     voit tout de suite — il s'appelle « Non affecté ».
 *
 *  2. UNE CONFIRMATION EST UNE RÈGLE, pas un geste isolé. Elle s'applique
 *     immédiatement à toutes les lignes qui portent la même clé, et aux lignes
 *     que les synchronisations suivantes apporteront. C'est la différence entre
 *     un rapprochement qu'on fait une fois et un rapprochement qu'on refait
 *     chaque mois — donc qu'on ne fait pas.
 *
 *  3. RIEN NE S'OUBLIE, ON CORRIGE. Il n'y a pas de fonction pour supprimer
 *     une règle : se tromper de cible se répare en confirmant la bonne, ce qui
 *     re-pointe du même coup toutes les lignes déjà rattachées. Une règle
 *     supprimée laisserait des lignes rattachées par une décision qui
 *     n'existe plus — le pire des deux états.
 *
 *  CE N'EST PAS L'ÉCRAN D'UN INGÉNIEUR D'AFFAIRES. Le droit exigé est
 *  `SYNCHRO_FINANCE`, une permission des habilitations de pilotage. Toutes ont
 *  la lecture totale (`lectureTotale` dans `droits.ts`), donc aucun périmètre
 *  n'est à appliquer ici — et c'est cohérent, parce que rapprocher demande de
 *  voir TOUTES les factures, y compris celles des équipes voisines. Le
 *  cloisonnement reprend ses droits sur les tableaux de bord.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import {
  proposerCompte,
  proposerConsultant,
  proposerMission,
  type CompteConnu,
  type ConsultantConnu,
  type MissionConnue,
  type Proposition,
} from "@/lib/finance/rapprochement";
import { finQuiFaitFoi } from "@/lib/missions";
import { schemaRapprochement } from "@/lib/validations";
import type { OptionSimple } from "@/lib/options-formulaire";
import type { SourceFinanciere, TypeRapprochement } from "@/lib/referentiels";
import { nomComplet, normaliser } from "@/lib/utils";
import { manque } from "@/lib/manques";
import { resoudreManques } from "@/lib/services/manques";
import {
  avecManques,
  echec,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type EchecService,
  type ResultatService,
} from "@/lib/services/contexte";
import { exigerPermission, refusSansFinance } from "@/lib/services/droits";
import {
  journaliserCreation,
  journaliserModification,
  type ClientTransaction,
} from "@/lib/services/journal";

// -----------------------------------------------------------------------------
//  Les clés : écrites ici, et nulle part ailleurs
// -----------------------------------------------------------------------------

/**
 * La clé d'une règle, normalisée.
 *
 * NORMALISÉE PARCE QU'UN HUMAIN L'A TAPÉE quelque part : une référence de bon
 * de commande arrive en « MIS-0042 », « mis-0042 » ou « MIS 0042 » selon le
 * mois. Un identifiant de contrat, lui, est déjà technique — le normaliser ne
 * coûte rien et évite d'avoir deux chemins.
 */
export function cleDeRegle(valeur: string): string {
  return normaliser(valeur);
}

// -----------------------------------------------------------------------------
//  Ce qui reste à rapprocher
// -----------------------------------------------------------------------------

export type SalarieARapprocher = {
  sourceExterne: string;
  salarieExterneId: string;
  salarieExterneNom: string | null;
  /** Nombre de mois de CRA en attente, pour trier par urgence. */
  moisEnAttente: number;
  propositions: Proposition<ConsultantConnu>[];
};

export type ClientARapprocher = {
  sourceExterne: string;
  tiersExterneId: string | null;
  tiersExterneNom: string | null;
  numeroTva: string | null;
  identifiantFiscal: string | null;
  email: string | null;
  facturesEnAttente: number;
  /** Montant hors taxes non affecté, en centimes : l'enjeu, en euros. */
  montantHtCentimes: number;
  propositions: Proposition<CompteConnu>[];
};

export type FactureARapprocher = {
  factureId: string;
  sourceExterne: string;
  numero: string | null;
  compteNom: string | null;
  emiseLe: Date;
  montantHtCentimes: number;
  reference: string | null;
  /** Vrai si la référence permet de mémoriser le choix pour les mois suivants. */
  memorisable: boolean;
  propositions: Proposition<MissionConnue>[];
};

export type ARapprocher = {
  salaries: SalarieARapprocher[];
  clients: ClientARapprocher[];
  factures: FactureARapprocher[];
  /**
   * De quoi remplir les menus du choix À LA MAIN.
   *
   * RENDUS PAR LE SERVICE, et pas lus par l'écran : les missions sont
   * cloisonnées par périmètre (règle 17), et une page qui lirait `db.mission`
   * elle-même sortirait du seul endroit qui sait qui a le droit de voir quoi.
   * Ici, le droit `SYNCHRO_FINANCE` a déjà été exigé, et ceux qui l'ont ont la
   * lecture totale — rapprocher demande de voir toutes les factures, y compris
   * celles des équipes voisines.
   */
  options: {
    consultants: OptionSimple[];
    comptes: OptionSimple[];
    missions: OptionSimple[];
  };
  /** Pour une pastille, sans parcourir les trois listes. */
  total: number;
};

/**
 * Tout ce qui attend une décision, avec les propositions déjà classées.
 *
 * UNE SEULE LECTURE POUR LES TROIS SECTIONS : les mêmes consultants et les
 * mêmes comptes servent aux trois, et les relire trois fois n'apporterait
 * rien qu'un écran plus lent et trois chances de diverger.
 */
export async function listerARapprocher(contexte: Contexte): Promise<ResultatService<ARapprocher>> {
  // Rapprocher écrit, et ce qu'on écrit déplace des chiffres : même droit que
  // la synchronisation, vérifié ici comme à l'écriture.
  const refus = refusSansFinance(contexte) ?? exigerPermission(contexte, "FINANCE_RAPPROCHER");
  if (refus) return refus;

  const [craOrphelins, facturesOrphelines, facturesSansMission, consultants, comptes, contacts] =
    await Promise.all([
      db.craMensuel.findMany({
        where: { candidatId: null },
        select: { sourceExterne: true, salarieExterneId: true, salarieExterneNom: true, mois: true },
      }),
      db.factureClient.findMany({
        where: { compteId: null, absenteDepuisLe: null },
        select: {
          sourceExterne: true,
          tiersExterneId: true,
          tiersExterneNom: true,
          tiersNumeroTva: true,
          tiersIdentifiantFiscal: true,
          tiersEmail: true,
          montantHtCentimes: true,
        },
      }),
      // Une facture dont le client EST rapproché mais pas la mission : c'est
      // l'ordre naturel, et l'inverse n'a pas de sens — sans compte, aucune
      // mission n'est candidate.
      db.factureClient.findMany({
        where: { compteId: { not: null }, missionId: null, absenteDepuisLe: null },
        orderBy: { emiseLe: "desc" },
        select: {
          id: true,
          sourceExterne: true,
          numero: true,
          compteId: true,
          emiseLe: true,
          prestationDu: true,
          prestationAu: true,
          montantHtCentimes: true,
          reference: true,
          compte: { select: { nom: true } },
          lignes: {
            where: { absenteDepuisLe: null },
            orderBy: { rang: "asc" },
            select: { intitule: true, description: true },
          },
        },
      }),
      db.candidat.findMany({
        where: { ...ACTIF, anonymiseLe: null, statut: "CONSULTANT" },
        select: { id: true, prenom: true, nom: true, email: true },
      }),
      db.compte.findMany({ where: ACTIF, select: { id: true, nom: true, siren: true } }),
      db.contact.findMany({
        where: { ...ACTIF, email: { not: null } },
        select: { compteId: true, email: true },
      }),
    ]);

  // --- Les salariés, regroupés par contrat ---
  const parSalarie = new Map<string, SalarieARapprocher>();
  for (const cra of craOrphelins) {
    const cle = `${cra.sourceExterne}:${cra.salarieExterneId}`;
    const connu = parSalarie.get(cle);
    if (connu) {
      connu.moisEnAttente += 1;
      continue;
    }
    parSalarie.set(cle, {
      sourceExterne: cra.sourceExterne,
      salarieExterneId: cra.salarieExterneId,
      salarieExterneNom: cra.salarieExterneNom,
      moisEnAttente: 1,
      propositions: proposerConsultant(cra.salarieExterneNom, consultants),
    });
  }

  // --- Les clients, regroupés par identifiant (ou par nom, à défaut) ---
  const parClient = new Map<string, ClientARapprocher>();
  for (const facture of facturesOrphelines) {
    const cle = `${facture.sourceExterne}:${facture.tiersExterneId ?? normaliser(facture.tiersExterneNom ?? "")}`;
    const connu = parClient.get(cle);
    if (connu) {
      connu.facturesEnAttente += 1;
      connu.montantHtCentimes += facture.montantHtCentimes;
      continue;
    }
    parClient.set(cle, {
      sourceExterne: facture.sourceExterne,
      tiersExterneId: facture.tiersExterneId,
      tiersExterneNom: facture.tiersExterneNom,
      numeroTva: facture.tiersNumeroTva,
      identifiantFiscal: facture.tiersIdentifiantFiscal,
      email: facture.tiersEmail,
      facturesEnAttente: 1,
      montantHtCentimes: facture.montantHtCentimes,
      propositions: proposerCompte(
        {
          nom: facture.tiersExterneNom,
          numeroTva: facture.tiersNumeroTva,
          identifiantFiscal: facture.tiersIdentifiantFiscal,
          email: facture.tiersEmail,
        },
        comptes,
        contacts,
      ),
    });
  }

  // --- Les factures sans mission ---
  const missions = await lireMissionsCandidates(
    facturesSansMission.map((facture) => facture.compteId!).filter(Boolean),
  );

  const factures: FactureARapprocher[] = facturesSansMission.map((facture) => ({
    factureId: facture.id,
    sourceExterne: facture.sourceExterne,
    numero: facture.numero,
    compteNom: facture.compte?.nom ?? null,
    emiseLe: facture.emiseLe,
    montantHtCentimes: facture.montantHtCentimes,
    reference: facture.reference,
    memorisable: Boolean(facture.reference?.trim()),
    propositions: proposerMission(
      {
        compteId: facture.compteId,
        du: facture.prestationDu,
        au: facture.prestationAu,
        emiseLe: facture.emiseLe,
        // Tous les intitulés de la facture : le nom du consultant peut être
        // sur n'importe quelle ligne.
        intitule: facture.lignes
          .map((ligne) => [ligne.intitule, ligne.description].filter(Boolean).join(" "))
          .join(" · "),
      },
      missions,
    ),
  }));

  const salaries = [...parSalarie.values()].sort((a, b) => b.moisEnAttente - a.moisEnAttente);
  // Les clients par ENJEU décroissant : le montant non affecté, pas le nombre
  // de factures. Rapprocher d'abord ce qui pèse le plus sur les chiffres.
  const clients = [...parClient.values()].sort(
    (a, b) => b.montantHtCentimes - a.montantHtCentimes,
  );

  return reussite({
    salaries,
    clients,
    factures,
    options: {
      consultants: consultants
        .map((consultant) => ({
          id: consultant.id,
          libelle: nomComplet(consultant.prenom, consultant.nom),
        }))
        .sort((a, b) => a.libelle.localeCompare(b.libelle, "fr")),
      comptes: [...comptes]
        .map((compte) => ({ id: compte.id, libelle: compte.nom }))
        .sort((a, b) => a.libelle.localeCompare(b.libelle, "fr")),
      missions: await lireOptionsMissions(),
    },
    total: salaries.length + clients.length + factures.length,
  });
}

/**
 * Les missions, pour le menu de choix manuel.
 *
 * TOUTES LES MISSIONS, et non seulement celles des comptes déjà rapprochés :
 * quand la proposition se trompe, il faut pouvoir désigner autre chose. Le
 * libellé porte le client ET le consultant, parce qu'un même client a souvent
 * plusieurs missions et qu'« une mission chez Méridien » ne désigne rien.
 */
async function lireOptionsMissions(): Promise<OptionSimple[]> {
  const missions = await db.mission.findMany({
    where: ACTIF,
    orderBy: { demarragePrevuLe: "desc" },
    select: {
      id: true,
      compte: { select: { nom: true } },
      candidat: { select: { prenom: true, nom: true } },
    },
  });

  return missions.map((mission) => ({
    id: mission.id,
    libelle: `${mission.compte.nom} — ${nomComplet(mission.candidat.prenom, mission.candidat.nom)}`,
  }));
}

/**
 * Les missions des comptes concernés, réduites à ce que le moteur de
 * proposition demande.
 *
 * LA FIN QUI FAIT FOI EST CELLE DES AVENANTS SIGNÉS (`finQuiFaitFoi`) : une
 * mission prolongée jusqu'en mars couvre bien une facture de février, même si
 * sa date de fin d'origine était en janvier. Recalculer cette date ici plutôt
 * que de l'appeler ferait diverger deux endroits du CRM d'un avenant.
 */
async function lireMissionsCandidates(compteIds: string[]): Promise<MissionConnue[]> {
  if (compteIds.length === 0) return [];

  const missions = await db.mission.findMany({
    where: { ...ACTIF, compteId: { in: compteIds } },
    select: {
      id: true,
      compteId: true,
      demarragePrevuLe: true,
      demarrageReelLe: true,
      finPrevueLe: true,
      finReelleLe: true,
      candidat: { select: { prenom: true, nom: true } },
      renouvellements: { where: ACTIF, select: { finPrevueLe: true, signeLe: true } },
    },
  });

  return missions.map((mission) => ({
    id: mission.id,
    compteId: mission.compteId,
    consultant: mission.candidat,
    debut: mission.demarrageReelLe ?? mission.demarragePrevuLe,
    fin: mission.finReelleLe ?? finQuiFaitFoi(mission),
  }));
}

// -----------------------------------------------------------------------------
//  Confirmer
// -----------------------------------------------------------------------------

export type BilanRapprochement = {
  regleId: string;
  typeRapprochement: TypeRapprochement;
  /** Lignes de miroir que la règle vient de rattacher ou de re-pointer. */
  lignesRattachees: number;
};

/**
 * Confirme une correspondance, et l'applique.
 *
 * C'EST UN « UPSERT », PAS UNE CRÉATION : reconfirmer la même clé vers une
 * autre cible CORRIGE la règle et re-pointe tout ce qu'elle avait rattaché.
 * C'est la seule façon de se tromper sans dégât — et c'est pour cela qu'il n'y
 * a pas de fonction pour supprimer une règle.
 *
 * LA RÈGLE ET SON APPLICATION SONT DANS LA MÊME TRANSACTION, comme le journal
 * (règle 9) : une règle écrite dont l'application aurait échoué laisserait
 * l'écran annoncer un rapprochement que les chiffres ne connaîtraient pas.
 */
export async function confirmerRapprochement(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<BilanRapprochement>> {
  const refus = refusSansFinance(contexte) ?? exigerPermission(contexte, "FINANCE_RAPPROCHER");
  if (refus) return refus;

  const analyse = schemaRapprochement.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const demande = analyse.data;

  const cible = await verifierCible(demande.typeRapprochement, demande.cibleId);
  if ("succes" in cible) return cible;

  const cle = cleDeRegle(demande.cleExterne);
  if (cle === "") {
    return echec("Cette ligne n'a pas de clé stable : il n'y a rien à mémoriser.", {
      cleExterne: ["Clé extérieure absente."],
    });
  }

  const identite = {
    typeRapprochement: demande.typeRapprochement,
    sourceExterne: demande.sourceExterne,
    cleExterne: cle,
  };

  const existante = await db.rapprochementFinancier.findUnique({
    where: { typeRapprochement_sourceExterne_cleExterne: identite },
  });

  return reussite(
    await db.$transaction(async (transaction) => {
      const donnees = {
        ...identite,
        libelleExterne: demande.libelleExterne,
        candidatId: cible.candidatId,
        compteId: cible.compteId,
        missionId: cible.missionId,
        confirmeParId: contexte.utilisateurId,
        confirmeLe: new Date(),
      };

      let regle;
      if (existante) {
        regle = await transaction.rapprochementFinancier.update({
          where: { id: existante.id },
          data: donnees,
        });
        await journaliserModification(
          transaction,
          "RAPPROCHEMENT",
          regle.id,
          existante,
          regle,
          contexte,
        );
      } else {
        regle = await transaction.rapprochementFinancier.create({ data: donnees });
        await journaliserCreation(transaction, "RAPPROCHEMENT", regle.id, contexte);
      }

      const lignesRattachees = await appliquerRegle(transaction, {
        typeRapprochement: regle.typeRapprochement as TypeRapprochement,
        sourceExterne: regle.sourceExterne,
        cleExterne: regle.cleExterne,
        candidatId: regle.candidatId,
        compteId: regle.compteId,
        missionId: regle.missionId,
      });

      return {
        regleId: regle.id,
        typeRapprochement: regle.typeRapprochement as TypeRapprochement,
        lignesRattachees,
      };
    }),
  );
}

/** La cible existe-t-elle, et correspond-elle au type demandé ? */
type Cible = { candidatId: string | null; compteId: string | null; missionId: string | null };

async function verifierCible(
  type: TypeRapprochement,
  cibleId: string,
): Promise<Cible | EchecService> {
  if (type === "CONSULTANT") {
    const candidat = await db.candidat.findUnique({
      where: { id: cibleId },
      select: { anonymiseLe: true },
    });
    if (!candidat) return echecIntrouvable("Ce consultant n'existe plus.");
    // Une fiche anonymisée n'a plus d'identité : y rattacher un CRA
    // reconstituerait par la bande ce que l'anonymisation a effacé.
    if (candidat.anonymiseLe) {
      return echec("Cette fiche a été anonymisée : elle ne peut plus être rapprochée.");
    }
    return { candidatId: cibleId, compteId: null, missionId: null };
  }

  if (type === "CLIENT") {
    const compte = await db.compte.findUnique({ where: { id: cibleId }, select: { id: true } });
    if (!compte) return echecIntrouvable("Cette entreprise n'existe plus.");
    return { candidatId: null, compteId: cibleId, missionId: null };
  }

  const mission = await db.mission.findUnique({ where: { id: cibleId }, select: { id: true } });
  if (!mission) return echecIntrouvable("Cette mission n'existe plus.");
  return { candidatId: null, compteId: null, missionId: cibleId };
}

/**
 * Désigne la mission d'une facture qui ne porte aucune référence.
 *
 * POURQUOI UNE FONCTION À PART. Sans référence, il n'y a AUCUNE clé stable :
 * la facture du mois suivant n'aura rien qui permette de la reconnaître. En
 * fabriquer une sur son numéro serait pire que rien — chaque facture a un
 * numéro différent, la règle ne servirait jamais deux fois et la table se
 * remplirait de règles mortes. On écrit donc le rattachement sur la facture,
 * et c'est tout.
 *
 * Quand la facture PORTE une référence, l'écran appelle
 * `confirmerRapprochement` à la place, et le choix vaut pour les mois suivants.
 */
export async function affecterMissionAFacture(
  factureId: string,
  missionId: string,
  contexte: Contexte,
): Promise<ResultatService<{ factureId: string }>> {
  const refus = refusSansFinance(contexte) ?? exigerPermission(contexte, "FINANCE_RAPPROCHER");
  if (refus) return refus;

  const facture = await db.factureClient.findUnique({
    where: { id: factureId },
    select: { id: true, reference: true },
  });
  if (!facture) return echecIntrouvable("Cette facture n'existe plus.");

  // Une facture qui PORTE une référence doit passer par la règle, sinon le
  // choix ne vaudrait que pour cette facture et serait à refaire le mois
  // suivant — alors qu'il y avait de quoi le retenir.
  if (facture.reference?.trim()) {
    return avecManques(
      echec(
        "Cette facture porte une référence : rapprochez-la par sa référence, pour que le choix vaille aussi pour les factures suivantes.",
      ),
      await resoudreManques([manque("FACTURE_A_REFERENCE", `le rapprochement par la référence « ${facture.reference.trim()} »`)], contexte),
    );
  }

  const mission = await db.mission.findUnique({ where: { id: missionId }, select: { id: true } });
  if (!mission) return echecIntrouvable("Cette mission n'existe plus.");

  // Les lignes suivent la facture : un total et son détail ne doivent pas
  // désigner deux missions différentes.
  await db.$transaction([
    db.factureClient.update({ where: { id: factureId }, data: { missionId } }),
    db.ligneFactureClient.updateMany({ where: { factureId }, data: { missionId } }),
  ]);

  return reussite({ factureId });
}

// -----------------------------------------------------------------------------
//  Appliquer les règles mémorisées
// -----------------------------------------------------------------------------

type Regle = {
  typeRapprochement: TypeRapprochement;
  sourceExterne: string;
  cleExterne: string;
  candidatId: string | null;
  compteId: string | null;
  missionId: string | null;
};

/**
 * Applique une règle à toutes les lignes qui portent sa clé.
 *
 * ELLE ÉCRASE LA CIBLE EXISTANTE, et c'est voulu : la règle EST la décision.
 * Si quelqu'un la corrige, les lignes déjà rattachées doivent suivre, sinon
 * deux factures du même client se retrouveraient sur deux comptes différents
 * — exactement ce que le rapprochement sert à éviter.
 *
 * La clé des salariés et des clients est comparée NORMALISÉE côté règle et
 * brute côté miroir : on filtre donc en mémoire plutôt que de recalculer une
 * normalisation en SQL, que PostgreSQL ferait différemment de `normaliser`.
 */
async function appliquerRegle(client: ClientTransaction, regle: Regle): Promise<number> {
  if (regle.typeRapprochement === "CONSULTANT" && regle.candidatId) {
    const [cra, couts] = await Promise.all([
      client.craMensuel.updateMany({
        where: { sourceExterne: regle.sourceExterne, salarieExterneId: regle.cleExterne },
        data: { candidatId: regle.candidatId },
      }),
      client.coutConsultant.updateMany({
        where: { sourceExterne: regle.sourceExterne, salarieExterneId: regle.cleExterne },
        data: { candidatId: regle.candidatId },
      }),
    ]);
    return cra.count + couts.count;
  }

  if (regle.typeRapprochement === "CLIENT" && regle.compteId) {
    const parIdentifiant = await client.factureClient.updateMany({
      where: { sourceExterne: regle.sourceExterne, tiersExterneId: regle.cleExterne },
      data: { compteId: regle.compteId },
    });

    /**
     * ET LES FACTURES SANS IDENTIFIANT CLIENT, dont la clé est le NOM.
     *
     * Tous les exports ne portent pas d'identifiant de client — celui de Qonto
     * oui, un tableau de suivi non. La clé se replie alors sur le nom
     * normalisé, et ne chercher que `tiersExterneId` ne rattachait RIEN : la
     * règle était bien écrite, l'écran annonçait un succès, et la ligne
     * revenait à la ligne suivante. Le défaut ne s'est vu qu'en cliquant.
     *
     * Le nom est comparé en mémoire, parce que la normalisation du CRM
     * (accents, espaces) n'est pas celle de PostgreSQL.
     */
    const sansIdentifiant = await client.factureClient.findMany({
      where: {
        sourceExterne: regle.sourceExterne,
        tiersExterneId: null,
        tiersExterneNom: { not: null },
      },
      select: { id: true, tiersExterneNom: true },
    });

    const ids = sansIdentifiant
      .filter((facture) => cleDeRegle(facture.tiersExterneNom ?? "") === regle.cleExterne)
      .map((facture) => facture.id);

    const parNom =
      ids.length === 0
        ? { count: 0 }
        : await client.factureClient.updateMany({
            where: { id: { in: ids } },
            data: { compteId: regle.compteId },
          });

    return parIdentifiant.count + parNom.count;
  }

  if (regle.typeRapprochement === "MISSION" && regle.missionId) {
    // La référence est comparée normalisée : on relit les factures de la
    // source et on filtre en mémoire, parce que la normalisation du CRM
    // (accents, espaces) n'est pas celle de PostgreSQL.
    const candidates = await client.factureClient.findMany({
      where: { sourceExterne: regle.sourceExterne, reference: { not: null } },
      select: { id: true, reference: true },
    });
    const ids = candidates
      .filter((facture) => cleDeRegle(facture.reference ?? "") === regle.cleExterne)
      .map((facture) => facture.id);

    if (ids.length === 0) return 0;

    const [factures, lignes] = await Promise.all([
      client.factureClient.updateMany({
        where: { id: { in: ids } },
        data: { missionId: regle.missionId },
      }),
      client.ligneFactureClient.updateMany({
        where: { factureId: { in: ids } },
        data: { missionId: regle.missionId },
      }),
    ]);
    return factures.count + lignes.count;
  }

  return 0;
}

/**
 * Applique TOUTES les règles mémorisées. Appelé après chaque synchronisation.
 *
 * C'EST CE QUI REND UN RAPPROCHEMENT DÉFINITIF : sans cet appel, le CRA
 * d'octobre arriverait non affecté alors que celui de septembre a déjà été
 * rapproché, et il faudrait refaire le travail chaque mois. On ne refait pas
 * douze fois par an un geste qu'on a déjà fait.
 *
 * IDEMPOTENT par construction : appliquer une règle déjà appliquée réécrit la
 * même valeur. Le nombre rendu est donc le nombre de lignes TOUCHÉES, pas de
 * lignes changées — ce n'est un compteur de bilan, pas une mesure.
 */
export async function appliquerRapprochements(): Promise<number> {
  const regles = await db.rapprochementFinancier.findMany();
  if (regles.length === 0) return 0;

  return db.$transaction(async (transaction) => {
    let touchees = 0;
    for (const regle of regles) {
      touchees += await appliquerRegle(transaction, {
        typeRapprochement: regle.typeRapprochement as TypeRapprochement,
        sourceExterne: regle.sourceExterne,
        cleExterne: regle.cleExterne,
        candidatId: regle.candidatId,
        compteId: regle.compteId,
        missionId: regle.missionId,
      });
    }
    return touchees;
  });
}

/** Les règles déjà mémorisées, pour que l'écran montre ce qui est acquis. */
export async function listerRegles(
  contexte: Contexte,
  source?: SourceFinanciere,
): Promise<ResultatService<Awaited<ReturnType<typeof lireRegles>>>> {
  const refus = refusSansFinance(contexte) ?? exigerPermission(contexte, "FINANCE_RAPPROCHER");
  if (refus) return refus;
  return reussite(await lireRegles(source));
}

function lireRegles(source?: SourceFinanciere) {
  return db.rapprochementFinancier.findMany({
    where: source ? { sourceExterne: source } : {},
    orderBy: [{ typeRapprochement: "asc" }, { libelleExterne: "asc" }],
    include: {
      candidat: { select: { id: true, prenom: true, nom: true } },
      compte: { select: { id: true, nom: true } },
      mission: {
        select: {
          id: true,
          compte: { select: { nom: true } },
          candidat: { select: { prenom: true, nom: true } },
        },
      },
      confirmePar: { select: { prenom: true, nom: true } },
    },
  });
}
