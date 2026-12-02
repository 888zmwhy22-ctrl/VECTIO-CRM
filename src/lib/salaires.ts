/**
 * =============================================================================
 *  Les salaires : saisis en euros, stockés en centimes bruts annuels
 * =============================================================================
 *  Corrections terrain V1, point 3. Jusqu'ici un salaire se tapait en k€
 *  entiers : 25 380 € ou 3 500 € par mois ne s'écrivaient pas. Désormais on
 *  tape un montant en euros, on dit s'il est annuel ou mensuel, et l'écran
 *  affiche l'équivalent ; ce qui part au serveur est TOUJOURS un brut annuel
 *  en centimes (règle 27).
 *
 *  UN SEUL LECTEUR DE MONTANT : `lireMontantCentimes` (règle 27). Ce fichier
 *  ne relit pas un nombre lui-même, il ne fait que la conversion ×12.
 *
 *  Fonctions pures, sans base ni Next : l'écran et les tests les appellent.
 * =============================================================================
 */

import { lireMontantCentimes } from "@/lib/finance/valeurs";
import type { PeriodeSalaire } from "@/lib/referentiels";

/** Douze mois : un 13e mois se saisit en annuel (décision de Louis, 26/11/2026). */
export const MOIS_PAR_AN = 12;

/** « 3 500 » en mensuel → 4 200 000 centimes par an ; `null` si illisible ou vide. */
export function salaireAnnuelEnCentimes(texte: string, periode: PeriodeSalaire): number | null {
  const centimes = lireMontantCentimes(texte);
  if (centimes === null || centimes < 0) return null;
  return periode === "MENSUEL" ? centimes * MOIS_PAR_AN : centimes;
}

/** L'autre période, pour l'équivalent affiché sous la saisie. */
export function equivalentSalaire(
  annuelCentimes: number,
  periodeSaisie: PeriodeSalaire,
): { periode: PeriodeSalaire; centimes: number } {
  return periodeSaisie === "MENSUEL"
    ? { periode: "ANNUEL", centimes: annuelCentimes }
    : { periode: "MENSUEL", centimes: Math.round(annuelCentimes / MOIS_PAR_AN) };
}
