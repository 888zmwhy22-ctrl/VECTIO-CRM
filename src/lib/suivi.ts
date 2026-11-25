/**
 * =============================================================================
 *  Suivi de mission et satisfaction — les échéances, en fonctions pures
 * =============================================================================
 *  Lot « Qualité ISO 9001 », sous-lot Q2 (exigences 8.5.1 et 9.1.2). Quand le
 *  prochain point de suivi est-il dû, avec le consultant et avec le client ?
 *  Une enquête de satisfaction est-elle attendue ? Ces questions se posent sur
 *  la fiche mission, dans Ma journée et, demain, dans les indicateurs qualité :
 *  elles ne se répondent qu'ici, sans base, à partir de données déjà lues.
 *
 *  RIEN N'EST STOCKÉ (règle 20) : une échéance se recalcule à chaque lecture,
 *  donc elle suit d'elle-même un réglage changé ou un point saisi en retard.
 * =============================================================================
 */

import { addDays, addMonths, startOfDay } from "date-fns";

/** Les réglages qui fixent les rythmes (`ParametresQualite`). */
export type RythmesQualite = {
  premierPointSuiviJours: number;
  periodicitePointConsultantJours: number;
  periodicitePointClientJours: number;
  periodiciteEnqueteMois: number;
  /**
   * Combien de jours après la fin d'une mission son enquête de fin (et
   * l'évaluation de son prestataire) restent attendues : interroger un client
   * trois mois après le départ du consultant ne mesure plus rien. RÉGLAGE.
   */
  delaiEnqueteFinJours: number;
  /**
   * « Suivi qualité à partir du » : rien de ce qui précède n'est réclamé —
   * sinon les missions d'avant apparaîtraient toutes en retard le jour où l'on
   * allume le suivi. `null` : tout l'historique compte. RÉGLAGE.
   */
  suiviAPartirDu: Date | null;
};

export const RYTHMES_QUALITE_PAR_DEFAUT: RythmesQualite = {
  premierPointSuiviJours: 30,
  periodicitePointConsultantJours: 90,
  periodicitePointClientJours: 90,
  periodiciteEnqueteMois: 6,
  delaiEnqueteFinJours: 60,
  suiviAPartirDu: null,
};

/** Le point de départ d'une échéance : la date donnée, ou le début du suivi qualité s'il est plus tardif. */
function depuis(date: Date, rythmes: RythmesQualite): Date {
  const debut = startOfDay(date);
  return rythmes.suiviAPartirDu && rythmes.suiviAPartirDu > debut ? startOfDay(rythmes.suiviAPartirDu) : debut;
}

/** Une fin de mission encore « récente » pour le suivi : après le début du suivi, et dans le délai réglé. */
function finEncoreSuivie(finReelleLe: Date, rythmes: RythmesQualite, maintenant: Date): boolean {
  if (rythmes.suiviAPartirDu && finReelleLe < startOfDay(rythmes.suiviAPartirDu)) return false;
  return addDays(startOfDay(finReelleLe), rythmes.delaiEnqueteFinJours).getTime() >= startOfDay(maintenant).getTime();
}

export type MissionSuivie = {
  statut: string;
  demarrageReelLe: Date | null;
  finReelleLe: Date | null;
};

export type Echeance = { dueLe: Date; enRetard: boolean };

function jugee(dueLe: Date, maintenant: Date): Echeance {
  return { dueLe, enRetard: dueLe.getTime() < startOfDay(maintenant).getTime() };
}

/**
 * Le prochain point de suivi dû, avec le consultant OU avec le client, pour
 * une mission EN COURS — `null` sinon : une mission à démarrer n'a encore rien
 * à suivre, une mission terminée plus rien. Le premier point tombe N jours
 * après le D+, les suivants une période après le DERNIER point tenu.
 */
export function prochainPoint(
  mission: MissionSuivie,
  dernierPointLe: Date | null,
  avecQui: "CONSULTANT" | "CLIENT",
  rythmes: RythmesQualite,
  maintenant: Date,
): Echeance | null {
  if (mission.statut !== "EN_COURS" || !mission.demarrageReelLe) return null;
  const periode =
    avecQui === "CONSULTANT" ? rythmes.periodicitePointConsultantJours : rythmes.periodicitePointClientJours;
  const dueLe = dernierPointLe
    ? addDays(startOfDay(dernierPointLe), periode)
    : addDays(depuis(mission.demarrageReelLe, rythmes), rythmes.premierPointSuiviJours);
  return jugee(dueLe, maintenant);
}

/**
 * L'enquête de satisfaction attendue, ou `null`.
 *
 *   · FIN DE MISSION : une mission terminée depuis moins de
 *     `DELAI_ENQUETE_FIN_JOURS`, sans enquête « fin de mission » ;
 *   · PÉRIODIQUE : une mission en cours depuis plus d'une période, une
 *     période après le D+ ou après la dernière enquête.
 */
export function enqueteAttendue(
  mission: MissionSuivie,
  enquetes: readonly { motif: string; reponduLe: Date }[],
  rythmes: RythmesQualite,
  maintenant: Date,
): (Echeance & { motif: "FIN_MISSION" | "PERIODIQUE" }) | null {
  if (mission.statut === "TERMINEE" && mission.finReelleLe) {
    if (enquetes.some((enquete) => enquete.motif === "FIN_MISSION")) return null;
    if (!finEncoreSuivie(mission.finReelleLe, rythmes, maintenant)) return null;
    return { motif: "FIN_MISSION", ...jugee(startOfDay(mission.finReelleLe), maintenant) };
  }
  if (mission.statut !== "EN_COURS" || !mission.demarrageReelLe) return null;
  const derniere = enquetes.reduce<Date | null>(
    (plusRecente, enquete) => (!plusRecente || enquete.reponduLe > plusRecente ? enquete.reponduLe : plusRecente),
    null,
  );
  const dueLe = addMonths(derniere ? startOfDay(derniere) : depuis(mission.demarrageReelLe, rythmes), rythmes.periodiciteEnqueteMois);
  // On ne dit l'enquête périodique « attendue » qu'à partir de son échéance :
  // avant, rien à faire.
  if (dueLe.getTime() > startOfDay(maintenant).getTime()) return null;
  return { motif: "PERIODIQUE", ...jugee(dueLe, maintenant) };
}

/** La moyenne des notes, à un dixième près, ou `null` sans réponse. */
export function moyenneDesNotes(notes: readonly number[]): number | null {
  if (notes.length === 0) return null;
  return Math.round((notes.reduce((somme, note) => somme + note, 0) / notes.length) * 10) / 10;
}

// -----------------------------------------------------------------------------
//  Évaluation des prestataires (sous-lot Q3a, exigence 8.4)
// -----------------------------------------------------------------------------

/**
 * Un prestataire en mission se réévalue tous les douze mois ; une évaluation
 * de fin de mission compte comme la dernière. Constante et non réglage : la
 * norme parle de réévaluation « périodique », et l'annuel est l'usage que
 * l'auditeur attend.
 */
export const PERIODICITE_EVALUATION_MOIS = 12;

export type EvaluationAttendue = Echeance & { motif: "FIN_MISSION" | "ANNUELLE"; missionId: string | null };

/**
 * Les évaluations attendues d'un prestataire externe :
 *   · une par mission terminée depuis moins de `delaiEnqueteFinJours`
 *     (le même délai que l'enquête client) et pas encore évaluée ;
 *   · une réévaluation annuelle tant qu'il est en mission, douze mois après
 *     la dernière évaluation — ou après le démarrage de la mission en cours.
 */
export function evaluationsAttendues(
  missions: readonly (MissionSuivie & { id: string })[],
  evaluations: readonly { missionId: string | null; evalueeLe: Date }[],
  rythmes: RythmesQualite,
  maintenant: Date,
): EvaluationAttendue[] {
  const attendues: EvaluationAttendue[] = [];

  for (const mission of missions) {
    if (mission.statut !== "TERMINEE" || !mission.finReelleLe) continue;
    if (evaluations.some((evaluation) => evaluation.missionId === mission.id)) continue;
    if (!finEncoreSuivie(mission.finReelleLe, rythmes, maintenant)) continue;
    attendues.push({ motif: "FIN_MISSION", missionId: mission.id, ...jugee(startOfDay(mission.finReelleLe), maintenant) });
  }

  const enCours = missions.filter((mission) => mission.statut === "EN_COURS" && mission.demarrageReelLe);
  if (enCours.length > 0) {
    const derniere = evaluations.reduce<Date | null>(
      (plusRecente, evaluation) => (!plusRecente || evaluation.evalueeLe > plusRecente ? evaluation.evalueeLe : plusRecente),
      null,
    );
    const depart =
      derniere ??
      enCours.reduce((plusAncien, mission) => (mission.demarrageReelLe! < plusAncien ? mission.demarrageReelLe! : plusAncien), enCours[0].demarrageReelLe!);
    const dueLe = addMonths(derniere ? startOfDay(depart) : depuis(depart, rythmes), PERIODICITE_EVALUATION_MOIS);
    attendues.push({ motif: "ANNUELLE", missionId: null, ...jugee(dueLe, maintenant) });
  }
  return attendues;
}
