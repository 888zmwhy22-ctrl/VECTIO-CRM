/**
 * =============================================================================
 *  Service — Missions
 * =============================================================================
 *  Un consultant placé chez un client : le bout de la chaîne de valeur du CRM,
 *  et la seule source de la marge.
 *
 *  AUCUNE FONCTION DE CRÉATION ICI, ET C'EST VOLONTAIRE. Une mission naît
 *  TOUJOURS d'un besoin, au R+ (docs/VISION.md, section 3 bis) : la mécanique
 *  arrive à l'étape suivante du lot 5, dans `positionnements.ts`. Une mission
 *  saisie à la main serait une mission sans histoire — sans RT, sans R+, donc
 *  invisible des entonnoirs et des taux de transformation. Ce fichier sait la
 *  LIRE, la CORRIGER, la PROLONGER et l'ARCHIVER ; il ne l'invente pas.
 *
 *  CLOISONNÉE PAR PÉRIMÈTRE (règle 17), comme un besoin : une mission n'est
 *  visible que dans le périmètre de son porteur. Les pages ne lisent donc pas
 *  `db.mission` elles-mêmes — `tests/architecture.test.ts` le vérifie.
 *
 *  LE SALAIRE DU CONSULTANT N'EST PAS ICI : la mission porte un COÛT
 *  JOURNALIER, qui fait la marge et se voit dans le périmètre. La rémunération
 *  de la personne, elle, relève de la fiche consultant et d'un droit à part
 *  (`peutVoirSalaire`).
 * =============================================================================
 */

import { db } from "@/lib/db";
import { ACTIF, filtreArchives } from "@/lib/archivage";
import { filtreBesoinsParPortee, type Portee } from "@/lib/entite";
import { calculerMarge, finQuiFaitFoi, STATUTS_MISSION_ACTIFS } from "@/lib/missions";
import { filtrePerimetre, type Perimetre } from "@/lib/perimetre";
import { type VueArchives } from "@/lib/referentiels";
import { contientTexte } from "@/lib/utils";
import { schemaMission, schemaRenouvellement } from "@/lib/validations";
import {
  echec,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import {
  changerArchivage,
  echecFicheArchivee,
  verifierReferencesActives,
} from "@/lib/services/archivage";
import { journaliserCreation, journaliserModification } from "@/lib/services/journal";
import {
  exigerDroitSurFiche,
  exigerLectureDansPerimetre,
  perimetreDe,
} from "@/lib/services/perimetre";
import type { Mission, Prisma, Renouvellement } from "@/generated/prisma/client";

// -----------------------------------------------------------------------------
//  Lectures cloisonnées
// -----------------------------------------------------------------------------

export type FiltresMissions = {
  portee: Portee;
  vue?: VueArchives;
  recherche?: string | null;
  statut?: string | null;
  /** Restreint à un porteur précis, À L'INTÉRIEUR du périmètre. */
  proprietaireId?: string | null;
  agenceId?: string | null;
  candidatId?: string | null;
  /** `true` ne garde que « À démarrer » et « En cours ». */
  activesSeulement?: boolean;
};

/**
 * Clause Prisma d'une liste de missions. Portée d'entité et périmètre sont
 * deux choses distinctes qui s'appliquent ensemble : l'une dit de quelle
 * MARQUE on parle, l'autre de QUI.
 */
function clauseMissions(filtres: FiltresMissions, perimetre: Perimetre): Prisma.MissionWhereInput {
  const clause: Prisma.MissionWhereInput = {
    ...filtreArchives(filtres.vue ?? "actifs"),
    // Une mission porte sa propre entité : le filtre de portée des besoins
    // s'applique tel quel, puisque la forme de la clause est la même.
    ...filtreBesoinsParPortee(filtres.portee),
    ...filtrePerimetre(perimetre),
  };

  if (filtres.recherche) {
    clause.OR = [
      { candidat: { is: { nom: contientTexte(filtres.recherche) } } },
      { candidat: { is: { prenom: contientTexte(filtres.recherche) } } },
      { compte: { is: { nom: contientTexte(filtres.recherche) } } },
      { besoin: { is: { titre: contientTexte(filtres.recherche) } } },
    ];
  }
  if (filtres.statut) clause.statut = filtres.statut;
  if (filtres.activesSeulement) clause.statut = { in: [...STATUTS_MISSION_ACTIFS] };
  if (filtres.proprietaireId) clause.proprietaireId = filtres.proprietaireId;
  if (filtres.agenceId) clause.agenceId = filtres.agenceId;
  if (filtres.candidatId) clause.candidatId = filtres.candidatId;

  return clause;
}

/** Ce qu'une liste de missions affiche, consultant et client compris. */
const CHAMPS_LISTE = {
  candidat: { select: { id: true, prenom: true, nom: true, titre: true } },
  compte: { select: { id: true, nom: true } },
  besoin: { select: { id: true, titre: true } },
  proprietaire: { select: { id: true, prenom: true, nom: true } },
  agence: { select: { id: true, nom: true, entite: true } },
  renouvellements: {
    where: ACTIF,
    orderBy: { finPrevueLe: "desc" },
    select: { id: true, finPrevueLe: true, signeLe: true, tjmVendu: true },
  },
} satisfies Prisma.MissionInclude;

/**
 * Les missions du périmètre, de la fin la plus proche à la plus lointaine :
 * c'est l'ordre utile, puisque c'est la fin qui appelle une action.
 */
export async function listerMissions(filtres: FiltresMissions, contexte: Contexte) {
  const perimetre = await perimetreDe(contexte);

  const missions = await db.mission.findMany({
    where: clauseMissions(filtres, perimetre),
    orderBy: [{ statut: "asc" }, { finPrevueLe: "asc" }, { demarragePrevuLe: "asc" }],
    include: CHAMPS_LISTE,
  });

  // La marge et la date de fin qui fait foi sont calculées une fois ici, pour
  // que l'écran, l'API et l'assistant IA annoncent le même chiffre.
  return missions.map((mission) => ({
    ...mission,
    marge: calculerMarge(mission),
    finQuiFaitFoi: finQuiFaitFoi(mission),
  }));
}

export type MissionListee = Awaited<ReturnType<typeof listerMissions>>[number];

/** Résumé d'une mission, pour un titre de page ou un fil d'Ariane. */
export async function lireMission(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<{ id: string; statut: string; archiveLe: Date | null; intitule: string }>> {
  const mission = await db.mission.findUnique({
    where: { id },
    select: {
      id: true,
      statut: true,
      archiveLe: true,
      proprietaireId: true,
      candidat: { select: { prenom: true, nom: true } },
      compte: { select: { nom: true } },
    },
  });
  if (!mission) return echec("Cette mission n'existe plus.");

  const refus = await exigerLectureDansPerimetre(contexte, "MISSION", mission);
  if (refus) return refus;

  return reussite({
    id: mission.id,
    statut: mission.statut,
    archiveLe: mission.archiveLe,
    intitule: `${mission.candidat.prenom} ${mission.candidat.nom} chez ${mission.compte.nom}`,
  });
}

/** La fiche complète d'une mission : conditions, avenants, ordre de mission. */
export async function lireFicheMission(id: string, contexte: Contexte) {
  const mission = await db.mission.findUnique({
    where: { id },
    include: {
      ...CHAMPS_LISTE,
      archivePar: { select: { prenom: true, nom: true } },
      contact: { select: { id: true, prenom: true, nom: true, intitulePoste: true } },
      positionnement: { select: { id: true, etape: true, rPlusLe: true } },
      renouvellements: {
        where: ACTIF,
        orderBy: { prendEffetLe: "asc" },
        include: { archivePar: { select: { prenom: true, nom: true } } },
      },
      documents: {
        where: { ...ACTIF, fichierEffaceLe: null },
        orderBy: { creeLe: "desc" },
        select: { id: true, type: true, nomFichier: true, creeLe: true },
      },
    },
  });
  if (!mission) return echec("Cette mission n'existe plus.");

  const refus = await exigerLectureDansPerimetre(contexte, "MISSION", mission);
  if (refus) return refus;

  return reussite({
    ...mission,
    marge: calculerMarge(mission),
    finQuiFaitFoi: finQuiFaitFoi(mission),
  });
}

export type FicheMission = Extract<
  Awaited<ReturnType<typeof lireFicheMission>>,
  { succes: true }
>["donnees"];

// -----------------------------------------------------------------------------
//  Écritures
// -----------------------------------------------------------------------------

/**
 * Corrige une mission : client, contact, agence, porteur, tarifs, dates.
 *
 * Le consultant, le besoin d'origine et le positionnement n'y sont PAS : ce
 * sont eux qui font la mission. Se tromper de consultant, ce n'est pas une
 * faute de frappe, c'est une autre mission — on annule celle-ci et on repart
 * du besoin.
 */
export async function modifierMission(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Mission>> {
  const analyse = schemaMission.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  // La fiche complète est relue : le journal compare chaque champ avant/après.
  const actuelle = await db.mission.findUnique({ where: { id } });
  if (!actuelle) return echec("Cette mission n'existe plus.");
  if (actuelle.archiveLe) return echecFicheArchivee("Cette mission est archivée");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "MISSION", actuelle);
  if (refusDroit) return refusDroit;

  const refusArchives = await verifierReferencesActives(
    { compteId: analyse.data.compteId, contactId: analyse.data.contactId },
    { compteId: actuelle.compteId, contactId: actuelle.contactId },
  );
  if (refusArchives) return refusArchives;

  const refusDates = verifierCoherenceDesDates({
    demarragePrevuLe: analyse.data.demarragePrevuLe,
    finPrevueLe: analyse.data.finPrevueLe,
  });
  if (refusDates) return refusDates;

  const mission = await db.$transaction(async (transaction) => {
    const modifiee = await transaction.mission.update({
      where: { id },
      data: {
        ...analyse.data,
        // Sans entité précisée, la mission garde la sienne : un changement
        // d'entité porteuse change qui facture, il doit rester explicite.
        entite: analyse.data.entite ?? actuelle.entite,
      },
    });
    await journaliserModification(transaction, "MISSION", id, actuelle, modifiee, contexte);
    return modifiee;
  });

  return reussite(mission);
}

/**
 * Une mission ne peut pas finir avant de commencer. Vérifié ici plutôt que
 * dans le schéma Zod : la date de fin arrive aussi par un avenant, et la règle
 * doit valoir dans les deux cas.
 */
function verifierCoherenceDesDates(dates: {
  demarragePrevuLe: Date;
  finPrevueLe: Date | null;
}) {
  if (dates.finPrevueLe && dates.finPrevueLe <= dates.demarragePrevuLe) {
    return echec("La fin prévue doit être postérieure au démarrage.", {
      finPrevueLe: ["Cette date précède le démarrage de la mission."],
    });
  }
  return null;
}

// -----------------------------------------------------------------------------
//  Renouvellements (les avenants)
// -----------------------------------------------------------------------------

/**
 * Ajoute un avenant. Il ne modifie PAS la mission : il s'empile.
 *
 * POURQUOI NE PAS ÉCRASER `finPrevueLe` : l'historique des prolongations est
 * une information en soi (« prolongée trois fois, six mois à chaque fois » dit
 * la solidité d'un placement), et une date écrasée l'efface. C'est
 * `finQuiFaitFoi()` qui, à la lecture, retient la date la plus lointaine parmi
 * les avenants SIGNÉS.
 */
export async function ajouterRenouvellement(
  missionId: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Renouvellement>> {
  const analyse = schemaRenouvellement.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const mission = await db.mission.findUnique({ where: { id: missionId } });
  if (!mission) return echec("Cette mission n'existe plus.");
  if (mission.archiveLe) return echecFicheArchivee("Cette mission est archivée");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "MISSION", mission);
  if (refusDroit) return refusDroit;

  // On ne prolonge pas une mission qui n'a pas commencé, ni une mission finie :
  // dans le premier cas il faut corriger les dates, dans le second en ouvrir
  // une nouvelle.
  if (mission.statut !== "EN_COURS") {
    return echec(
      "Un renouvellement ne se signe que sur une mission en cours. Pour une mission à démarrer, corrigez ses dates ; pour une mission terminée, repartez d'un besoin.",
    );
  }

  if (analyse.data.prendEffetLe < mission.demarragePrevuLe) {
    return echec("Un avenant ne peut pas prendre effet avant le démarrage de la mission.", {
      prendEffetLe: ["Cette date précède le démarrage de la mission."],
    });
  }

  const renouvellement = await db.$transaction(async (transaction) => {
    const cree = await transaction.renouvellement.create({
      data: { ...analyse.data, missionId },
    });
    await journaliserCreation(transaction, "RENOUVELLEMENT", cree.id, contexte);
    return cree;
  });

  return reussite(renouvellement);
}

/** Corrige un avenant : date de signature oubliée, tarif renégocié. */
export async function modifierRenouvellement(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Renouvellement>> {
  const analyse = schemaRenouvellement.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const actuel = await db.renouvellement.findUnique({
    where: { id },
    include: { mission: { select: { proprietaireId: true, archiveLe: true } } },
  });
  if (!actuel) return echec("Ce renouvellement n'existe plus.");
  if (actuel.archiveLe) return echecFicheArchivee("Ce renouvellement est archivé");
  if (actuel.mission.archiveLe) return echecFicheArchivee("Cette mission est archivée");

  // C'est le porteur de la MISSION qui décide d'un avenant : un renouvellement
  // n'a pas de propriétaire propre.
  const { mission, ...fiche } = actuel;
  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "MISSION", {
    proprietaireId: mission.proprietaireId,
  });
  if (refusDroit) return refusDroit;

  const renouvellement = await db.$transaction(async (transaction) => {
    const modifie = await transaction.renouvellement.update({
      where: { id },
      data: analyse.data,
    });
    await journaliserModification(transaction, "RENOUVELLEMENT", id, fiche, modifie, contexte);
    return modifie;
  });

  return reussite(renouvellement);
}

// -----------------------------------------------------------------------------
//  Archivage
// -----------------------------------------------------------------------------

function accesMission(id: string) {
  return {
    lire: () => db.mission.findUnique({ where: { id } }),
    ecrire: (
      client: Prisma.TransactionClient,
      data: { archiveLe: Date | null; archiveParId: string | null },
    ) => client.mission.update({ where: { id }, data }),
  };
}

export async function archiverMission(id: string, contexte: Contexte) {
  return changerArchivage("archiver", "MISSION", accesMission(id), contexte, "Cette mission n'existe plus.");
}

export async function restaurerMission(id: string, contexte: Contexte) {
  return changerArchivage("restaurer", "MISSION", accesMission(id), contexte, "Cette mission n'existe plus.");
}

/** Un avenant suit les droits de sa mission : on relit celle-ci pour le porteur. */
function accesRenouvellement(id: string) {
  return {
    lire: async () => {
      const renouvellement = await db.renouvellement.findUnique({
        where: { id },
        include: { mission: { select: { proprietaireId: true } } },
      });
      if (!renouvellement) return null;
      const { mission, ...fiche } = renouvellement;
      return { ...fiche, proprietaireId: mission.proprietaireId };
    },
    ecrire: async (
      client: Prisma.TransactionClient,
      data: { archiveLe: Date | null; archiveParId: string | null },
    ) => {
      const ecrit = await client.renouvellement.update({
        where: { id },
        data,
        include: { mission: { select: { proprietaireId: true } } },
      });
      const { mission, ...fiche } = ecrit;
      return { ...fiche, proprietaireId: mission.proprietaireId };
    },
  };
}

export async function archiverRenouvellement(id: string, contexte: Contexte) {
  return changerArchivage(
    "archiver",
    "RENOUVELLEMENT",
    accesRenouvellement(id),
    contexte,
    "Ce renouvellement n'existe plus.",
  );
}

export async function restaurerRenouvellement(id: string, contexte: Contexte) {
  return changerArchivage(
    "restaurer",
    "RENOUVELLEMENT",
    accesRenouvellement(id),
    contexte,
    "Ce renouvellement n'existe plus.",
  );
}
