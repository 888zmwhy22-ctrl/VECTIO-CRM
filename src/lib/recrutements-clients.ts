/**
 * =============================================================================
 *  Recrutement chez un client — calculs purs (23/12/2026, décision de Louis)
 * =============================================================================
 *  UN SEUL CALCUL DU FEE (règle 21) : salaire d'embauche × pourcentage, en
 *  entiers (règle 27). Le pourcentage est en CENTIÈMES de point (2000 = 20 %),
 *  le salaire en centimes ; un seul arrondi, à l'euro près du centime. Le fee
 *  se paie en UNE fois, le jour du recrutement — c'est la date du « CA
 *  recrutement ». Il ne se stocke pas : changer le salaire saisi change le fee.
 * =============================================================================
 */

/** Le fee d'un recrutement, en centimes — `null` tant qu'un des deux manque. */
export function feeDuRecrutement(
  salaireRecruteCentimes: number | null | undefined,
  pourcentageFeesCentiemes: number | null | undefined,
): number | null {
  if (!salaireRecruteCentimes || !pourcentageFeesCentiemes) return null;
  if (salaireRecruteCentimes <= 0 || pourcentageFeesCentiemes <= 0) return null;
  return Math.round((salaireRecruteCentimes * pourcentageFeesCentiemes) / 10_000);
}

/** « 20 % », « 18,5 % » : un pourcentage en centièmes de point, lu par un humain. */
export function pourcentageLisible(centiemes: number | null | undefined): string {
  if (centiemes === null || centiemes === undefined) return "—";
  return `${(centiemes / 100).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} %`;
}

/**
 * Le CA recrutement d'un ensemble de recrutements : la somme des fees des
 * RECRUTÉS. Un recrutement en cours ou abandonné ne rapporte rien.
 */
export function caRecrutement(
  recrutements: readonly { statut: string; salaireRecruteCentimes: number | null; pourcentageFeesCentiemes: number | null }[],
): { centimes: number; nombre: number } {
  let centimes = 0;
  let nombre = 0;
  for (const recrutement of recrutements) {
    if (recrutement.statut !== "RECRUTE") continue;
    const fee = feeDuRecrutement(recrutement.salaireRecruteCentimes, recrutement.pourcentageFeesCentiemes);
    if (fee === null) continue;
    centimes += fee;
    nombre += 1;
  }
  return { centimes, nombre };
}
