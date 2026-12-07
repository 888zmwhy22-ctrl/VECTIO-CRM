/**
 * =============================================================================
 *  L'ordre des alertes de Ma journée (chantier « Simplification », lot S2)
 * =============================================================================
 *  Ma journée montrait jusqu'à une douzaine d'encadrés « à traiter » les uns
 *  sous les autres : le plus important se perdait sous le plus récent. Avec
 *  `JOURNEE_ESSENTIELLE`, TROIS alertes se voient, les autres se replient
 *  derrière « + N autres » — repliées, jamais retirées.
 *
 *  L'ordre est une décision de Louis (docs/PLAN-SIMPLIFICATION.md) :
 *
 *    1. LA LOI — information RGPD en retard, pièces de vigilance, contrats ;
 *    2. UNE DÉCISION ATTENDUE DE MOI — accès, accords de démarrage, point
 *       hebdo à valider, bilans, réclamations ;
 *    3. L'ARGENT EN JEU — clients sans nouvelles, suivi des missions, vente
 *       croisée, plafond des appels à l'IA.
 *
 *  À priorité égale, ce qui est EN RETARD passe devant, puis l'ordre d'arrivée
 *  (celui de l'écran d'avant) : le tri est STABLE, deux lectures du même état
 *  montrent la même chose.
 *
 *  Fonction pure, sans base ni horloge : `tests/alertes-journee.test.ts`.
 * =============================================================================
 */

export const PRIORITES_ALERTE = ["LOI", "DECISION", "ARGENT"] as const;
export type PrioriteAlerte = (typeof PRIORITES_ALERTE)[number];

/** Combien se voient avant « + N autres ». */
export const ALERTES_VISIBLES = 3;

export type AlerteJournee<T> = {
  cle: string;
  priorite: PrioriteAlerte;
  /** Une échéance est dépassée : à priorité égale, elle passe devant. */
  enRetard: boolean;
  contenu: T;
};

export function classerAlertes<T>(
  alertes: readonly AlerteJournee<T>[],
  visibles: number = ALERTES_VISIBLES,
): { visibles: AlerteJournee<T>[]; autres: AlerteJournee<T>[] } {
  const rang = (alerte: AlerteJournee<T>) => PRIORITES_ALERTE.indexOf(alerte.priorite);
  const classees = alertes
    .map((alerte, arrivee) => ({ alerte, arrivee }))
    .sort(
      (a, b) =>
        rang(a.alerte) - rang(b.alerte) ||
        Number(b.alerte.enRetard) - Number(a.alerte.enRetard) ||
        a.arrivee - b.arrivee,
    )
    .map(({ alerte }) => alerte);
  return { visibles: classees.slice(0, visibles), autres: classees.slice(visibles) };
}
