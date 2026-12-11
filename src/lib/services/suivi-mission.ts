/**
 * =============================================================================
 *  Service — suivi de mission et satisfaction client (lot « Qualité ISO 9001 », Q2)
 * =============================================================================
 *  Exigences 8.5.1 (maîtrise de la prestation) et 9.1.2 (satisfaction).
 *
 *  POINTS DE SUIVI : avec le consultant ou avec le client, à un rythme réglé.
 *  Un point est ENREGISTRÉ SUR LA MISSION et suit la PERSONNE de mission en
 *  mission ; ses deux comptes rendus n'ont pas la même visibilité
 *  (`vueDuPointDeSuivi`) : ce qui touche au client reste côté client.
 *
 *  ENQUÊTES : la réponse d'un client, recueillie par l'ingénieur d'affaires
 *  (décision Q1 du plan, 18/11/2026 — aucun lien public, aucun envoi
 *  automatique). Toujours côté client.
 *
 *  CE QUI EST DÛ SE CALCULE (`src/lib/suivi.ts`, règle 20) : aucune tâche
 *  posée, aucun minuteur. Une note basse ou un point « problème » PROPOSE
 *  une réclamation ; l'utilisateur la déclare lui-même.
 *
 *  Droits : modifier la MISSION (`PLACEMENT_MODIFIER`, périmètre) pour ce qui
 *  la touche ; modifier le CONSULTANT pour un point d'intercontrat.
 * =============================================================================
 */

import { refusQualite } from "@/lib/services/droits";
import { addDays, endOfDay, startOfDay, subDays } from "date-fns";
import { db } from "@/lib/db";
import { cleDeLecture, unParRendu } from "@/lib/lecture-par-rendu";
import { ACTIF } from "@/lib/archivage";
import { compteVisible } from "@/lib/perimetre";
import {
  RYTHMES_QUALITE_PAR_DEFAUT,
  enqueteAttendue,
  moyenneDesNotes,
  prochainPoint,
  type Echeance,
  type RythmesQualite,
} from "@/lib/suivi";
import { nomComplet } from "@/lib/utils";
import { schemaEnqueteSatisfaction, schemaParametresQualite, schemaPointSuivi } from "@/lib/validations";
import {
  echecEtat,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { exigerLecture, exigerPermission } from "@/lib/services/droits";
import { journaliserArchivage, journaliserCreation, journaliserModification } from "@/lib/services/journal";
import { exigerDroitSurFiche, perimetreDe } from "@/lib/services/perimetre";
import { MISSIONS_QUI_OCCUPENT, refusSurPersonne, vueDuPointDeSuivi } from "@/lib/services/visibilite";

const ID_GENERAL = "GENERAL";

/** Les statuts où une mission se suit : en cours, ou terminée (le dernier point, l'enquête de fin). */
const STATUTS_SUIVIS = ["EN_COURS", "TERMINEE"];

// -----------------------------------------------------------------------------
//  Réglages
// -----------------------------------------------------------------------------

export type ReglagesQualite = RythmesQualite & { seuilNoteReclamation: number };

/**
 * La ligne des réglages qualité, lue une fois par rendu (11/12/2026) : les
 * rythmes de suivi et les délais d'entretien la relisaient chacun.
 */
export function lireLigneParametresQualite() {
  return unParRendu(cleDeLecture("parametresQualite", ID_GENERAL), () =>
    db.parametresQualite.findUnique({ where: { id: ID_GENERAL } }),
  );
}

/** Les rythmes en vigueur. Une LECTURE sans droit : chacun voit ce qui lui est dû. */
export async function lireParametresQualite(): Promise<ReglagesQualite> {
  const ligne = await lireLigneParametresQualite();
  return ligne
    ? {
        premierPointSuiviJours: ligne.premierPointSuiviJours,
        periodicitePointConsultantJours: ligne.periodicitePointConsultantJours,
        periodicitePointClientJours: ligne.periodicitePointClientJours,
        periodiciteEnqueteMois: ligne.periodiciteEnqueteMois,
        delaiEnqueteFinJours: ligne.delaiEnqueteFinJours,
        suiviAPartirDu: ligne.suiviQualiteAPartirDu,
        seuilNoteReclamation: ligne.seuilNoteReclamation,
      }
    : { ...RYTHMES_QUALITE_PAR_DEFAUT, seuilNoteReclamation: 2 };
}

export async function modifierParametresQualite(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<ReglagesQualite>> {
  const eteinte = refusQualite(contexte);
  if (eteinte) return eteinte;
  const refus = exigerPermission(contexte, "QUALITE_PILOTER");
  if (refus) return refus;
  const analyse = schemaParametresQualite.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  await db.$transaction(async (transaction) => {
    const actuel =
      (await transaction.parametresQualite.findUnique({ where: { id: ID_GENERAL } })) ??
      (await transaction.parametresQualite.create({ data: { id: ID_GENERAL } }));
    const modifie = await transaction.parametresQualite.update({
      where: { id: ID_GENERAL },
      data: { ...analyse.data, modifieParId: contexte.utilisateurId },
    });
    await journaliserModification(transaction, "PARAMETRES_QUALITE", ID_GENERAL, actuel, modifie, contexte);
  });
  return reussite(await lireParametresQualite());
}

// -----------------------------------------------------------------------------
//  Écrire
// -----------------------------------------------------------------------------

const MISSION_A_ECRIRE = {
  id: true,
  candidatId: true,
  compteId: true,
  proprietaireId: true,
  entite: true,
  statut: true,
  archiveLe: true,
} as const;

/** Un interlocuteur proposé doit être un contact du compte de la mission. */
async function refusContact(contactId: string | null, compteId: string) {
  if (!contactId) return null;
  const contact = await db.contact.findFirst({ where: { id: contactId, compteId }, select: { id: true } });
  return contact ? null : echecEtat("Cet interlocuteur n'est pas un contact du client de la mission.", { contactId: ["Contact inconnu chez ce client."] });
}

export async function enregistrerPointSuivi(
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<{ id: string; proposerReclamation: boolean }>> {
  const eteinte = refusQualite(contexte);
  if (eteinte) return eteinte;
  const analyse = schemaPointSuivi.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const donnees = analyse.data;

  if (donnees.faitLe.getTime() > endOfDay(maintenant).getTime()) {
    return echecEtat("Un point de suivi se saisit une fois tenu : la date ne peut pas être future.", { faitLe: ["Date future."] });
  }
  if (donnees.avecQui === "CLIENT" && !donnees.missionId) {
    return echecEtat("Un point avec le client se rattache à une mission.");
  }
  // Le texte « consultant » suit la personne partout : il n'a de sens que pour
  // un point AVEC elle. Pour un point avec le client, tout reste côté client.
  const compteRenduPersonne = donnees.avecQui === "CONSULTANT" ? donnees.compteRenduPersonne : null;
  const compteRenduMission = donnees.missionId ? donnees.compteRenduMission : null;
  if (!compteRenduPersonne && !compteRenduMission) {
    return echecEtat("Écrivez un compte rendu, même court.", {
      [donnees.missionId ? "compteRenduMission" : "compteRenduPersonne"]: ["Compte rendu manquant."],
    });
  }

  const candidat = await db.candidat.findUnique({
    where: { id: donnees.candidatId },
    select: { id: true, statut: true, proprietaireId: true, archiveLe: true, anonymiseLe: true, missions: MISSIONS_QUI_OCCUPENT },
  });
  if (!candidat) return echecIntrouvable("Ce consultant est introuvable.");
  if (candidat.archiveLe || candidat.anonymiseLe) return echecEtat("Cette fiche est archivée ou anonymisée : rien ne s'y ajoute.");

  if (donnees.missionId) {
    const mission = await db.mission.findUnique({ where: { id: donnees.missionId }, select: MISSION_A_ECRIRE });
    if (!mission || mission.candidatId !== candidat.id) return echecIntrouvable("Cette mission est introuvable.");
    const refus = await exigerDroitSurFiche(contexte, "modifier", "MISSION", mission);
    if (refus) return refus;
    if (mission.archiveLe) return echecEtat("Cette mission est archivée : rien ne s'y ajoute.");
    if (!STATUTS_SUIVIS.includes(mission.statut)) {
      return echecEtat("Une mission se suit à partir de son D+ : celle-ci n'a pas démarré.");
    }
    const contactRefuse = await refusContact(donnees.contactId, mission.compteId);
    if (contactRefuse) return contactRefuse;
  } else {
    const perimetre = await perimetreDe(contexte);
    if (refusSurPersonne(contexte, perimetre, candidat)) return echecIntrouvable("Ce consultant est introuvable.");
    const refus = await exigerDroitSurFiche(contexte, "modifier", "CANDIDAT", candidat);
    if (refus) return refus;
  }

  const cree = await db.$transaction(async (transaction) => {
    const point = await transaction.pointSuivi.create({
      data: {
        candidatId: candidat.id,
        missionId: donnees.missionId,
        avecQui: donnees.avecQui,
        contactId: donnees.missionId && donnees.avecQui === "CLIENT" ? donnees.contactId : null,
        faitLe: donnees.faitLe,
        meneParId: contexte.utilisateurId,
        signal: donnees.signal,
        compteRenduMission,
        compteRenduPersonne,
      },
      select: { id: true },
    });
    await journaliserCreation(transaction, "POINT_SUIVI", point.id, contexte);
    return point;
  });
  return reussite({ id: cree.id, proposerReclamation: donnees.signal === "PROBLEME" });
}

export async function enregistrerEnquete(
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<{ id: string; proposerReclamation: boolean }>> {
  const eteinte = refusQualite(contexte);
  if (eteinte) return eteinte;
  const analyse = schemaEnqueteSatisfaction.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const donnees = analyse.data;

  if (donnees.reponduLe.getTime() > endOfDay(maintenant).getTime()) {
    return echecEtat("Une réponse se saisit une fois reçue : la date ne peut pas être future.", { reponduLe: ["Date future."] });
  }
  const mission = await db.mission.findUnique({ where: { id: donnees.missionId }, select: MISSION_A_ECRIRE });
  if (!mission) return echecIntrouvable("Cette mission est introuvable.");
  const refus = await exigerDroitSurFiche(contexte, "modifier", "MISSION", mission);
  if (refus) return refus;
  if (mission.archiveLe) return echecEtat("Cette mission est archivée : rien ne s'y ajoute.");
  if (!STATUTS_SUIVIS.includes(mission.statut)) {
    return echecEtat("On interroge le client sur une mission démarrée : celle-ci ne l'est pas.");
  }
  const contactRefuse = await refusContact(donnees.contactId, mission.compteId);
  if (contactRefuse) return contactRefuse;

  const { seuilNoteReclamation } = await lireParametresQualite();
  const cree = await db.$transaction(async (transaction) => {
    const enquete = await transaction.enqueteSatisfaction.create({
      data: { ...donnees, saisieParId: contexte.utilisateurId },
      select: { id: true },
    });
    await journaliserCreation(transaction, "ENQUETE_SATISFACTION", enquete.id, contexte);
    return enquete;
  });
  return reussite({ id: cree.id, proposerReclamation: donnees.note <= seuilNoteReclamation });
}

/** Archive ou restaure un point ou une réponse saisis par erreur (règle 8). */
export async function changerArchivageSuivi(
  objet: "POINT_SUIVI" | "ENQUETE_SATISFACTION",
  operation: "archiver" | "restaurer",
  id: string,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<{ id: string }>> {
  const eteinte = refusQualite(contexte);
  if (eteinte) return eteinte;
  const fiche =
    objet === "POINT_SUIVI"
      ? await db.pointSuivi.findUnique({
          where: { id },
          select: { archiveLe: true, mission: { select: MISSION_A_ECRIRE }, candidat: { select: { id: true, proprietaireId: true } } },
        })
      : await db.enqueteSatisfaction
          .findUnique({ where: { id }, select: { archiveLe: true, mission: { select: MISSION_A_ECRIRE } } })
          .then((enquete) => (enquete ? { ...enquete, candidat: null } : null));
  if (!fiche) return echecIntrouvable("Introuvable.");
  const refus = fiche.mission
    ? await exigerDroitSurFiche(contexte, "modifier", "MISSION", fiche.mission)
    : await exigerDroitSurFiche(contexte, "modifier", "CANDIDAT", fiche.candidat ?? undefined);
  if (refus) return refus;

  const archiver = operation === "archiver";
  if (archiver === (fiche.archiveLe !== null)) return reussite({ id });
  const donnees = archiver
    ? { archiveLe: maintenant, archiveParId: contexte.utilisateurId }
    : { archiveLe: null, archiveParId: null };
  await db.$transaction(async (transaction) => {
    if (objet === "POINT_SUIVI") await transaction.pointSuivi.update({ where: { id }, data: donnees });
    else await transaction.enqueteSatisfaction.update({ where: { id }, data: donnees });
    await journaliserArchivage(transaction, objet, id, archiver ? "ARCHIVAGE" : "RESTAURATION", contexte);
  });
  return reussite({ id });
}

// -----------------------------------------------------------------------------
//  Lire
// -----------------------------------------------------------------------------

const PERSONNE = { select: { prenom: true, nom: true } } as const;

function nomDe(personne: { prenom: string; nom: string } | null): string | null {
  return personne ? nomComplet(personne.prenom, personne.nom) : null;
}

/** Le dernier point tenu de chaque sorte, pour calculer le suivant. */
function dernierPoint(points: readonly { avecQui: string; faitLe: Date }[], avecQui: string): Date | null {
  return points
    .filter((point) => point.avecQui === avecQui)
    .reduce<Date | null>((plusRecent, point) => (!plusRecent || point.faitLe > plusRecent ? point.faitLe : plusRecent), null);
}

export type SuiviDeMission = Awaited<ReturnType<typeof construireSuiviMission>>;

async function construireSuiviMission(missionId: string, contexte: Contexte, maintenant: Date) {
  const [mission, reglages] = await Promise.all([
    db.mission.findUniqueOrThrow({
      where: { id: missionId },
      select: {
        id: true,
        candidatId: true,
        compteId: true,
        proprietaireId: true,
        entite: true,
        statut: true,
        demarrageReelLe: true,
        finReelleLe: true,
        archiveLe: true,
        compte: { select: { contacts: { where: ACTIF, select: { id: true, prenom: true, nom: true }, orderBy: { nom: "asc" } } } },
        pointsSuivi: {
          where: ACTIF,
          orderBy: { faitLe: "desc" },
          include: { menePar: PERSONNE, contact: PERSONNE },
        },
        enquetes: { where: ACTIF, orderBy: { reponduLe: "desc" }, include: { saisiePar: PERSONNE, contact: PERSONNE } },
      },
    }),
    lireParametresQualite(),
  ]);
  const ecriture = await exigerDroitSurFiche(contexte, "modifier", "MISSION", mission);

  return {
    missionId: mission.id,
    candidatId: mission.candidatId,
    reglages,
    peutSaisir: ecriture === null && !mission.archiveLe && STATUTS_SUIVIS.includes(mission.statut),
    contacts: mission.compte.contacts.map((contact) => ({ valeur: contact.id, libelle: nomComplet(contact.prenom, contact.nom) })),
    echeances: {
      consultant: prochainPoint(mission, dernierPoint(mission.pointsSuivi, "CONSULTANT"), "CONSULTANT", reglages, maintenant),
      client: prochainPoint(mission, dernierPoint(mission.pointsSuivi, "CLIENT"), "CLIENT", reglages, maintenant),
      enquete: enqueteAttendue(mission, mission.enquetes, reglages, maintenant),
    },
    points: mission.pointsSuivi.map((point) => ({
      id: point.id,
      avecQui: point.avecQui,
      faitLe: point.faitLe,
      signal: point.signal,
      menePar: nomDe(point.menePar),
      contact: nomDe(point.contact),
      compteRenduMission: point.compteRenduMission,
      compteRenduPersonne: point.compteRenduPersonne,
    })),
    enquetes: mission.enquetes.map((enquete) => ({
      id: enquete.id,
      motif: enquete.motif,
      moyen: enquete.moyen,
      reponduLe: enquete.reponduLe,
      note: enquete.note,
      commentaire: enquete.commentaire,
      contact: nomDe(enquete.contact),
      saisiePar: nomDe(enquete.saisiePar),
    })),
    moyenne: moyenneDesNotes(mission.enquetes.map((enquete) => enquete.note)),
  };
}

/** Le suivi d'une mission, pour sa fiche. Hors périmètre : introuvable. */
export async function lireSuiviMission(
  missionId: string,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<SuiviDeMission>> {
  const eteinte = refusQualite(contexte);
  if (eteinte) return eteinte;
  const mission = await db.mission.findUnique({
    where: { id: missionId },
    select: { proprietaireId: true, entite: true, compteId: true },
  });
  if (!mission || exigerLecture(contexte, "MISSION", mission, await perimetreDe(contexte))) {
    return echecIntrouvable("Cette mission est introuvable.");
  }
  return reussite(await construireSuiviMission(missionId, contexte, maintenant));
}

export type PointDeLaPersonne = {
  id: string;
  avecQui: string;
  faitLe: Date;
  signal: string;
  menePar: string | null;
  /** `null` pour un point d'intercontrat ; masqué si l'on ne voit pas la mission. */
  mission: { id: string; libelle: string } | "MASQUEE" | null;
  compteRenduMission: string | null;
  compteRenduPersonne: string | null;
};

/**
 * L'historique « Suivi » d'un consultant : TOUS ses points, de mission en
 * mission, intercontrat compris. Chaque point est réduit à ce que l'on voit
 * (`vueDuPointDeSuivi`) : le client d'une mission qu'on ne voit pas n'en sort
 * jamais, ni par son nom, ni par le compte rendu « mission ».
 */
export async function lireSuiviConsultant(
  candidatId: string,
  contexte: Contexte,
): Promise<ResultatService<{ points: PointDeLaPersonne[]; peutSaisirHorsMission: boolean }>> {
  const eteinte = refusQualite(contexte);
  if (eteinte) return eteinte;
  const candidat = await db.candidat.findUnique({
    where: { id: candidatId },
    select: { id: true, statut: true, proprietaireId: true, archiveLe: true, anonymiseLe: true, missions: MISSIONS_QUI_OCCUPENT },
  });
  if (!candidat) return echecIntrouvable("Ce consultant est introuvable.");
  const perimetre = await perimetreDe(contexte);
  if (refusSurPersonne(contexte, perimetre, candidat)) return echecIntrouvable("Ce consultant est introuvable.");

  const points = await db.pointSuivi.findMany({
    where: { candidatId, ...ACTIF },
    orderBy: { faitLe: "desc" },
    include: {
      menePar: PERSONNE,
      mission: { select: { id: true, proprietaireId: true, entite: true, compteId: true, compte: { select: { nom: true } } } },
    },
  });

  const lisibles: PointDeLaPersonne[] = [];
  for (const point of points) {
    const vue = vueDuPointDeSuivi(contexte, perimetre, { mission: point.mission, candidat });
    if (!vue) continue;
    const complet = vue === "COMPLETE";
    lisibles.push({
      id: point.id,
      avecQui: point.avecQui,
      faitLe: point.faitLe,
      signal: point.signal,
      menePar: nomDe(point.menePar),
      mission: point.mission ? (complet ? { id: point.mission.id, libelle: `Mission chez ${point.mission.compte.nom}` } : "MASQUEE") : null,
      compteRenduMission: complet ? point.compteRenduMission : null,
      compteRenduPersonne: point.compteRenduPersonne,
    });
  }

  const ecriture = await exigerDroitSurFiche(contexte, "modifier", "CANDIDAT", candidat);
  return reussite({
    points: lisibles,
    peutSaisirHorsMission: ecriture === null && !candidat.archiveLe && !candidat.anonymiseLe,
  });
}

/**
 * La satisfaction d'un compte : les réponses de SES missions que l'on voit
 * (une mission d'une autre équipe garde sa note), leur moyenne et les plus
 * récentes.
 */
export async function lireSatisfactionCompte(
  compteId: string,
  contexte: Contexte,
): Promise<ResultatService<{ moyenne: number | null; nombre: number; dernieres: { reponduLe: Date; note: number; commentaire: string | null; missionId: string }[] }>> {
  const eteinte = refusQualite(contexte);
  if (eteinte) return eteinte;
  const compte = await db.compte.findUnique({ where: { id: compteId }, select: { id: true, entite: true, proprietaireId: true } });
  const perimetre = await perimetreDe(contexte);
  if (!compte || !compteVisible(perimetre, compte)) return echecIntrouvable("Ce compte est introuvable.");

  const enquetes = await db.enqueteSatisfaction.findMany({
    where: { ...ACTIF, mission: { is: { compteId } } },
    orderBy: { reponduLe: "desc" },
    select: {
      reponduLe: true,
      note: true,
      commentaire: true,
      missionId: true,
      mission: { select: { proprietaireId: true, entite: true, compteId: true } },
    },
  });
  const visibles = enquetes.filter((enquete) => exigerLecture(contexte, "MISSION", enquete.mission, perimetre) === null);
  return reussite({
    moyenne: moyenneDesNotes(visibles.map((enquete) => enquete.note)),
    nombre: visibles.length,
    dernieres: visibles.slice(0, 5).map(({ mission: _mission, ...reste }) => reste),
  });
}

// -----------------------------------------------------------------------------
//  Ma journée (règle 20 : calculé à l'affichage)
// -----------------------------------------------------------------------------

export type RelanceSuivi = {
  missionId: string;
  libelle: string;
  quoi: "POINT_CONSULTANT" | "POINT_CLIENT" | "ENQUETE_FIN_MISSION" | "ENQUETE_PERIODIQUE";
  dueLe: Date;
  enRetard: boolean;
};

/** Combien de jours à l'avance un point dû apparaît dans Ma journée. */
export const HORIZON_SUIVI_JOURS = 7;

/** Ce que JE dois faire sur les missions que je porte : points dus, enquêtes attendues. */
export async function lireRelancesSuivi(contexte: Contexte, maintenant = new Date()): Promise<RelanceSuivi[]> {
  if (refusQualite(contexte) || !contexte.utilisateurId) return [];
  const reglages = await lireParametresQualite();
  const [missions] = await Promise.all([
    db.mission.findMany({
      where: {
        ...ACTIF,
        proprietaireId: contexte.utilisateurId,
        OR: [
          { statut: "EN_COURS" },
          { statut: "TERMINEE", finReelleLe: { gte: subDays(startOfDay(maintenant), reglages.delaiEnqueteFinJours) } },
        ],
      },
      select: {
        id: true,
        statut: true,
        demarrageReelLe: true,
        finReelleLe: true,
        compte: { select: { nom: true } },
        candidat: { select: { prenom: true, nom: true } },
        pointsSuivi: { where: ACTIF, select: { avecQui: true, faitLe: true } },
        enquetes: { where: ACTIF, select: { motif: true, reponduLe: true } },
      },
    }),
  ]);

  const horizon = addDays(startOfDay(maintenant), HORIZON_SUIVI_JOURS);
  const relances: RelanceSuivi[] = [];
  const ajouter = (mission: (typeof missions)[number], quoi: RelanceSuivi["quoi"], echeance: Echeance | null) => {
    if (!echeance || echeance.dueLe.getTime() > horizon.getTime()) return;
    relances.push({
      missionId: mission.id,
      libelle: `${nomComplet(mission.candidat.prenom, mission.candidat.nom)} chez ${mission.compte.nom}`,
      quoi,
      ...echeance,
    });
  };
  for (const mission of missions) {
    ajouter(mission, "POINT_CONSULTANT", prochainPoint(mission, dernierPoint(mission.pointsSuivi, "CONSULTANT"), "CONSULTANT", reglages, maintenant));
    ajouter(mission, "POINT_CLIENT", prochainPoint(mission, dernierPoint(mission.pointsSuivi, "CLIENT"), "CLIENT", reglages, maintenant));
    const enquete = enqueteAttendue(mission, mission.enquetes, reglages, maintenant);
    if (enquete) ajouter(mission, enquete.motif === "FIN_MISSION" ? "ENQUETE_FIN_MISSION" : "ENQUETE_PERIODIQUE", enquete);
  }
  return relances.sort((a, b) => a.dueLe.getTime() - b.dueLe.getTime());
}
