/**
 * =============================================================================
 *  Archivage — filtres de lecture
 * =============================================================================
 *  Comptes, contacts, besoins, activités et tâches ne sont jamais supprimés :
 *  ils sont archivés. Toute lecture doit donc décider si elle les montre.
 *
 *  LA RÈGLE : par défaut, une fiche archivée n'apparaît NULLE PART — ni dans
 *  les listes, ni dans les compteurs, ni dans les menus déroulants. Un
 *  compteur qui inclurait les archives mentirait autant qu'une liste.
 *  Pour la voir, il faut le demander explicitement (filtre « Archives »).
 *
 *  Ce fichier ne dépend pas de Next.js : il sert aux pages comme aux services.
 * =============================================================================
 */

import { VUES_ARCHIVES, type VueArchives } from "@/lib/referentiels";

/** Clause à ajouter à toute lecture qui ne veut que les fiches actives. */
export const ACTIF = { archiveLe: null } as const;

/** Paramètre d'URL du filtre « archives », commun à toutes les listes. */
export const PARAMETRE_ARCHIVES = "archives";

/** Lit la vue demandée dans l'URL ; toute valeur inconnue vaut « actifs ». */
export function lireVueArchives(valeur: string | undefined | null): VueArchives {
  return VUES_ARCHIVES.some((vue) => vue.valeur === valeur)
    ? (valeur as VueArchives)
    : "actifs";
}

/** Clause Prisma correspondant à une vue. */
export function filtreArchives(
  vue: VueArchives,
): { archiveLe: null } | { archiveLe: { not: null } } | Record<string, never> {
  if (vue === "archives") return { archiveLe: { not: null } };
  if (vue === "tous") return {};
  return ACTIF;
}

/** Définition du filtre pour `BarreFiltres`. */
export const FILTRE_ARCHIVES = {
  parametre: PARAMETRE_ARCHIVES,
  libelle: "Archives",
  libelleVide: "Fiches actives",
  options: VUES_ARCHIVES,
};
