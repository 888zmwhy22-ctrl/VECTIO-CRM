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
  addQuarters,
  addWeeks,
  addYears,
  endOfMonth,
  endOfQuarter,
  endOfWeek,
  endOfYear,
  format,
  getISOWeek,
  getQuarter,
  startOfMonth,
  startOfQuarter,
  startOfWeek,
  startOfYear,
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

/** Le premier jour de la période qui contient cette date. */
function debut(date: Date, periodicite: PeriodiciteObjectif): Date {
  switch (periodicite) {
    case "SEMAINE":
      // La semaine commence le LUNDI : par défaut date-fns démarre le
      // dimanche, ce qui couperait chaque semaine commerciale en deux.
      return startOfWeek(date, { weekStartsOn: 1 });
    case "MOIS":
      return startOfMonth(date);
    case "TRIMESTRE":
      return startOfQuarter(date);
    case "ANNEE":
      return startOfYear(date);
  }
}

/** Avance (ou recule) d'un nombre de périodes. */
function decaler(date: Date, periodicite: PeriodiciteObjectif, n: number): Date {
  switch (periodicite) {
    case "SEMAINE":
      return addWeeks(date, n);
    case "MOIS":
      return addMonths(date, n);
    case "TRIMESTRE":
      return addQuarters(date, n);
    case "ANNEE":
      return addYears(date, n);
  }
}

/** La clé de la période qui contient cette date. */
export function clePeriode(date: Date, periodicite: PeriodiciteObjectif): string {
  return cleJour(debut(date, periodicite));
}

/** Vrai si la clé désigne bien le DÉBUT d'une période de ce type. */
export function estDebutDePeriode(cle: string, periodicite: PeriodiciteObjectif): boolean {
  return estCleJour(cle) && clePeriode(dateDeCle(cle), periodicite) === cle;
}

/** Premier et dernier instant de la période. */
export function bornesPeriode(cle: string, periodicite: PeriodiciteObjectif): { debut: Date; fin: Date } {
  const premier = dateDeCle(cle);
  const fins: Record<PeriodiciteObjectif, Date> = {
    SEMAINE: endOfWeek(premier, { weekStartsOn: 1 }),
    MOIS: endOfMonth(premier),
    TRIMESTRE: endOfQuarter(premier),
    ANNEE: endOfYear(premier),
  };
  return { debut: premier, fin: fins[periodicite] };
}

/** La période d'avant — celle que « copier la période précédente » recopie. */
export function periodePrecedente(cle: string, periodicite: PeriodiciteObjectif): string {
  return cleJour(decaler(dateDeCle(cle), periodicite, -1));
}

export function periodeSuivante(cle: string, periodicite: PeriodiciteObjectif): string {
  return cleJour(decaler(dateDeCle(cle), periodicite, 1));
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

/** « Semaine 46 (du 9 nov.) », « Novembre 2026 », « 4e trimestre 2026 », « Année 2026 ». */
export function libellePeriode(cle: string, periodicite: PeriodiciteObjectif): string {
  const premier = dateDeCle(cle);
  switch (periodicite) {
    case "SEMAINE":
      return `Semaine ${getISOWeek(premier)} (du ${format(premier, "d MMM", { locale: fr })})`;
    case "TRIMESTRE":
      return `${getQuarter(premier)}${getQuarter(premier) === 1 ? "er" : "e"} trimestre ${format(premier, "yyyy")}`;
    case "ANNEE":
      return `Année ${format(premier, "yyyy")}`;
    case "MOIS": {
      const mois = format(premier, "MMMM yyyy", { locale: fr });
      return mois.charAt(0).toUpperCase() + mois.slice(1);
    }
  }
}
