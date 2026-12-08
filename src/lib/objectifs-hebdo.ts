/**
 * =============================================================================
 *  Les objectifs de la SEMAINE (lot C, décisions de Louis du 08/12/2026)
 * =============================================================================
 *  Une semaine a de nouveau un objectif, en nombre ENTIER, indépendant du
 *  mois : le mois ne se recalcule JAMAIS à partir de ses semaines. Une
 *  semaine sans objectif saisi montre une PROPOSITION, modifiable : l'objectif
 *  du mois ÷ le nombre de semaines du mois, arrondi au supérieur.
 *
 *  UNE SEMAINE APPARTIENT AU MOIS DE SON JEUDI (règle ISO) : celle du lundi
 *  29 décembre 2025 au dimanche 4 janvier 2026 est la première de janvier.
 *  Un mois compte donc quatre ou cinq semaines, jamais une demie.
 *
 *  Fonctions pures, sans base : `services/objectifs.ts` les appelle.
 * =============================================================================
 */

import { cleJour } from "@/lib/periodes";
import type { Mois } from "@/lib/objectifs-mensuels";

const jourDe = (cle: string) => new Date(`${cle}T12:00:00`);
const decaler = (cle: string, jours: number) => {
  const date = jourDe(cle);
  date.setDate(date.getDate() + jours);
  return cleJour(date);
};

/** Le lundi est-il bien un lundi, et la période dure-t-elle sept jours ? */
export function estUneSemaine(debut: string, fin: string): boolean {
  return jourDe(debut).getDay() === 1 && decaler(debut, 6) === fin;
}

/** Le mois d'une semaine : celui de son jeudi. */
export function moisDeLaSemaine(lundi: string): Mois {
  const jeudi = decaler(lundi, 3);
  return { annee: Number(jeudi.slice(0, 4)), mois: Number(jeudi.slice(5, 7)) };
}

/** Les lundis des semaines d'un mois (quatre ou cinq). */
export function semainesDuMois({ annee, mois }: Mois): string[] {
  const premier = new Date(annee, mois - 1, 1, 12);
  // Le premier jeudi du mois, puis le lundi qui le précède.
  const decalage = (4 - premier.getDay() + 7) % 7;
  const jeudi = new Date(annee, mois - 1, 1 + decalage, 12);
  const lundis: string[] = [];
  for (let date = new Date(jeudi); date.getMonth() === mois - 1; date.setDate(date.getDate() + 7)) {
    lundis.push(decaler(cleJour(date), -3));
  }
  return lundis;
}

/**
 * La proposition d'une semaine : l'objectif du mois ÷ ses semaines, arrondi
 * au SUPÉRIEUR — en dessous, cinq semaines tenues ne feraient pas le mois.
 */
export function propositionDeLaSemaine(objectifDuMois: bigint, semaines: number): bigint {
  if (semaines <= 0) return BigInt(0);
  const n = BigInt(semaines);
  return (objectifDuMois + n - BigInt(1)) / n;
}
