/**
 * =============================================================================
 *  Listes paginées — forme commune à toutes les lectures de liste
 * =============================================================================
 *  Un écran pagine parce qu'un tableau de 20 000 lignes est illisible. Une API
 *  pagine pour une autre raison, plus dure : sans borne, un appel innocent
 *  (`GET /contacts`) ramènerait toute la base en une réponse, et la petite
 *  instance qui héberge le CRM y passerait. Le plafond est donc posé ICI, une
 *  fois, pour l'interface comme pour l'API et l'assistant IA — et il ne peut
 *  pas être relevé par l'appelant.
 *
 *  `total` compte TOUTES les lignes qui correspondent aux filtres, pas
 *  seulement celles de la page : sans lui, on ne peut ni afficher « 1 à 25 sur
 *  312 », ni savoir qu'il reste des pages à demander.
 * =============================================================================
 */

/** Taille de page par défaut, celle des écrans de liste. */
export const PAR_PAGE_DEFAUT = 25;

/**
 * Plafond absolu. Un appelant qui demande 10 000 lignes en reçoit 200 : on
 * préfère une réponse tronquée et annoncée (`total` dit ce qui manque) à une
 * requête qui met la base à genoux.
 */
export const PAR_PAGE_MAX = 200;

/** Ce que renvoie toute lecture de liste des services. */
export type Liste<T> = {
  /** Nombre total de lignes correspondant aux filtres, toutes pages confondues. */
  total: number;
  page: number;
  parPage: number;
  lignes: T[];
};

/** Bornes de pagination, toujours valides quelles que soient les valeurs reçues. */
export function bornesPage(filtres: { page?: number | null; parPage?: number | null }): {
  page: number;
  parPage: number;
  skip: number;
  take: number;
} {
  const page = Math.max(1, Math.floor(filtres.page ?? 1) || 1);
  const demande = Math.floor(filtres.parPage ?? PAR_PAGE_DEFAUT) || PAR_PAGE_DEFAUT;
  const parPage = Math.min(PAR_PAGE_MAX, Math.max(1, demande));

  return { page, parPage, skip: (page - 1) * parPage, take: parPage };
}

/** Assemble le résultat d'une lecture de liste. */
export function liste<T>(
  lignes: T[],
  total: number,
  bornes: { page: number; parPage: number },
): Liste<T> {
  return { total, page: bornes.page, parPage: bornes.parPage, lignes };
}
