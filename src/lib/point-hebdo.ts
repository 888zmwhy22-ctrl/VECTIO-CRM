/**
 * =============================================================================
 *  Le calendrier et la ligne hiérarchique du point hebdo (lot 10f)
 * =============================================================================
 *  AUCUNE REQUÊTE ICI : des fonctions pures, testées sans base, comme
 *  `rythme.ts`. Le service (`services/points-hebdo.ts`) lit, ces fonctions
 *  jugent — « en retard » ne se décide qu'à cet endroit.
 *
 *  LA SEMAINE EST CELLE DE LA GRILLE D'ACTIVITÉ : du lundi au dimanche, heure
 *  de Paris, désignée par le texte de son lundi (`clePeriode`, `periodes.ts`).
 *  Les jours se comptent en jours CIVILS (`addDays`) : à l'heure d'été, une
 *  journée fait 25 heures.
 *
 *  LE POINT PORTE SUR LA SEMAINE ÉCOULÉE et se fait le jour réglé
 *  (`jourPointHebdo`, lundi par défaut) de la semaine SUIVANTE : c'est son
 *  échéance, en fin de journée. Il peut être ENVOYÉ dès le vendredi de la
 *  semaine elle-même — pour qui part en congé —, et ses chiffres sont alors
 *  arrêtés ce jour-là, ce que l'écran dit.
 * =============================================================================
 */

import { addDays, endOfDay } from "date-fns";
import { bornesPeriode, clePeriode, dateDeCle, periodePrecedente } from "@/lib/periodes";
import type { EtatPointHebdo, StatutPointHebdo } from "@/lib/referentiels";

/** Le lundi (clé) de la semaine qui contient cette date. */
export function semaineDe(date: Date): string {
  return clePeriode(date, "SEMAINE");
}

/** La semaine écoulée : celle dont on fait le point aujourd'hui. */
export function semaineEcoulee(maintenant: Date): string {
  return periodePrecedente(semaineDe(maintenant), "SEMAINE");
}

/** Le vendredi de la semaine, à minuit : on peut envoyer son point dès ce moment. */
export function ouvertureDeLEnvoi(semaine: string): Date {
  return addDays(dateDeCle(semaine), 4);
}

/** Vrai si le point de cette semaine peut déjà être envoyé. */
export function envoiOuvert(semaine: string, maintenant: Date): boolean {
  return maintenant >= ouvertureDeLEnvoi(semaine);
}

/**
 * L'échéance : le jour du point (1 = lundi … 5 = vendredi) de la semaine
 * SUIVANTE, en fin de journée. Au-delà, un point non envoyé est en retard.
 */
export function echeanceDuPoint(semaine: string, jourPointHebdo: number): Date {
  const jour = Math.min(5, Math.max(1, Math.trunc(jourPointHebdo) || 1));
  return endOfDay(addDays(dateDeCle(semaine), 7 + jour - 1));
}

/**
 * LA PERSONNE ÉTAIT-ELLE LÀ CETTE SEMAINE ? (règle 31) Aucun point n'est dû
 * pour une semaine qui se TERMINE avant son arrivée (création de sa fiche),
 * ni pour une semaine qui COMMENCE après sa désactivation. Une semaine
 * d'arrivée ou de départ, elle, appelle un point — le responsable peut la
 * déclarer non concernée.
 */
export function presentLaSemaine(
  semaine: string,
  presence: { arriveeLe: Date; desactiveLe: Date | null },
): boolean {
  const { debut, fin } = bornesPeriode(semaine, "SEMAINE");
  if (fin < presence.arriveeLe) return false;
  if (presence.desactiveLe && debut > presence.desactiveLe) return false;
  return true;
}

/**
 * L'ÉTAT AFFICHÉ d'un point. Les statuts stockés passent tels quels — un
 * point envoyé, validé ou non concerné n'est jamais en retard. Sans envoi :
 * « hors période » si la personne n'était pas là, « en retard » après
 * l'échéance, « à remplir » sinon.
 */
export function etatDuPoint(p: {
  statut: StatutPointHebdo | null;
  semaine: string;
  jourPointHebdo: number;
  maintenant: Date;
  presence: { arriveeLe: Date; desactiveLe: Date | null };
}): EtatPointHebdo {
  if (p.statut && p.statut !== "A_REMPLIR") return p.statut;
  if (!presentLaSemaine(p.semaine, p.presence)) return "HORS_PERIODE";
  if (p.maintenant > echeanceDuPoint(p.semaine, p.jourPointHebdo)) return "EN_RETARD";
  return "A_REMPLIR";
}

// -----------------------------------------------------------------------------
//  La ligne hiérarchique
// -----------------------------------------------------------------------------

/** Ce qu'il faut savoir d'une fiche pour remonter la pyramide. */
export type MaillonPyramide = { id: string; responsableId: string | null; actif: boolean };

/** Profondeur maximale parcourue : le même garde-fou que `descendanceDe`. */
const PROFONDEUR_MAX = 10;

/**
 * Les ASCENDANTS d'une personne, du n+1 vers le sommet, désactivés compris.
 * Un cycle introduit en base en contournant `verifierResponsable` arrête la
 * remontée au lieu de la faire tourner sans fin.
 */
export function ascendantsDe(personneId: string, parId: ReadonlyMap<string, MaillonPyramide>): string[] {
  const ligne: string[] = [];
  const vus = new Set<string>([personneId]);
  let courant = parId.get(personneId)?.responsableId ?? null;
  while (courant && !vus.has(courant) && ligne.length < PROFONDEUR_MAX) {
    ligne.push(courant);
    vus.add(courant);
    courant = parId.get(courant)?.responsableId ?? null;
  }
  return ligne;
}

/**
 * LE VALIDATEUR ATTENDU : le n+1 ; s'il est désactivé (règle 31), le suivant
 * ACTIF dans la ligne. `null` pour qui est au sommet : son point n'appelle pas
 * de validation, « rempli » est son état final.
 */
export function validateurAttendu(
  ascendants: readonly string[],
  parId: ReadonlyMap<string, MaillonPyramide>,
): string | null {
  return ascendants.find((id) => parId.get(id)?.actif) ?? null;
}

/**
 * Qui peut valider (ou rouvrir, ou déclarer non concerné) : le validateur
 * attendu, et quiconque est PLUS HAUT dans la ligne — qui valide alors « à
 * la place de » l'attendu. Jamais un pair, jamais une autre branche, jamais
 * soi-même, jamais un désactivé.
 */
export function roleDansLaLigne(
  acteurId: string,
  personneId: string,
  parId: ReadonlyMap<string, MaillonPyramide>,
): { peutValider: boolean; aLaPlaceDe: string | null } {
  if (acteurId === personneId || !parId.get(acteurId)?.actif) return { peutValider: false, aLaPlaceDe: null };
  const ascendants = ascendantsDe(personneId, parId);
  const rang = ascendants.indexOf(acteurId);
  if (rang < 0) return { peutValider: false, aLaPlaceDe: null };
  const attendu = validateurAttendu(ascendants, parId);
  return { peutValider: true, aLaPlaceDe: attendu && attendu !== acteurId ? attendu : null };
}

/** Les dernières semaines écoulées, de la plus récente à la plus ancienne. */
export function semainesEcoulees(maintenant: Date, nombre: number): string[] {
  const cles: string[] = [];
  let cle = semaineEcoulee(maintenant);
  for (let i = 0; i < nombre; i += 1) {
    cles.push(cle);
    cle = periodePrecedente(cle, "SEMAINE");
  }
  return cles;
}
