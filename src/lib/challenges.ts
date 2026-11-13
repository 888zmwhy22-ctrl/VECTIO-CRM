/**
 * =============================================================================
 *  Le challenge : classement, ex æquo, barème (lot 10g)
 * =============================================================================
 *  Fonctions PURES, testables sans base — même raisonnement que `rythme.ts` :
 *  aucune requête, aucun second calcul des scores. Ce fichier ne sait QUE
 *  classer des scores déjà comptés ailleurs (`indicateurs.ts`,
 *  `pilotage.ts`, règle 21).
 *
 *  LE CA ET LA MARGE NE SE COMBINENT PAS avec d'autres indicateurs : un
 *  challenge financier porte un seul indicateur et se classe en VALEUR
 *  (centimes). Un challenge non financier porte un ou plusieurs
 *  indicateurs et se classe en POINTS (barème).
 * =============================================================================
 */

import { indicateurChallengeEstFinancier, type IndicateurChallenge } from "@/lib/referentiels";

/** Nombre d'équipes proposées par le formulaire de création (règle 28 : pas de ligne ajoutée en JS). */
export const EQUIPES_MAX = 8;

export type BaremeIndicateur = {
  indicateur: IndicateurChallenge;
  points: number;
  prospectsSeulement: boolean;
};

/**
 * Un challenge financier porte UN SEUL indicateur, CA ou marge, et aucun
 * autre. Un challenge non financier n'en porte aucun des deux. Mélanger les
 * deux rendrait un « total de points » absurde (des centimes additionnés à
 * des RT).
 */
export function baremeValide(bareme: readonly BaremeIndicateur[]): { valide: true } | { valide: false; motif: string } {
  if (bareme.length === 0) return { valide: false, motif: "Choisissez au moins un indicateur." };
  const financiers = bareme.filter((b) => indicateurChallengeEstFinancier(b.indicateur));
  if (financiers.length > 0 && bareme.length > 1) {
    return {
      valide: false,
      motif: "Le chiffre d'affaires et la marge ne se combinent pas avec d'autres indicateurs : un challenge financier porte un seul indicateur.",
    };
  }
  const doublons = new Set(bareme.map((b) => b.indicateur));
  if (doublons.size !== bareme.length) {
    return { valide: false, motif: "Un même indicateur ne peut être choisi deux fois." };
  }
  return { valide: true };
}

/** Un challenge financier est classé en valeur (CA ou marge, en centimes). */
export function challengeFinancier(bareme: readonly BaremeIndicateur[]): boolean {
  return bareme.length === 1 && indicateurChallengeEstFinancier(bareme[0].indicateur);
}

export type ScorePourClassement = {
  cibleId: string;
  cibleType: "UTILISATEUR" | "EQUIPE";
  cibleNom: string;
  /** Total (points, ou valeur en centimes pour un challenge financier). */
  valeur: number;
  /** Détail par indicateur — pour l'affichage et pour la clôture. */
  detail: Record<string, number>;
};

export type LigneClassement = ScorePourClassement & {
  rang: number;
};

/**
 * Classe des scores du plus grand au plus petit, en ex æquo : deux scores
 * égaux reçoivent le MÊME rang, et le rang suivant est SAUTÉ (1, 1, 3…),
 * comme un classement sportif.
 */
export function classerAvecExAequo(scores: readonly ScorePourClassement[]): LigneClassement[] {
  const tries = [...scores].sort((a, b) => b.valeur - a.valeur);
  const classement: LigneClassement[] = [];
  let rangCourant = 0;
  let dernierValeur: number | null = null;
  tries.forEach((score, index) => {
    if (dernierValeur === null || score.valeur !== dernierValeur) {
      rangCourant = index + 1;
      dernierValeur = score.valeur;
    }
    classement.push({ ...score, rang: rangCourant });
  });
  return classement;
}

/**
 * L'évolution d'une cible : l'écart entre son rang actuel et celui qu'elle
 * avait dans le MÊME classement, calculé jusqu'à J-7 (règle 20 : rien n'est
 * stocké, tout se recalcule à la demande). Un rang qui baisse numériquement
 * (de 3 à 1) est une PROGRESSION : l'écart est donc `ancien - actuel`.
 *
 * `null` pour une cible absente du classement d'il y a 7 jours (elle vient
 * d'entrer, ou le challenge est trop jeune) : on ne doit rien en dire.
 */
export function evolutionDesPlaces(
  classementActuel: readonly LigneClassement[],
  classementAnterieur: readonly LigneClassement[],
): Map<string, number | null> {
  const parCibleAnterieur = new Map(classementAnterieur.map((ligne) => [ligne.cibleId, ligne.rang]));
  const evolution = new Map<string, number | null>();
  for (const ligne of classementActuel) {
    const avant = parCibleAnterieur.get(ligne.cibleId);
    evolution.set(ligne.cibleId, avant === undefined ? null : avant - ligne.rang);
  }
  return evolution;
}

/** Combine les décomptes d'indicateurs d'une cible en un score, selon le barème. */
export function totalPoints(
  decompteParIndicateur: Readonly<Record<string, number>>,
  bareme: readonly BaremeIndicateur[],
): number {
  return bareme.reduce((total, b) => total + (decompteParIndicateur[b.indicateur] ?? 0) * b.points, 0);
}

/**
 * Le score d'une équipe à partir des scores de ses membres : TOTAL (addition)
 * ou MOYENNE (par membre, arrondie à l'entier le plus proche — un score
 * n'est jamais une fraction, qu'il s'agisse de points ou de centimes).
 */
export function agregerEquipe(
  valeursDesMembres: readonly number[],
  calcul: "TOTAL" | "MOYENNE",
): number {
  const total = valeursDesMembres.reduce((somme, v) => somme + v, 0);
  if (calcul === "TOTAL" || valeursDesMembres.length === 0) return total;
  return Math.round(total / valeursDesMembres.length);
}

/** Même agrégation, indicateur par indicateur, pour le détail d'une équipe. */
export function agregerDetailEquipe(
  detailsDesMembres: readonly Readonly<Record<string, number>>[],
  calcul: "TOTAL" | "MOYENNE",
): Record<string, number> {
  const indicateurs = new Set(detailsDesMembres.flatMap((d) => Object.keys(d)));
  return Object.fromEntries(
    [...indicateurs].map((indicateur) => [
      indicateur,
      agregerEquipe(detailsDesMembres.map((d) => d[indicateur] ?? 0), calcul),
    ]),
  );
}
