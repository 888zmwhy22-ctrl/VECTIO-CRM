/**
 * =============================================================================
 *  Service — le registre des réclamations et des actions (lot « Qualité ISO 9001 »)
 * =============================================================================
 *  Exigences 8.7 et 10.2 : une réclamation, une non-conformité ou une piste
 *  d'amélioration s'inscrit au registre, se qualifie, s'analyse (sa cause), se
 *  traite par des actions — chacune avec un responsable et une échéance —, dont
 *  on VÉRIFIE l'efficacité avant de clore. Chaque décision est au journal :
 *  c'est la preuve que l'auditeur demande.
 *
 *  QUI PEUT QUOI :
 *    · déclarer : `QUALITE_DECLARER`, sur une fiche que l'on voit ;
 *    · qualifier, analyser, décider une action, vérifier, clore : le PILOTE
 *      de la réclamation, ou qui porte `QUALITE_TRAITER`. Le pilote est par
 *      défaut le porteur de la fiche rattachée : un ingénieur d'affaires doit
 *      pouvoir traiter la réclamation de SON client sans attendre la direction ;
 *    · dire une action faite : son responsable, ou `QUALITE_TRAITER`.
 *  Dans tous les cas, il faut VOIR la réclamation (`refusSurReclamation`) : on
 *  ne traite pas l'affaire d'une autre équipe en tapant son adresse.
 *
 *  Rien ne se supprime (règle 8) : une déclaration faite par erreur s'archive.
 *  Rien ne part vers une IA (règle 23). Aucune relance n'est posée en tâche :
 *  Ma journée les calcule à l'affichage (règle 20).
 * =============================================================================
 */

import { refusQualite } from "@/lib/services/droits";
import { addDays, endOfDay, startOfDay } from "date-fns";
import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { refusFonctionEteinte } from "@/lib/interrupteurs";
import { actionEnRetard, etapeReclamation, numeroReclamation, refusCloture } from "@/lib/qualite";
import type { EtapeReclamation } from "@/lib/referentiels";
import { nomComplet } from "@/lib/utils";
import {
  schemaActionQualite,
  schemaAnalyseReclamation,
  schemaClotureSansSuite,
  schemaDeclarationReclamation,
  schemaQualificationReclamation,
  schemaRealisationAction,
  schemaVerificationEfficacite,
} from "@/lib/validations";
import {
  echecDroit,
  echecEtat,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type EchecService,
  type ResultatService,
} from "@/lib/services/contexte";
import { aLaPermission, exigerEcriture, exigerLecture, exigerPermission } from "@/lib/services/droits";
import { journaliserArchivage, journaliserCreation, journaliserModification, lireJournal, voitLeJournal } from "@/lib/services/journal";
import { perimetreDe } from "@/lib/services/perimetre";
import {
  MISSIONS_QUI_OCCUPENT,
  RELECTURE_RECLAMATION,
  refusSurPersonne,
  refusSurReclamation,
  voitLaFicheRattachee,
} from "@/lib/services/visibilite";
import { compteVisible } from "@/lib/perimetre";


/** Ce qu'on relit d'une réclamation pour la juger ET la journaliser. */
const RELECTURE_COMPLETE = {
  ...RELECTURE_RECLAMATION,
  actions: {
    select: {
      id: true,
      responsableId: true,
      realiseeLe: true,
      efficaciteVerifieeLe: true,
      efficace: true,
      echeanceLe: true,
      archiveLe: true,
    },
  },
} as const;

/**
 * Relit une réclamation et vérifie qu'on la voit. Toutes les écritures et la
 * fiche passent par ici : la visibilité ne s'écrit qu'une fois.
 */
async function relireVisible(id: string, contexte: Contexte) {
  const reclamation = await db.reclamation.findUnique({ where: { id }, include: RELECTURE_COMPLETE });
  if (!reclamation) return { refus: echecIntrouvable("Cette réclamation est introuvable.") };
  const refus = refusSurReclamation(contexte, await perimetreDe(contexte), reclamation);
  // Un refus de lecture se dit « introuvable » (règle 10) : il ne révèle pas
  // qu'une réclamation existe sur une affaire qu'on ne voit pas.
  if (refus) return { refus: echecIntrouvable("Cette réclamation est introuvable.") };
  return { reclamation };
}

/** Le pilote ou qui traite les réclamations. Le mode « voir comme » n'écrit rien. */
function refusTraitement(contexte: Contexte, reclamation: { piloteId: string | null }): EchecService | null {
  const lectureSeule = exigerEcriture(contexte);
  if (lectureSeule) return lectureSeule;
  if (contexte.utilisateurId && reclamation.piloteId === contexte.utilisateurId) return null;
  return exigerPermission(contexte, "QUALITE_TRAITER");
}

function refusFigee(reclamation: { archiveLe: Date | null; statut: string }): EchecService | null {
  if (reclamation.archiveLe) return echecEtat("Cette réclamation est archivée : restaurez-la pour la modifier.");
  if (reclamation.statut === "CLOSE" || reclamation.statut === "SANS_SUITE") {
    return echecEtat("Cette réclamation est close : elle ne se modifie plus.");
  }
  return null;
}

/** Une personne active, à qui l'on peut confier un pilotage ou une action. */
async function refusPersonneInactive(id: string, champ: string): Promise<EchecService | null> {
  const personne = await db.utilisateur.findFirst({ where: { id, actif: true }, select: { id: true } });
  if (personne) return null;
  return echecEtat("Cette personne n'est plus active : choisissez quelqu'un d'autre.", {
    [champ]: ["Choisissez une personne active."],
  });
}

// -----------------------------------------------------------------------------
//  Déclarer
// -----------------------------------------------------------------------------

export async function declarerReclamation(
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<{ id: string; numero: number; suiviVisible: boolean }>> {
  const eteinte = refusFonctionEteinte("QUALITE_ISO");
  if (eteinte) return eteinte;
  const refus = exigerPermission(contexte, "QUALITE_DECLARER");
  if (refus) return refus;

  const analyse = schemaDeclarationReclamation.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const donnees = analyse.data;

  const rattachements = [donnees.compteId, donnees.missionId, donnees.candidatId].filter(Boolean);
  if (rattachements.length > 1) {
    return echecEtat("Une réclamation se rattache à une seule fiche : un compte, une mission ou un consultant.");
  }
  if (donnees.constateeLe.getTime() > endOfDay(maintenant).getTime()) {
    return echecEtat("Une réclamation porte sur un fait passé : la date ne peut pas être future.", {
      constateeLe: ["Date future."],
    });
  }

  // La fiche rattachée : on doit la voir, et elle doit être vivante (règle 8 :
  // rien de nouveau ne se rattache à une fiche archivée). Son porteur devient
  // le pilote proposé.
  const perimetre = await perimetreDe(contexte);
  let porteurId: string | null = null;
  if (donnees.missionId) {
    const mission = await db.mission.findUnique({
      where: { id: donnees.missionId },
      select: { id: true, proprietaireId: true, entite: true, compteId: true, archiveLe: true },
    });
    if (!mission || exigerLecture(contexte, "MISSION", mission, perimetre)) {
      return echecIntrouvable("Cette mission est introuvable.");
    }
    if (mission.archiveLe) return echecEtat("Cette mission est archivée : rien de nouveau ne s'y rattache.");
    porteurId = mission.proprietaireId;
  } else if (donnees.compteId) {
    const compte = await db.compte.findUnique({
      where: { id: donnees.compteId },
      select: { id: true, entite: true, proprietaireId: true, archiveLe: true },
    });
    if (!compte || !compteVisible(perimetre, compte)) return echecIntrouvable("Ce compte est introuvable.");
    if (compte.archiveLe) return echecEtat("Ce compte est archivé : rien de nouveau ne s'y rattache.");
    porteurId = compte.proprietaireId;
  } else if (donnees.candidatId) {
    const candidat = await db.candidat.findUnique({
      where: { id: donnees.candidatId },
      select: { statut: true, proprietaireId: true, archiveLe: true, anonymiseLe: true, missions: MISSIONS_QUI_OCCUPENT },
    });
    if (!candidat || refusSurPersonne(contexte, perimetre, candidat)) {
      return echecIntrouvable("Cette personne est introuvable.");
    }
    if (candidat.archiveLe || candidat.anonymiseLe) {
      return echecEtat("Cette fiche est archivée ou anonymisée : rien de nouveau ne s'y rattache.");
    }
    porteurId = candidat.proprietaireId;
  }

  // LOT 15 : LA RÉCLAMATION ARRIVE CHEZ QUI PILOTE LA QUALITÉ (le COSMIC
  // FOUNDER, `QUALITE_PILOTER`) — désigné par sa permission, jamais par le
  // nom de son habilitation (règle 15). Qui pilote lui-même garde l'ancienne
  // règle : le porteur de la fiche rattachée, sinon lui.
  const piloteId = aLaPermission(contexte, "QUALITE_PILOTER")
    ? ((porteurId ? await db.utilisateur.findFirst({ where: { id: porteurId, actif: true }, select: { id: true } }) : null)?.id ??
      contexte.utilisateurId)
    : ((await piloteDeLaQualite()) ?? contexte.utilisateurId);

  const cree = await db.$transaction(async (transaction) => {
    const reclamation = await transaction.reclamation.create({
      data: {
        type: donnees.type,
        origine: donnees.origine,
        gravite: donnees.gravite,
        titre: donnees.titre,
        description: donnees.description,
        constateeLe: donnees.constateeLe,
        compteId: donnees.compteId,
        missionId: donnees.missionId,
        candidatId: donnees.candidatId,
        declareeParId: contexte.utilisateurId,
        piloteId,
      },
      select: { id: true, numero: true },
    });
    await journaliserCreation(transaction, "RECLAMATION", reclamation.id, contexte);
    return reclamation;
  });

  // Le déclarant qui ne pilote pas la qualité n'en voit pas la suite.
  return reussite({ ...cree, suiviVisible: refusQualite(contexte) === null });
}

/**
 * La personne active la plus anciennement inscrite qui porte `QUALITE_PILOTER`
 * — en pratique, le COSMIC FOUNDER. `null` s'il n'y en a aucune.
 */
async function piloteDeLaQualite(): Promise<string | null> {
  const pilote = await db.utilisateur.findFirst({
    where: {
      actif: true,
      habilitation: { archiveLe: null, permissions: { some: { permission: "QUALITE_PILOTER" } } },
    },
    orderBy: { creeLe: "asc" },
    select: { id: true },
  });
  return pilote?.id ?? null;
}

// -----------------------------------------------------------------------------
//  Qualifier, analyser, clore
// -----------------------------------------------------------------------------

/** Corrige la qualification (type, origine, gravité, textes) et le pilote. */
export async function qualifierReclamation(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ id: string }>> {
  const eteinte = refusQualite(contexte);
  if (eteinte) return eteinte;
  const analyse = schemaQualificationReclamation.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const { refus: invisible, reclamation } = await relireVisible(id, contexte);
  if (invisible) return invisible;
  const refus = refusTraitement(contexte, reclamation) ?? refusFigee(reclamation);
  if (refus) return refus;

  // Changer de pilote, c'est confier le dossier à quelqu'un d'autre : cela
  // relève de qui traite les réclamations, pas du pilote seul.
  if (analyse.data.piloteId !== reclamation.piloteId) {
    const refusPilote = exigerPermission(contexte, "QUALITE_TRAITER");
    if (refusPilote) return refusPilote;
    const inactif = await refusPersonneInactive(analyse.data.piloteId, "piloteId");
    if (inactif) return inactif;
  }

  const avant = await db.reclamation.findUniqueOrThrow({ where: { id } });
  await db.$transaction(async (transaction) => {
    const apres = await transaction.reclamation.update({ where: { id }, data: analyse.data });
    await journaliserModification(transaction, "RECLAMATION", id, avant, apres, contexte);
  });
  return reussite({ id });
}

/** Écrit la cause. La première analyse fait passer la réclamation « analysée ». */
export async function analyserReclamation(
  id: string,
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<{ id: string }>> {
  const eteinte = refusQualite(contexte);
  if (eteinte) return eteinte;
  const analyse = schemaAnalyseReclamation.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const { refus: invisible, reclamation } = await relireVisible(id, contexte);
  if (invisible) return invisible;
  const refus = refusTraitement(contexte, reclamation) ?? refusFigee(reclamation);
  if (refus) return refus;

  const avant = await db.reclamation.findUniqueOrThrow({ where: { id } });
  await db.$transaction(async (transaction) => {
    const apres = await transaction.reclamation.update({
      where: { id },
      data: {
        cause: analyse.data.cause,
        statut: "ANALYSEE",
        analyseeLe: avant.analyseeLe ?? maintenant,
      },
    });
    await journaliserModification(transaction, "RECLAMATION", id, avant, apres, contexte);
  });
  return reussite({ id });
}

/** Clôt une réclamation dont toutes les actions sont faites et jugées efficaces. */
export async function cloreReclamation(
  id: string,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<{ id: string }>> {
  const eteinte = refusQualite(contexte);
  if (eteinte) return eteinte;
  const { refus: invisible, reclamation } = await relireVisible(id, contexte);
  if (invisible) return invisible;
  const refus = refusTraitement(contexte, reclamation) ?? refusFigee(reclamation);
  if (refus) return refus;

  const raison = refusCloture(reclamation, reclamation.actions);
  if (raison) return echecEtat(raison);

  const avant = await db.reclamation.findUniqueOrThrow({ where: { id } });
  await db.$transaction(async (transaction) => {
    const apres = await transaction.reclamation.update({
      where: { id },
      data: { statut: "CLOSE", clotureLe: maintenant, clotureParId: contexte.utilisateurId },
    });
    await journaliserModification(transaction, "RECLAMATION", id, avant, apres, contexte);
  });
  return reussite({ id });
}

/**
 * Clôt SANS ACTION, avec le motif : la norme demande d'« évaluer s'il est
 * besoin d'agir », pas d'agir toujours. Refusé si une action a été décidée —
 * elle se mène alors à son terme et la réclamation se clôt normalement.
 */
export async function cloreSansSuite(
  id: string,
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<{ id: string }>> {
  const eteinte = refusQualite(contexte);
  if (eteinte) return eteinte;
  const analyse = schemaClotureSansSuite.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const { refus: invisible, reclamation } = await relireVisible(id, contexte);
  if (invisible) return invisible;
  const refus = refusTraitement(contexte, reclamation) ?? refusFigee(reclamation);
  if (refus) return refus;
  if (reclamation.actions.some((action) => !action.archiveLe)) {
    return echecEtat("Des actions ont été décidées : menez-les à leur terme, puis closez la réclamation.");
  }

  const avant = await db.reclamation.findUniqueOrThrow({ where: { id } });
  await db.$transaction(async (transaction) => {
    const apres = await transaction.reclamation.update({
      where: { id },
      data: {
        statut: "SANS_SUITE",
        motifSansSuite: analyse.data.motif,
        clotureLe: maintenant,
        clotureParId: contexte.utilisateurId,
      },
    });
    await journaliserModification(transaction, "RECLAMATION", id, avant, apres, contexte);
  });
  return reussite({ id });
}

/** Archive ou restaure une déclaration faite par erreur (règle 8). */
export async function changerArchivageReclamation(
  operation: "archiver" | "restaurer",
  id: string,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<{ id: string }>> {
  const eteinte = refusQualite(contexte);
  if (eteinte) return eteinte;
  const { refus: invisible, reclamation } = await relireVisible(id, contexte);
  if (invisible) return invisible;
  const refus = exigerPermission(contexte, "QUALITE_TRAITER");
  if (refus) return refus;

  const archiver = operation === "archiver";
  // Deux clics ne changent ni la date ni l'auteur (même règle que `archivage.ts`).
  if (archiver === (reclamation.archiveLe !== null)) return reussite({ id });

  await db.$transaction(async (transaction) => {
    await transaction.reclamation.update({
      where: { id },
      data: archiver
        ? { archiveLe: maintenant, archiveParId: contexte.utilisateurId }
        : { archiveLe: null, archiveParId: null },
    });
    await journaliserArchivage(transaction, "RECLAMATION", id, archiver ? "ARCHIVAGE" : "RESTAURATION", contexte);
  });
  return reussite({ id });
}

// -----------------------------------------------------------------------------
//  Les actions
// -----------------------------------------------------------------------------

export async function ajouterActionQualite(
  reclamationId: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ id: string }>> {
  const eteinte = refusQualite(contexte);
  if (eteinte) return eteinte;
  const analyse = schemaActionQualite.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const { refus: invisible, reclamation } = await relireVisible(reclamationId, contexte);
  if (invisible) return invisible;
  const refus = refusTraitement(contexte, reclamation) ?? refusFigee(reclamation);
  if (refus) return refus;
  const inactif = await refusPersonneInactive(analyse.data.responsableId, "responsableId");
  if (inactif) return inactif;

  const cree = await db.$transaction(async (transaction) => {
    const action = await transaction.actionQualite.create({
      data: { reclamationId, ...analyse.data },
      select: { id: true },
    });
    await journaliserCreation(transaction, "ACTION_QUALITE", action.id, contexte);
    return action;
  });
  return reussite(cree);
}

/** Relit une action, sa réclamation, et vérifie qu'on la voit. */
async function relireAction(id: string, contexte: Contexte) {
  const action = await db.actionQualite.findUnique({ where: { id } });
  if (!action) return { refus: echecIntrouvable("Cette action est introuvable.") };
  const { refus, reclamation } = await relireVisible(action.reclamationId, contexte);
  if (refus) return { refus: echecIntrouvable("Cette action est introuvable.") };
  if (action.archiveLe) return { refus: echecEtat("Cette action est archivée.") };
  return { action, reclamation };
}

/** L'action est faite. Son responsable peut le dire, même sans `QUALITE_TRAITER`. */
export async function realiserActionQualite(
  id: string,
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<{ id: string }>> {
  const eteinte = refusQualite(contexte);
  if (eteinte) return eteinte;
  const analyse = schemaRealisationAction.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const { refus: introuvable, action, reclamation } = await relireAction(id, contexte);
  if (introuvable) return introuvable;
  const responsable = contexte.utilisateurId !== null && action.responsableId === contexte.utilisateurId;
  const refus = responsable ? exigerEcriture(contexte) : refusTraitement(contexte, reclamation);
  if (refus) return refus;
  const figee = refusFigee(reclamation);
  if (figee) return figee;
  if (action.realiseeLe) return echecEtat("Cette action est déjà marquée faite.");
  if (analyse.data.realiseeLe.getTime() > endOfDay(maintenant).getTime()) {
    return echecEtat("Une action se dit faite une fois faite : la date ne peut pas être future.", {
      realiseeLe: ["Date future."],
    });
  }

  await db.$transaction(async (transaction) => {
    const apres = await transaction.actionQualite.update({
      where: { id },
      data: { realiseeLe: analyse.data.realiseeLe },
    });
    await journaliserModification(transaction, "ACTION_QUALITE", id, action, apres, contexte);
  });
  return reussite({ id });
}

/** Vérifie l'efficacité d'une action faite (10.2.1 d). */
export async function verifierEfficaciteAction(
  id: string,
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<{ id: string }>> {
  const eteinte = refusQualite(contexte);
  if (eteinte) return eteinte;
  const analyse = schemaVerificationEfficacite.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const { refus: introuvable, action, reclamation } = await relireAction(id, contexte);
  if (introuvable) return introuvable;
  const refus = refusTraitement(contexte, reclamation) ?? refusFigee(reclamation);
  if (refus) return refus;
  if (!action.realiseeLe) return echecEtat("On ne vérifie l'efficacité que d'une action faite.");
  if (action.efficaciteVerifieeLe) return echecEtat("L'efficacité de cette action a déjà été vérifiée.");

  await db.$transaction(async (transaction) => {
    const apres = await transaction.actionQualite.update({
      where: { id },
      data: {
        efficace: analyse.data.efficace,
        commentaireVerification: analyse.data.commentaire,
        efficaciteVerifieeLe: maintenant,
        efficaciteVerifieeParId: contexte.utilisateurId,
      },
    });
    await journaliserModification(transaction, "ACTION_QUALITE", id, action, apres, contexte);
  });
  return reussite({ id });
}

// -----------------------------------------------------------------------------
//  Lectures
// -----------------------------------------------------------------------------

const PERSONNE = { select: { prenom: true, nom: true } } as const;

const LECTURE_LISTE = {
  ...RELECTURE_COMPLETE,
  compte: { select: { id: true, entite: true, proprietaireId: true, nom: true } },
  mission: {
    select: {
      id: true,
      proprietaireId: true,
      entite: true,
      compteId: true,
      compte: { select: { nom: true } },
      candidat: { select: { prenom: true, nom: true } },
    },
  },
  candidat: {
    select: { id: true, prenom: true, nom: true, statut: true, proprietaireId: true, missions: MISSIONS_QUI_OCCUPENT },
  },
  pilote: PERSONNE,
  declareePar: PERSONNE,
} as const;

export type ReclamationResumee = {
  id: string;
  numero: string;
  type: string;
  origine: string;
  gravite: string;
  titre: string;
  constateeLe: Date;
  etape: EtapeReclamation;
  pilote: string | null;
  /** `href` vide : la fiche existe mais n'est pas dans le périmètre de qui regarde. */
  rattachement: { libelle: string; href: string | null } | null;
  actionsEnRetard: number;
  archivee: boolean;
};

type LigneLue = Awaited<ReturnType<typeof lireLignes>>[number];

function lireLignes(where: object) {
  return db.reclamation.findMany({
    where,
    orderBy: { constateeLe: "desc" },
    take: 500,
    include: LECTURE_LISTE,
  });
}

/** Ce qu'on dit d'une fiche liée qu'on ne voit pas : qu'elle existe, rien d'autre. */
const HORS_PERIMETRE = { libelle: "Fiche hors de votre périmètre", href: null } as const;

function resumer(ligne: LigneLue, maintenant: Date, voitLaFiche: boolean | null): ReclamationResumee {
  let rattachement: ReclamationResumee["rattachement"] = null;
  if (voitLaFiche === false) {
    rattachement = HORS_PERIMETRE;
  } else if (ligne.mission) {
    rattachement = {
      libelle: `${nomComplet(ligne.mission.candidat.prenom, ligne.mission.candidat.nom)} chez ${ligne.mission.compte.nom}`,
      href: `/missions/${ligne.mission.id}`,
    };
  } else if (ligne.compte) {
    rattachement = { libelle: ligne.compte.nom, href: `/comptes/${ligne.compte.id}` };
  } else if (ligne.candidat) {
    rattachement = { libelle: nomComplet(ligne.candidat.prenom, ligne.candidat.nom), href: `/consultants/${ligne.candidat.id}` };
  }
  return {
    id: ligne.id,
    numero: numeroReclamation(ligne.numero),
    type: ligne.type,
    origine: ligne.origine,
    gravite: ligne.gravite,
    titre: ligne.titre,
    constateeLe: ligne.constateeLe,
    etape: etapeReclamation(ligne, ligne.actions),
    pilote: ligne.pilote ? nomComplet(ligne.pilote.prenom, ligne.pilote.nom) : null,
    rattachement,
    actionsEnRetard: ligne.actions.filter((action) => actionEnRetard(action, maintenant)).length,
    archivee: ligne.archiveLe !== null,
  };
}

/**
 * Le registre, filtré sur ce que l'on voit. Le filtre de visibilité est celui
 * de la fiche (`refusSurReclamation`), appliqué en mémoire : écrit une seconde
 * fois en SQL, il finirait par diverger (même raisonnement que `filtreVivier`).
 */
export async function listerReclamations(
  contexte: Contexte,
  filtres: {
    ouvertesSeulement?: boolean;
    archives?: boolean;
    compteId?: string;
    missionId?: string;
    candidatId?: string;
  } = {},
  maintenant = new Date(),
): Promise<ResultatService<ReclamationResumee[]>> {
  const eteinte = refusQualite(contexte);
  if (eteinte) return eteinte;
  if (!contexte.utilisateurId) return reussite([]);

  const where: Record<string, unknown> = filtres.archives ? { archiveLe: { not: null } } : { ...ACTIF };
  if (filtres.ouvertesSeulement) where.statut = { in: ["OUVERTE", "ANALYSEE"] };
  // Sur une fiche compte, on montre aussi les réclamations de SES missions :
  // le client se plaint d'une mission, c'est bien le compte qui est concerné.
  if (filtres.compteId) where.OR = [{ compteId: filtres.compteId }, { mission: { is: { compteId: filtres.compteId } } }];
  if (filtres.missionId) where.missionId = filtres.missionId;
  if (filtres.candidatId) where.candidatId = filtres.candidatId;

  const [lignes, perimetre] = await Promise.all([lireLignes(where), perimetreDe(contexte)]);
  return reussite(
    lignes
      .filter((ligne) => refusSurReclamation(contexte, perimetre, ligne) === null)
      .map((ligne) => resumer(ligne, maintenant, voitLaFicheRattachee(contexte, perimetre, ligne))),
  );
}

export type FicheReclamation = Awaited<ReturnType<typeof construireFiche>>;

async function construireFiche(id: string, contexte: Contexte, maintenant: Date) {
  const ligne = await db.reclamation.findUniqueOrThrow({
    where: { id },
    include: {
      ...LECTURE_LISTE,
      cloturePar: PERSONNE,
      actions: {
        orderBy: { creeLe: "asc" },
        include: { responsable: PERSONNE, efficaciteVerifieePar: PERSONNE },
      },
    },
  });
  const vivantes = ligne.actions.filter((action) => !action.archiveLe);
  const voitLaFiche = voitLaFicheRattachee(contexte, await perimetreDe(contexte), ligne);
  const traitant =
    !contexte.observateur &&
    (aLaPermission(contexte, "QUALITE_TRAITER") ||
      (contexte.utilisateurId !== null && ligne.piloteId === contexte.utilisateurId));
  return {
    ...resumer(ligne, maintenant, voitLaFiche),
    statut: ligne.statut,
    description: ligne.description,
    cause: ligne.cause,
    analyseeLe: ligne.analyseeLe,
    motifSansSuite: ligne.motifSansSuite,
    clotureLe: ligne.clotureLe,
    cloturePar: ligne.cloturePar ? nomComplet(ligne.cloturePar.prenom, ligne.cloturePar.nom) : null,
    declareePar: ligne.declareePar ? nomComplet(ligne.declareePar.prenom, ligne.declareePar.nom) : null,
    piloteId: ligne.piloteId,
    creeLe: ligne.creeLe,
    refusCloture: refusCloture(ligne, vivantes),
    /** Ce que l'écran peut proposer ; le service revérifie tout. */
    peutTraiter: traitant,
    peutChangerPilote: !contexte.observateur && aLaPermission(contexte, "QUALITE_TRAITER"),
    actions: vivantes.map((action) => ({
      id: action.id,
      nature: action.nature,
      description: action.description,
      responsable: action.responsable ? nomComplet(action.responsable.prenom, action.responsable.nom) : null,
      echeanceLe: action.echeanceLe,
      realiseeLe: action.realiseeLe,
      enRetard: actionEnRetard(action, maintenant),
      efficace: action.efficace,
      efficaciteVerifieeLe: action.efficaciteVerifieeLe,
      verifieePar: action.efficaciteVerifieePar
        ? nomComplet(action.efficaciteVerifieePar.prenom, action.efficaciteVerifieePar.nom)
        : null,
      commentaireVerification: action.commentaireVerification,
      peutRealiser:
        !contexte.observateur &&
        action.realiseeLe === null &&
        (traitant || (contexte.utilisateurId !== null && action.responsableId === contexte.utilisateurId)),
    })),
  };
}

export async function lireReclamation(
  id: string,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<FicheReclamation>> {
  const eteinte = refusQualite(contexte);
  if (eteinte) return eteinte;
  const { refus } = await relireVisible(id, contexte);
  if (refus) return refus;
  return reussite(await construireFiche(id, contexte, maintenant));
}

/** Les personnes actives à qui confier un pilotage ou une action. */
export async function listerPersonnesQualite(contexte: Contexte): Promise<ResultatService<{ valeur: string; libelle: string }[]>> {
  const eteinte = refusQualite(contexte);
  if (eteinte) return eteinte;
  if (!contexte.utilisateurId) return echecDroit("Connectez-vous.");
  const personnes = await db.utilisateur.findMany({
    where: { actif: true },
    orderBy: [{ prenom: "asc" }, { nom: "asc" }],
    select: { id: true, prenom: true, nom: true },
  });
  return reussite(personnes.map((p) => ({ valeur: p.id, libelle: nomComplet(p.prenom, p.nom) })));
}

// -----------------------------------------------------------------------------
//  Ma journée (règle 20 : calculé à l'affichage, aucune tâche posée)
// -----------------------------------------------------------------------------

export type RelanceQualite = {
  reclamationId: string;
  numero: string;
  titre: string;
  quoi: "ACTION_A_FAIRE" | "A_ANALYSER" | "A_VERIFIER" | "A_CLORE" | "A_DECIDER";
  echeanceLe: Date | null;
  enRetard: boolean;
};

/** Combien de jours à l'avance une action à faire apparaît dans Ma journée. */
export const HORIZON_ACTIONS_JOURS = 7;

export async function lireRelancesQualite(contexte: Contexte, maintenant = new Date()): Promise<RelanceQualite[]> {
  if (refusQualite(contexte) || !contexte.utilisateurId) return [];
  const moi = contexte.utilisateurId;
  const horizon = endOfDay(addDays(startOfDay(maintenant), HORIZON_ACTIONS_JOURS));

  const [mesActions, mesPilotages] = await Promise.all([
    db.actionQualite.findMany({
      where: {
        ...ACTIF,
        responsableId: moi,
        realiseeLe: null,
        echeanceLe: { lte: horizon },
        reclamation: { is: { ...ACTIF, statut: { in: ["OUVERTE", "ANALYSEE"] } } },
      },
      orderBy: { echeanceLe: "asc" },
      include: { reclamation: { select: { id: true, numero: true, titre: true } } },
    }),
    db.reclamation.findMany({
      where: { ...ACTIF, piloteId: moi, statut: { in: ["OUVERTE", "ANALYSEE"] } },
      orderBy: { constateeLe: "asc" },
      include: RELECTURE_COMPLETE,
    }),
  ]);

  const relances: RelanceQualite[] = mesActions.map((action) => ({
    reclamationId: action.reclamation.id,
    numero: numeroReclamation(action.reclamation.numero),
    titre: action.reclamation.titre,
    quoi: "ACTION_A_FAIRE",
    echeanceLe: action.echeanceLe,
    enRetard: actionEnRetard(action, maintenant),
  }));

  const QUOI: Partial<Record<EtapeReclamation, RelanceQualite["quoi"]>> = {
    A_ANALYSER: "A_ANALYSER",
    A_DECIDER: "A_DECIDER",
    A_VERIFIER: "A_VERIFIER",
    A_CLORE: "A_CLORE",
  };
  for (const reclamation of mesPilotages) {
    const quoi = QUOI[etapeReclamation(reclamation, reclamation.actions)];
    if (!quoi) continue;
    relances.push({
      reclamationId: reclamation.id,
      numero: numeroReclamation(reclamation.numero),
      titre: reclamation.titre,
      quoi,
      echeanceLe: null,
      enRetard: false,
    });
  }
  return relances;
}

/**
 * Le nom de la fiche à laquelle on s'apprête à rattacher une déclaration,
 * pour que le formulaire le dise — ou `null` si on ne la voit pas. La
 * déclaration elle-même revérifie tout.
 */
export async function lireRattachementPropose(
  contexte: Contexte,
  rattachement: { compteId?: string; missionId?: string; candidatId?: string },
): Promise<string | null> {
  if (refusFonctionEteinte("QUALITE_ISO")) return null;
  const perimetre = await perimetreDe(contexte);
  if (rattachement.missionId) {
    const mission = await db.mission.findUnique({
      where: { id: rattachement.missionId },
      select: {
        id: true,
        proprietaireId: true,
        entite: true,
        compteId: true,
        compte: { select: { nom: true } },
        candidat: { select: { prenom: true, nom: true } },
      },
    });
    if (!mission || exigerLecture(contexte, "MISSION", mission, perimetre)) return null;
    return `Mission de ${nomComplet(mission.candidat.prenom, mission.candidat.nom)} chez ${mission.compte.nom}`;
  }
  if (rattachement.compteId) {
    const compte = await db.compte.findUnique({
      where: { id: rattachement.compteId },
      select: { id: true, entite: true, proprietaireId: true, nom: true },
    });
    return compte && compteVisible(perimetre, compte) ? `Compte ${compte.nom}` : null;
  }
  if (rattachement.candidatId) {
    const candidat = await db.candidat.findUnique({
      where: { id: rattachement.candidatId },
      select: { prenom: true, nom: true, statut: true, proprietaireId: true, missions: MISSIONS_QUI_OCCUPENT },
    });
    return candidat && !refusSurPersonne(contexte, perimetre, candidat)
      ? nomComplet(candidat.prenom, candidat.nom)
      : null;
  }
  return null;
}

/**
 * Le journal des ACTIONS d'une réclamation, fusionné et du plus récent au plus
 * ancien : qui a décidé quoi, qui l'a dit fait, qui a jugé l'efficacité —
 * ce que l'auditeur cherche en premier (10.2.2). Chaque événement passe par
 * `lireJournal`, donc par la même visibilité que la réclamation. Et, depuis le
 * lot 13, réservé comme tout journal (`voitLeJournal`) : `null` pour qui n'a
 * pas à le lire.
 */
export async function lireJournalDesActions(reclamationId: string, contexte: Contexte) {
  if (!voitLeJournal(contexte)) return null;
  if (refusQualite(contexte)) return { evenements: [], total: 0 };
  const actions = await db.actionQualite.findMany({ where: { reclamationId }, select: { id: true } });
  const journaux = await Promise.all(actions.map((action) => lireJournal("ACTION_QUALITE", action.id, contexte, 50)));
  const evenements = journaux
    .flatMap((journal) => journal.evenements)
    .sort((a, b) => b.date.getTime() - a.date.getTime());
  return { evenements, total: journaux.reduce((somme, journal) => somme + journal.total, 0) };
}
