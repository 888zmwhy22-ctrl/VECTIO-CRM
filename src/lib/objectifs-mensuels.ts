/**
 * =============================================================================
 *  Les objectifs en nombres entiers, mois par mois (lot 16)
 * =============================================================================
 *  DÉCISION DE LOUIS DU 07/12/2026, qui remplace le rythme par jour ouvré :
 *
 *    · un objectif se fixe PAR MOIS, en nombre ENTIER (un D+, un euro, une
 *      personne en mission) ;
 *    · le trimestre est la SOMME de ses mois, l'année la somme des douze ;
 *    · une SEMAINE n'a pas d'objectif : on y lit le réalisé, et « reste à
 *      faire ce mois : N » ;
 *    · un STOCK (ETP en mission, niveaux qualité) vaut le niveau du DERNIER
 *      mois de la période — il ne s'additionne pas.
 *
 *  L'ANCIEN RYTHME RESTE LISIBLE : un mois sans ligne mensuelle se lit depuis
 *  lui, ARRONDI à l'entier (`valeurArrondieDuMois`). C'est le même calcul que
 *  l'écran « Objectifs en mois entiers » montre en aperçu et écrit : ce qui
 *  est affiché avant la conversion est exactement ce qu'elle écrira.
 *
 *  PUR : aucune requête. Le calendrier arrive en paramètre.
 * =============================================================================
 */

import type { Calendrier } from "@/lib/calendrier";
import {
  fraction,
  valeurFlux,
  versionEnVigueur,
  type Fraction,
  type ObjectifCalcul,
} from "@/lib/rythmes-objectifs";
import { estIndicateurQualite, uniteObjectif } from "@/lib/referentiels";

/** Un mois : année et numéro (1 à 12). */
export type Mois = { annee: number; mois: number };

const deux = (n: number) => String(n).padStart(2, "0");

/** « 2026-05-01 » et « 2026-05-31 ». */
export function bornesDuMois({ annee, mois }: Mois): { debut: string; fin: string } {
  const dernier = new Date(annee, mois, 0).getDate();
  return { debut: `${annee}-${deux(mois)}-01`, fin: `${annee}-${deux(mois)}-${deux(dernier)}` };
}

/** Le mois d'un jour « AAAA-MM-JJ ». */
export function moisDuJour(jour: string): Mois {
  return { annee: Number(jour.slice(0, 4)), mois: Number(jour.slice(5, 7)) };
}

/** Un mois se compare comme un nombre : 2026 × 12 + 5. */
export const rangDuMois = ({ annee, mois }: Mois) => annee * 12 + (mois - 1);
const moisDuRang = (rang: number): Mois => ({ annee: Math.floor(rang / 12), mois: (rang % 12) + 1 });

/**
 * Les mois ENTIERS qui composent une période, ou `null` si elle n'en est pas
 * faite — une semaine, un « depuis le 12 ». C'est ce qui décide qu'une
 * période a un objectif : pas de prorata, donc pas d'objectif sur un
 * morceau de mois.
 */
export function moisEntiersDe(debut: string, fin: string): Mois[] | null {
  if (debut.slice(8) !== "01") return null;
  const dernierMois = moisDuJour(fin);
  if (bornesDuMois(dernierMois).fin !== fin) return null;
  const mois: Mois[] = [];
  for (let rang = rangDuMois(moisDuJour(debut)); rang <= rangDuMois(dernierMois); rang += 1) mois.push(moisDuRang(rang));
  return mois.length > 0 ? mois : null;
}

/**
 * LE PAS ENTIER d'un indicateur, dans son unité de stockage : 1 pour un
 * nombre, 100 centimes pour un euro, 100 centièmes pour une personne en
 * mission. Les objectifs QUALITÉ sont des niveaux (une note de 4,2 sur 5, un
 * taux de 85 %) : ils gardent leurs centièmes — l'onglet « Tableau de bord » ne
 * les montre pas.
 */
export function pasEntier(indicateur: string): bigint {
  if (estIndicateurQualite(indicateur)) return BigInt(1);
  return uniteObjectif(indicateur) === "NOMBRE" ? BigInt(1) : BigInt(100);
}

/** Une valeur est-elle un multiple entier de son pas ? */
export function estEntiere(indicateur: string, valeur: bigint): boolean {
  return valeur % pasEntier(indicateur) === BigInt(0);
}

/**
 * Arrondi au pas le plus proche, la moitié vers le haut : 7,5 D+ → 8.
 * En entiers seulement (règle 27) : n ÷ d, ramené au pas.
 */
export function arrondirAuPas(f: Fraction, pas: bigint): bigint {
  // (2n + d·pas) ÷ (2·d·pas), tronqué vers le bas, puis × pas — l'arrondi
  // « moitié vers le haut » sans un seul flottant.
  const numerateur = BigInt(2) * f.n + f.d * pas;
  const denominateur = BigInt(2) * f.d * pas;
  let quotient = numerateur / denominateur;
  if (numerateur % denominateur !== BigInt(0) && numerateur < BigInt(0)) quotient -= BigInt(1);
  return quotient * pas;
}

/**
 * CE QUE L'ANCIEN RYTHME VALAIT SUR CE MOIS, exactement — `null` s'il n'y
 * avait pas d'objectif. Pour un flux, le rythme × les jours ouvrés du mois ;
 * pour un stock, le niveau en vigueur au dernier jour du mois.
 */
export function valeurExacteDuMois(objectif: ObjectifCalcul, mois: number, cal: Calendrier): Fraction | null {
  const { debut, fin } = bornesDuMois({ annee: objectif.annee, mois });
  if (objectif.nature === "STOCK") return versionEnVigueur(objectif, fin)?.rythme ?? null;
  return valeurFlux(objectif, debut, fin, cal);
}

/** La même, arrondie à l'entier de l'indicateur. */
export function valeurArrondieDuMois(
  objectif: ObjectifCalcul,
  indicateur: string,
  mois: number,
  cal: Calendrier,
): bigint | null {
  const exacte = valeurExacteDuMois(objectif, mois, cal);
  return exacte === null ? null : arrondirAuPas(exacte, pasEntier(indicateur));
}

/**
 * CE QU'UN OBJECTIF VAUT SUR DES MOIS ENTIERS. Flux : la somme des mois qui
 * en ont un (aucun → `null` : pas d'objectif n'est pas un objectif de zéro).
 * Stock : le niveau du dernier mois.
 */
export function valeurSurMois(
  nature: "FLUX" | "STOCK",
  mois: readonly Mois[],
  valeurDe: (mois: Mois) => bigint | null,
): bigint | null {
  if (mois.length === 0) return null;
  if (nature === "STOCK") return valeurDe(mois[mois.length - 1]);
  let total: bigint | null = null;
  for (const m of mois) {
    const valeur = valeurDe(m);
    if (valeur !== null) total = (total ?? BigInt(0)) + valeur;
  }
  return total;
}

/** Une valeur entière en `Fraction`, pour les appelants qui en attendent une. */
export const enFraction = (valeur: bigint): Fraction => fraction(valeur);

/** Les douze mois d'une année, pour boucler. */
export function moisDeLAnnee(annee: number): Mois[] {
  return Array.from({ length: 12 }, (_, i) => ({ annee, mois: i + 1 }));
}
