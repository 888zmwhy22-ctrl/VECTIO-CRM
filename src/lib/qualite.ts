/**
 * =============================================================================
 *  Qualité ISO 9001 — les jugements du registre, en fonctions pures
 * =============================================================================
 *  Ce fichier ne lit pas la base : il reçoit une réclamation et ses actions
 *  déjà lues, et dit OÙ elle en est, si elle peut être close, si une action est
 *  en retard. Écrits une fois, ces jugements servent au service, à Ma journée,
 *  au registre et, plus tard, aux indicateurs qualité et au dossier d'audit —
 *  qui ne peuvent donc pas dire autre chose que l'écran (règle 21).
 *
 *  POURQUOI L'ÉTAPE SE CALCULE : « action en cours » ou « efficacité à
 *  vérifier » se lisent sur les actions. Stockés sur la réclamation, ils
 *  finiraient par contredire ses actions au premier oubli — et c'est
 *  exactement la contradiction qu'un auditeur repère.
 * =============================================================================
 */

import { startOfDay } from "date-fns";
import type { EtapeReclamation } from "@/lib/referentiels";

export type ActionJugee = {
  realiseeLe: Date | null;
  efficaciteVerifieeLe: Date | null;
  efficace: boolean | null;
  echeanceLe: Date;
  archiveLe?: Date | null;
};

export type ReclamationJugee = { statut: string };

/** Les actions qui comptent : une action archivée a été saisie par erreur. */
function actionsVivantes<T extends ActionJugee>(actions: readonly T[]): T[] {
  return actions.filter((action) => !action.archiveLe);
}

/**
 * La dernière action dont l'efficacité a été vérifiée. C'est elle qui dit si
 * le problème est réglé : une première action jugée inefficace, suivie d'une
 * seconde efficace, laisse une réclamation close.
 */
function derniereVerifiee<T extends ActionJugee>(actions: readonly T[]): T | null {
  const verifiees = actions.filter((action) => action.efficaciteVerifieeLe !== null);
  if (verifiees.length === 0) return null;
  return verifiees.reduce((plusRecente, action) =>
    action.efficaciteVerifieeLe!.getTime() > plusRecente.efficaciteVerifieeLe!.getTime() ? action : plusRecente,
  );
}

export function etapeReclamation(reclamation: ReclamationJugee, actions: readonly ActionJugee[]): EtapeReclamation {
  if (reclamation.statut === "CLOSE") return "CLOSE";
  if (reclamation.statut === "SANS_SUITE") return "SANS_SUITE";
  if (reclamation.statut === "OUVERTE") return "A_ANALYSER";

  const vivantes = actionsVivantes(actions);
  if (vivantes.length === 0) return "A_DECIDER";
  if (vivantes.some((action) => action.realiseeLe === null)) return "ACTIONS_EN_COURS";
  if (vivantes.some((action) => action.efficaciteVerifieeLe === null)) return "A_VERIFIER";
  // Tout est fait et vérifié : si la DERNIÈRE vérification a jugé l'action
  // inefficace, il faut en décider une autre.
  return derniereVerifiee(vivantes)?.efficace ? "A_CLORE" : "A_DECIDER";
}

/**
 * Pourquoi la réclamation ne peut pas être close, ou `null`. Une seule règle,
 * celle de l'exigence 10.2.1 : chaque action est faite ET son efficacité
 * vérifiée, et la dernière vérification l'a jugée efficace.
 */
export function refusCloture(reclamation: ReclamationJugee, actions: readonly ActionJugee[]): string | null {
  if (reclamation.statut === "CLOSE" || reclamation.statut === "SANS_SUITE") return "Cette réclamation est déjà close.";
  if (reclamation.statut === "OUVERTE") return "Analysez d'abord la cause : une réclamation se clôt sur une cause connue.";
  const vivantes = actionsVivantes(actions);
  if (vivantes.length === 0) {
    return "Aucune action n'a été décidée. Si aucune n'est nécessaire, closez-la « sans action », avec le motif.";
  }
  const nonFaites = vivantes.filter((action) => action.realiseeLe === null).length;
  if (nonFaites > 0) return `${nonFaites} action(s) ne sont pas encore faites.`;
  const nonVerifiees = vivantes.filter((action) => action.efficaciteVerifieeLe === null).length;
  if (nonVerifiees > 0) return `L'efficacité de ${nonVerifiees} action(s) n'a pas été vérifiée.`;
  if (!derniereVerifiee(vivantes)?.efficace) {
    return "La dernière action a été jugée inefficace : décidez-en une autre avant de clore.";
  }
  return null;
}

/** Une action pas faite dont l'échéance est passée (la veille ou avant). */
export function actionEnRetard(action: ActionJugee, maintenant: Date): boolean {
  return action.realiseeLe === null && !action.archiveLe && action.echeanceLe.getTime() < startOfDay(maintenant).getTime();
}

/** Une réclamation qui n'est pas close, quelle que soit son étape. */
export function reclamationOuverte(reclamation: ReclamationJugee): boolean {
  return reclamation.statut === "OUVERTE" || reclamation.statut === "ANALYSEE";
}

/** Le numéro tel que l'auditeur le cite : « R-0042 ». */
export function numeroReclamation(numero: number): string {
  return `R-${String(numero).padStart(4, "0")}`;
}
