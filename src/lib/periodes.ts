/**
 * =============================================================================
 *  Périodes de pilotage : la semaine et le mois (lot 10a)
 * =============================================================================
 *  Une période se désigne par le TEXTE de son premier jour, « AAAA-MM-JJ » :
 *  le lundi d'une semaine, le 1er d'un mois. C'est ce texte qui est stocké
 *  sur un objectif, et la clé sous laquelle les indicateurs sont rangés.
 *
 *  POURQUOI UN TEXTE ET NON UNE DATE : une date à minuit heure de Paris est
 *  la veille à 23 h en UTC. Selon qui la lit — un test réglé en UTC, une
 *  base, un navigateur à l'étranger —, la même période tomberait un jour
 *  plus tôt. Un texte ne bouge pas, et se trie dans l'ordre chronologique.
 *
 *  AUCUNE REQUÊTE ICI : des calculs de calendrier, testables sans base. Les
 *  jours sont des jours CIVILS (piège connu : à l'heure d'été, une journée
 *  fait 25 heures).
 * =============================================================================
 */

import {
  addMonths,
  addWeeks,
  endOfMonth,
  endOfWeek,
  format,
  getISOWeek,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import { fr } from "date-fns/locale";
import type { PeriodiciteObjectif } from "@/lib/referentiels";

/** « AAAA-MM-JJ » d'une date, en heure LOCALE. */
export function cleJour(date: Date): string {
  return format(date, "yyyy-MM-dd");
}

/** La date (minuit local) d'une clé « AAAA-MM-JJ ». */
export function dateDeCle(cle: string): Date {
  const [annee, mois, jour] = cle.split("-").map(Number);
  return new Date(annee, mois - 1, jour);
}

/** Vrai si le texte est une date « AAAA-MM-JJ » qui existe. */
export function estCleJour(texte: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texte)) return false;
  return cleJour(dateDeCle(texte)) === texte;
}

/** La clé de la période qui contient cette date. La semaine commence le lundi. */
export function clePeriode(date: Date, periodicite: PeriodiciteObjectif): string {
  return cleJour(
    periodicite === "SEMAINE" ? startOfWeek(date, { weekStartsOn: 1 }) : startOfMonth(date),
  );
}

/** Vrai si la clé désigne bien le DÉBUT d'une période de ce type. */
export function estDebutDePeriode(cle: string, periodicite: PeriodiciteObjectif): boolean {
  return estCleJour(cle) && clePeriode(dateDeCle(cle), periodicite) === cle;
}

/** Premier et dernier instant de la période. */
export function bornesPeriode(cle: string, periodicite: PeriodiciteObjectif): { debut: Date; fin: Date } {
  const debut = dateDeCle(cle);
  return {
    debut,
    fin: periodicite === "SEMAINE" ? endOfWeek(debut, { weekStartsOn: 1 }) : endOfMonth(debut),
  };
}

/** La période d'avant — celle que « copier la période précédente » recopie. */
export function periodePrecedente(cle: string, periodicite: PeriodiciteObjectif): string {
  const debut = dateDeCle(cle);
  return cleJour(periodicite === "SEMAINE" ? addWeeks(debut, -1) : addMonths(debut, -1));
}

export function periodeSuivante(cle: string, periodicite: PeriodiciteObjectif): string {
  const debut = dateDeCle(cle);
  return cleJour(periodicite === "SEMAINE" ? addWeeks(debut, 1) : addMonths(debut, 1));
}

/** Les clés de toutes les périodes qui touchent l'intervalle, dans l'ordre. */
export function periodesEntre(debut: Date, fin: Date, periodicite: PeriodiciteObjectif): string[] {
  const cles: string[] = [];
  let cle = clePeriode(debut, periodicite);
  const derniere = clePeriode(fin, periodicite);
  while (cle <= derniere) {
    cles.push(cle);
    cle = periodeSuivante(cle, periodicite);
  }
  return cles;
}

/** « Semaine 46 (du 9 nov.) » ou « Novembre 2026 ». */
export function libellePeriode(cle: string, periodicite: PeriodiciteObjectif): string {
  const debut = dateDeCle(cle);
  if (periodicite === "SEMAINE") {
    return `Semaine ${getISOWeek(debut)} (du ${format(debut, "d MMM", { locale: fr })})`;
  }
  const mois = format(debut, "MMMM yyyy", { locale: fr });
  return mois.charAt(0).toUpperCase() + mois.slice(1);
}
