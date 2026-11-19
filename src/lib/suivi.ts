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
};

export const RYTHMES_QUALITE_PAR_DEFAUT: RythmesQualite = {
  premierPointSuiviJours: 30,
  periodicitePointConsultantJours: 90,
  periodicitePointClientJours: 90,
  periodiciteEnqueteMois: 6,
};

/**
 * Une enquête de fin de mission n'est plus attendue au-delà de ce délai après
 * la fin : interroger un client trois mois après le départ du consultant ne
 * mesure plus rien, et les missions closes avant le lot ne doivent pas toutes
 * apparaître « en retard » le jour où on l'allume.
 */
export const DELAI_ENQUETE_FIN_JOURS = 60;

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
    : addDays(startOfDay(mission.demarrageReelLe), rythmes.premierPointSuiviJours);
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
    const limite = addDays(startOfDay(mission.finReelleLe), DELAI_ENQUETE_FIN_JOURS);
    if (limite.getTime() < startOfDay(maintenant).getTime()) return null;
    return { motif: "FIN_MISSION", ...jugee(startOfDay(mission.finReelleLe), maintenant) };
  }
  if (mission.statut !== "EN_COURS" || !mission.demarrageReelLe) return null;
  const derniere = enquetes.reduce<Date | null>(
    (plusRecente, enquete) => (!plusRecente || enquete.reponduLe > plusRecente ? enquete.reponduLe : plusRecente),
    null,
  );
  const dueLe = addMonths(startOfDay(derniere ?? mission.demarrageReelLe), rythmes.periodiciteEnqueteMois);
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
