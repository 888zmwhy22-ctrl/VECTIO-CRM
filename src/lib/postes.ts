/**
 * =============================================================================
 *  Les postes business et le poste en vigueur un jour donné (lot « Variable »)
 * =============================================================================
 *  Les postes sont des DONNÉES (table `postes`) : on les renomme, on en ajoute
 *  depuis l'administration. Ce fichier n'en garde que le POINT DE DÉPART,
 *  créé par la migration du lot dans les deux bases — démo et réelle — et
 *  relu par le jeu de démonstration et les tests. Comme pour les
 *  habilitations, le code ne relit JAMAIS cette liste pour décider : il lit
 *  les barèmes du poste en base.
 *
 *  Et la seule règle de calcul qui vaille pour tous : quel poste une personne
 *  occupe tel jour. Écrite une fois, ici, parce que le calcul du variable, la
 *  page des règles et l'administration la posent tous les trois.
 * =============================================================================
 */

export type PosteInitial = { code: string; libelle: string; ordre: number };

/** Les cinq postes créés à l'installation — la migration en porte sa copie. */
export const POSTES_INITIAUX: readonly PosteInitial[] = [
  { code: "ALTERNANT", libelle: "Alternant", ordre: 10 },
  { code: "BUSINESS_MANAGER", libelle: "Business Manager", ordre: 20 },
  { code: "BUSINESS_UNIT_MANAGER", libelle: "Business Unit Manager", ordre: 30 },
  { code: "SENIOR_BUSINESS_UNIT_MANAGER", libelle: "Senior Business Unit Manager", ordre: 40 },
  { code: "DIRECTEUR", libelle: "Directeur", ordre: 50 },
];

/** Une ligne d'historique : le poste (ou aucun) à partir d'un jour. */
export type AffectationPoste = { posteId: string | null; du: string };

/**
 * Le poste en vigueur un jour « AAAA-MM-JJ » : celui de la ligne la plus
 * récente dont `du` ne dépasse pas ce jour. `null` avant la première ligne,
 * ou si la ligne en vigueur dit « sans variable ».
 *
 * LA COMPARAISON SE FAIT SUR LE TEXTE, et c'est juste : « AAAA-MM-JJ » se
 * trie comme la date qu'il écrit, sans fuseau ni heure.
 */
export function posteEnVigueur(affectations: readonly AffectationPoste[], jour: string): string | null {
  let retenue: AffectationPoste | null = null;
  for (const ligne of affectations) {
    if (ligne.du > jour) continue;
    if (!retenue || ligne.du > retenue.du) retenue = ligne;
  }
  return retenue?.posteId ?? null;
}

/**
 * Les périodes successives d'un historique, bornes comprises : utile à l'écran
 * (« Business Manager du 01/01 au 28/02 ») et au calcul qui doit savoir à
 * partir de quand un poste paie sur la marge. `au` vide = toujours en cours.
 */
export function periodesDePoste(
  affectations: readonly AffectationPoste[],
): { posteId: string | null; du: string; au: string | null }[] {
  const triees = [...affectations].sort((a, b) => a.du.localeCompare(b.du));
  return triees.map((ligne, rang) => {
    const suivante = triees[rang + 1];
    return { posteId: ligne.posteId, du: ligne.du, au: suivante ? veille(suivante.du) : null };
  });
}

/** La veille d'un jour « AAAA-MM-JJ », sans passer par un instant UTC. */
function veille(jour: string): string {
  const [annee, mois, date] = jour.split("-").map(Number);
  const precedent = new Date(annee, mois - 1, date - 1);
  const deuxChiffres = (valeur: number) => String(valeur).padStart(2, "0");
  return `${precedent.getFullYear()}-${deuxChiffres(precedent.getMonth() + 1)}-${deuxChiffres(precedent.getDate())}`;
}
