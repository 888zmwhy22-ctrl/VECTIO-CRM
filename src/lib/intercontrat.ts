/**
 * Le seuil de vigilance du taux d'intercontrat (règle 19), écrit une fois.
 *
 * Au-delà de 15 % de salariés sans mission, c'est de la marge qui ne rentre
 * pas : la case passe en danger. Fonction pure, lue par la page Consultants ;
 * le tableau de bord figé garde son propre affichage (règle 34).
 */
export const SEUIL_VIGILANCE_INTERCONTRAT = 15;

export function tonDuTauxIntercontrat(taux: number): "danger" | "neutre" {
  return taux > SEUIL_VIGILANCE_INTERCONTRAT ? "danger" : "neutre";
}
