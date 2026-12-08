/**
 * =============================================================================
 *  Les taux de transformation du tableau de bord (lot E)
 * =============================================================================
 *  Décision de Louis du 08/12/2026 : le tableau de bord dit, entre chaque
 *  étape, quelle part passe à la suivante — P+ → RDV → Besoin → CV envoyés →
 *  RT → R+ → D+ côté business, EC1 → Propal → RH+ côté recrutement.
 *
 *  Fonction PURE, et rien d'autre : les volumes viennent des services qui les
 *  comptent pour tout le CRM (règle 21) — les jauges de la période pour le
 *  business, l'entonnoir du recrutement pour l'EC1, la Propal et le RH+.
 *  Comme l'entonnoir business (règle 21), chaque marche compte un objet
 *  différent sur la même période : un taux rapproche deux volumes, ce n'est
 *  pas un suivi de cohorte, et il peut dépasser 100 %.
 * =============================================================================
 */

export type Marche = { valeur: string; libelle: string; nombre: number | null };
export type MarcheAvecTaux = Marche & {
  /** Part de la marche PRÉCÉDENTE retrouvée ici, en % arrondi ; `null` si l'on ne peut rien dire. */
  taux: number | null;
};

/** Les marches du business, dans l'ordre décidé par Louis. */
export const MARCHES_BUSINESS = [
  { valeur: "P_PLUS", libelle: "P+" },
  { valeur: "RDV", libelle: "RDV" },
  { valeur: "BESOIN", libelle: "Besoins" },
  { valeur: "CV_ENVOYE", libelle: "CV envoyés" },
  { valeur: "RT", libelle: "RT" },
  { valeur: "R_PLUS", libelle: "R+" },
  { valeur: "D_PLUS", libelle: "D+" },
] as const;

/** Les marches du recrutement suivies par un taux. */
export const MARCHES_RECRUTEMENT = ["EC1", "PROPAL", "RH_PLUS"] as const;

/**
 * Le taux entre chaque marche et la précédente. Une précédente INCONNUE ou
 * NULLE ne donne pas de taux : « 0 % » dirait qu'on a tout perdu, alors qu'il
 * n'y avait rien à transformer.
 */
export function tauxEntreMarches(marches: readonly Marche[]): MarcheAvecTaux[] {
  return marches.map((marche, index) => {
    const precedente = index === 0 ? null : marches[index - 1].nombre;
    const taux =
      precedente === null || precedente === 0 || marche.nombre === null ? null : Math.round((marche.nombre / precedente) * 100);
    return { ...marche, taux };
  });
}
