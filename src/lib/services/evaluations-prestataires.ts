/**
 * =============================================================================
 *  Service — évaluation des prestataires (lot « Qualité ISO 9001 », Q3a)
 * =============================================================================
 *  Exigence 8.4 : un freelance ou un porté — quelqu'un que VECTIO achète au
 *  TJM (`estPrestataireExterne`, règle 35) — est évalué à la FIN DE CHAQUE
 *  MISSION, et RÉÉVALUÉ une fois par an tant qu'il est en mission.
 *
 *  LA GRILLE EST VERSIONNÉE (comme un barème) : on ne modifie pas des
 *  critères, on en publie une nouvelle version ; une évaluation garde la
 *  sienne. Une évaluation ne se modifie pas non plus : c'est un jugement daté.
 *  Une erreur s'archive, et l'on en refait une (règle 8).
 *
 *  VISIBILITÉ : celle du prestataire ; le commentaire d'une évaluation de fin
 *  de mission parle de la mission, il suit donc la mission
 *  (`vueDuPointDeSuivi`, la même règle que les points de suivi).
 *
 *  Rien ne se réveille (règle 20) : ce qui est attendu se calcule
 *  (`evaluationsAttendues`, `src/lib/suivi.ts`).
 * =============================================================================
 */

import { addDays, endOfDay, startOfDay, subDays } from "date-fns";
import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { refusFonctionEteinte } from "@/lib/interrupteurs";
import { estPrestataireExterne } from "@/lib/referentiels";
import { evaluationsAttendues, moyenneDesNotes, type EvaluationAttendue } from "@/lib/suivi";
import { lireParametresQualite } from "@/lib/services/suivi-mission";
import { nomComplet } from "@/lib/utils";
import { schemaEvaluationPrestataire, schemaGrilleEvaluation, schemaNoteCritere } from "@/lib/validations";
import {
  echecEtat,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { exigerPermission } from "@/lib/services/droits";
import { journaliserArchivage, journaliserCreation } from "@/lib/services/journal";
import { exigerDroitSurFiche, perimetreDe } from "@/lib/services/perimetre";
import { MISSIONS_QUI_OCCUPENT, refusSurPersonne, vueDuPointDeSuivi } from "@/lib/services/visibilite";

// -----------------------------------------------------------------------------
//  La grille
// -----------------------------------------------------------------------------

export type GrilleAffichee = {
  id: string;
  version: number;
  effetLe: Date;
  criteres: { id: string; ordre: number; libelle: string; aide: string | null }[];
};

const GRILLE_COMPLETE = { criteres: { orderBy: { ordre: "asc" } } } as const;

/** La grille en vigueur à une date : la dernière version entrée en vigueur. */
export async function lireGrilleEnVigueur(date = new Date()): Promise<GrilleAffichee | null> {
  return db.grilleEvaluation.findFirst({
    where: { effetLe: { lte: endOfDay(date) } },
    orderBy: { version: "desc" },
    include: GRILLE_COMPLETE,
  });
}

/** Publie une nouvelle version de la grille, en vigueur dès aujourd'hui. */
export async function publierGrilleEvaluation(
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<{ id: string; version: number }>> {
  const eteinte = refusFonctionEteinte("QUALITE_ISO");
  if (eteinte) return eteinte;
  const refus = exigerPermission(contexte, "QUALITE_PILOTER");
  if (refus) return refus;
  const analyse = schemaGrilleEvaluation.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const grille = await db.$transaction(async (transaction) => {
    const derniere = await transaction.grilleEvaluation.findFirst({ orderBy: { version: "desc" }, select: { version: true } });
    const creee = await transaction.grilleEvaluation.create({
      data: {
        version: (derniere?.version ?? 0) + 1,
        effetLe: startOfDay(maintenant),
        creeParId: contexte.utilisateurId,
        criteres: { create: analyse.data.criteres.map((critere, index) => ({ ordre: index + 1, ...critere })) },
      },
      select: { id: true, version: true },
    });
    await journaliserCreation(transaction, "GRILLE_EVALUATION", creee.id, contexte);
    return creee;
  });
  return reussite(grille);
}

// -----------------------------------------------------------------------------
//  Évaluer
// -----------------------------------------------------------------------------

const PERSONNE_A_JUGER = {
  id: true,
  statut: true,
  proprietaireId: true,
  typeContrat: true,
  propositionContrat: true,
  archiveLe: true,
  anonymiseLe: true,
  missions: MISSIONS_QUI_OCCUPENT,
} as const;

/** Le contrat qui fait foi : celui proposé (et signé au RH+), sinon le souhait déclaré. */
function contratDe(personne: { propositionContrat: string | null; typeContrat: string | null }): string | null {
  return personne.propositionContrat ?? personne.typeContrat;
}

export async function evaluerPrestataire(
  entree: Record<string, unknown>,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<{ id: string }>> {
  const eteinte = refusFonctionEteinte("QUALITE_ISO");
  if (eteinte) return eteinte;
  const analyse = schemaEvaluationPrestataire.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const donnees = analyse.data;

  if (donnees.evalueeLe.getTime() > endOfDay(maintenant).getTime()) {
    return echecEtat("Une évaluation se saisit une fois faite : la date ne peut pas être future.", { evalueeLe: ["Date future."] });
  }
  if (donnees.motif === "FIN_MISSION" && !donnees.missionId) {
    return echecEtat("Une évaluation de fin de mission se rattache à la mission.");
  }

  const personne = await db.candidat.findUnique({ where: { id: donnees.candidatId }, select: PERSONNE_A_JUGER });
  if (!personne) return echecIntrouvable("Ce prestataire est introuvable.");
  if (personne.archiveLe || personne.anonymiseLe) return echecEtat("Cette fiche est archivée ou anonymisée : rien ne s'y ajoute.");
  if (!estPrestataireExterne(contratDe(personne))) {
    return echecEtat("L'évaluation des prestataires concerne les freelances et les portés ; un salarié a son bilan annuel.");
  }

  if (donnees.motif === "FIN_MISSION" && donnees.missionId) {
    const mission = await db.mission.findUnique({
      where: { id: donnees.missionId },
      select: { id: true, candidatId: true, proprietaireId: true, entite: true, compteId: true, statut: true, archiveLe: true },
    });
    if (!mission || mission.candidatId !== personne.id) return echecIntrouvable("Cette mission est introuvable.");
    const refus = await exigerDroitSurFiche(contexte, "modifier", "MISSION", mission);
    if (refus) return refus;
    if (mission.statut !== "TERMINEE") return echecEtat("Une évaluation de fin de mission attend la fin de la mission.");
  } else {
    const perimetre = await perimetreDe(contexte);
    if (refusSurPersonne(contexte, perimetre, personne)) return echecIntrouvable("Ce prestataire est introuvable.");
    const refus = await exigerDroitSurFiche(contexte, "modifier", "CANDIDAT", personne);
    if (refus) return refus;
  }

  // La grille en vigueur au jour de l'évaluation, et UNE note par critère.
  const grille = await lireGrilleEnVigueur(donnees.evalueeLe);
  if (!grille) return echecEtat("Aucune grille d'évaluation n'est en vigueur : publiez-en une dans Administration › Qualité.");
  const notes: { critereId: string; note: number }[] = [];
  const erreurs: Record<string, string[]> = {};
  for (const critere of grille.criteres) {
    const note = schemaNoteCritere.safeParse(entree[`note_${critere.id}`]);
    if (note.success) notes.push({ critereId: critere.id, note: note.data });
    else erreurs[`note_${critere.id}`] = [`Notez « ${critere.libelle} » de 1 à 5.`];
  }
  if (Object.keys(erreurs).length > 0) return echecEtat("Chaque critère reçoit une note de 1 à 5.", erreurs);

  const cree = await db.$transaction(async (transaction) => {
    const evaluation = await transaction.evaluationPrestataire.create({
      data: {
        candidatId: personne.id,
        missionId: donnees.motif === "FIN_MISSION" ? donnees.missionId : null,
        grilleId: grille.id,
        motif: donnees.motif,
        evalueeLe: donnees.evalueeLe,
        evaluateurId: contexte.utilisateurId,
        conclusion: donnees.conclusion,
        commentaire: donnees.commentaire,
        notes: { create: notes },
      },
      select: { id: true },
    });
    await journaliserCreation(transaction, "EVALUATION_PRESTATAIRE", evaluation.id, contexte);
    return evaluation;
  });
  return reussite(cree);
}

/** Archive une évaluation faite par erreur (règle 8) ; on en refait une. */
export async function archiverEvaluation(id: string, contexte: Contexte, maintenant = new Date()): Promise<ResultatService<{ id: string }>> {
  const eteinte = refusFonctionEteinte("QUALITE_ISO");
  if (eteinte) return eteinte;
  const evaluation = await db.evaluationPrestataire.findUnique({
    where: { id },
    select: {
      archiveLe: true,
      mission: { select: { id: true, proprietaireId: true, entite: true, compteId: true } },
      candidat: { select: { id: true, proprietaireId: true } },
    },
  });
  if (!evaluation) return echecIntrouvable("Cette évaluation est introuvable.");
  const refus = evaluation.mission
    ? await exigerDroitSurFiche(contexte, "modifier", "MISSION", evaluation.mission)
    : await exigerDroitSurFiche(contexte, "modifier", "CANDIDAT", evaluation.candidat);
  if (refus) return refus;
  if (evaluation.archiveLe) return reussite({ id });
  await db.$transaction(async (transaction) => {
    await transaction.evaluationPrestataire.update({ where: { id }, data: { archiveLe: maintenant, archiveParId: contexte.utilisateurId } });
    await journaliserArchivage(transaction, "EVALUATION_PRESTATAIRE", id, "ARCHIVAGE", contexte);
  });
  return reussite({ id });
}

// -----------------------------------------------------------------------------
//  Lire
// -----------------------------------------------------------------------------

const MISSION_SUIVIE = {
  id: true,
  statut: true,
  demarrageReelLe: true,
  finReelleLe: true,
  proprietaireId: true,
  entite: true,
  compteId: true,
  compte: { select: { nom: true } },
} as const;

export type EvaluationsDuPrestataire = {
  estPrestataire: boolean;
  peutEvaluer: boolean;
  grille: GrilleAffichee | null;
  attendues: (EvaluationAttendue & { mission: string | "MASQUEE" | null })[];
  /** Missions terminées que l'on voit et que l'on peut évaluer, pour le formulaire. */
  missionsAEvaluer: { valeur: string; libelle: string }[];
  evaluations: {
    id: string;
    motif: string;
    evalueeLe: Date;
    evaluateur: string | null;
    conclusion: string;
    moyenne: number | null;
    notes: { libelle: string; note: number }[];
    mission: { id: string; libelle: string } | "MASQUEE" | null;
    commentaire: string | null;
  }[];
};

/** Les évaluations d'un prestataire, pour sa fiche consultant. */
export async function lireEvaluationsPrestataire(
  candidatId: string,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<EvaluationsDuPrestataire>> {
  const eteinte = refusFonctionEteinte("QUALITE_ISO");
  if (eteinte) return eteinte;
  const personne = await db.candidat.findUnique({
    where: { id: candidatId },
    select: { ...PERSONNE_A_JUGER, missions: { where: ACTIF, select: MISSION_SUIVIE } },
  });
  if (!personne) return echecIntrouvable("Ce prestataire est introuvable.");
  const occupe = await db.candidat.findUniqueOrThrow({ where: { id: candidatId }, select: { missions: MISSIONS_QUI_OCCUPENT } });
  const perimetre = await perimetreDe(contexte);
  const personneAJuger = { ...personne, missions: occupe.missions };
  if (refusSurPersonne(contexte, perimetre, personneAJuger)) return echecIntrouvable("Ce prestataire est introuvable.");

  const [evaluations, grille, ecriture] = await Promise.all([
    db.evaluationPrestataire.findMany({
      where: { candidatId, ...ACTIF },
      orderBy: { evalueeLe: "desc" },
      include: {
        evaluateur: { select: { prenom: true, nom: true } },
        mission: { select: MISSION_SUIVIE },
        notes: { include: { critere: { select: { libelle: true, ordre: true } } } },
      },
    }),
    lireGrilleEnVigueur(maintenant),
    exigerDroitSurFiche(contexte, "modifier", "CANDIDAT", personne),
  ]);

  const libelleMission = (mission: { id: string; proprietaireId: string | null; entite: string; compteId: string; compte: { nom: string } } | null) => {
    if (!mission) return null;
    return vueDuPointDeSuivi(contexte, perimetre, { mission, candidat: personneAJuger }) === "COMPLETE"
      ? { id: mission.id, libelle: `Mission chez ${mission.compte.nom}` }
      : ("MASQUEE" as const);
  };
  const estPrestataire = estPrestataireExterne(contratDe(personne));
  const attendues = estPrestataire ? evaluationsAttendues(personne.missions, evaluations, await lireParametresQualite(), maintenant) : [];
  const missionsTerminees = personne.missions.filter((mission) => mission.statut === "TERMINEE");

  return reussite({
    estPrestataire,
    peutEvaluer: estPrestataire && ecriture === null && !personne.archiveLe && !personne.anonymiseLe && grille !== null,
    grille,
    attendues: attendues.map((attendue) => {
      const mission = personne.missions.find((m) => m.id === attendue.missionId) ?? null;
      const vue = libelleMission(mission);
      return { ...attendue, mission: vue === null ? null : vue === "MASQUEE" ? "MASQUEE" : vue.libelle };
    }),
    missionsAEvaluer: missionsTerminees
      .map((mission) => ({ mission, vue: libelleMission(mission) }))
      .filter((ligne): ligne is { mission: (typeof missionsTerminees)[number]; vue: { id: string; libelle: string } } => ligne.vue !== null && ligne.vue !== "MASQUEE")
      .map(({ vue }) => ({ valeur: vue.id, libelle: vue.libelle })),
    evaluations: evaluations.map((evaluation) => {
      const mission = libelleMission(evaluation.mission);
      const notes = [...evaluation.notes].sort((a, b) => a.critere.ordre - b.critere.ordre);
      return {
        id: evaluation.id,
        motif: evaluation.motif,
        evalueeLe: evaluation.evalueeLe,
        evaluateur: evaluation.evaluateur ? nomComplet(evaluation.evaluateur.prenom, evaluation.evaluateur.nom) : null,
        conclusion: evaluation.conclusion,
        moyenne: moyenneDesNotes(notes.map((note) => note.note)),
        notes: notes.map((note) => ({ libelle: note.critere.libelle, note: note.note })),
        mission,
        // Le commentaire d'une fin de mission parle de la mission : il la suit.
        commentaire: mission === "MASQUEE" ? null : evaluation.commentaire,
      };
    }),
  });
}

// -----------------------------------------------------------------------------
//  Ma journée (règle 20 : calculé à l'affichage)
// -----------------------------------------------------------------------------

export type RelanceEvaluation = {
  candidatId: string;
  libelle: string;
  quoi: "EVALUATION_FIN_MISSION" | "EVALUATION_ANNUELLE";
  dueLe: Date;
  enRetard: boolean;
};

/**
 * Les évaluations que J'AI à faire : la fin de mission revient au porteur de
 * la mission, la réévaluation annuelle à qui suit le prestataire.
 */
export async function lireRelancesEvaluation(contexte: Contexte, maintenant = new Date()): Promise<RelanceEvaluation[]> {
  if (refusFonctionEteinte("QUALITE_ISO") || !contexte.utilisateurId) return [];
  const moi = contexte.utilisateurId;
  const reglages = await lireParametresQualite();
  const personnes = await db.candidat.findMany({
    where: {
      ...ACTIF,
      anonymiseLe: null,
      OR: [
        { proprietaireId: moi, missions: { some: { ...ACTIF, statut: "EN_COURS" } } },
        {
          missions: {
            some: { ...ACTIF, proprietaireId: moi, statut: "TERMINEE", finReelleLe: { gte: subDays(startOfDay(maintenant), reglages.delaiEnqueteFinJours) } },
          },
        },
      ],
    },
    select: {
      id: true,
      prenom: true,
      nom: true,
      proprietaireId: true,
      typeContrat: true,
      propositionContrat: true,
      missions: { where: ACTIF, select: { id: true, statut: true, demarrageReelLe: true, finReelleLe: true, proprietaireId: true } },
      evaluations: { where: ACTIF, select: { missionId: true, evalueeLe: true } },
    },
  });

  const horizon = addDays(startOfDay(maintenant), 7).getTime();
  const relances: RelanceEvaluation[] = [];
  for (const personne of personnes) {
    if (!estPrestataireExterne(contratDe(personne))) continue;
    for (const attendue of evaluationsAttendues(personne.missions, personne.evaluations, reglages, maintenant)) {
      if (attendue.dueLe.getTime() > horizon) continue;
      const aMoi =
        attendue.motif === "FIN_MISSION"
          ? personne.missions.find((mission) => mission.id === attendue.missionId)?.proprietaireId === moi
          : personne.proprietaireId === moi;
      if (!aMoi) continue;
      relances.push({
        candidatId: personne.id,
        libelle: nomComplet(personne.prenom, personne.nom),
        quoi: attendue.motif === "FIN_MISSION" ? "EVALUATION_FIN_MISSION" : "EVALUATION_ANNUELLE",
        dueLe: attendue.dueLe,
        enRetard: attendue.enRetard,
      });
    }
  }
  return relances;
}
