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

/**
 * Clause d'une fiche que personne n'a SUPPRIMÉE DÉFINITIVEMENT (lot J). Une
 * fiche supprimée reste en base — l'historique et les chiffres passés la
 * lisent encore, par `ACTIF` ou sans filtre —, mais aucune liste, aucune
 * archive, aucune fiche ne la montre plus.
 */
export const NON_SUPPRIME = { supprimeLe: null } as const;

/**
 * Clause Prisma correspondant à une vue, pour un objet qui peut être supprimé
 * définitivement (compte, contact, besoin, candidat, mission, activité,
 * tâche…). Les trois vues écartent les supprimés : « archives » ne montre
 * que ce qui peut encore être restauré.
 */
export function filtreArchives(
  vue: VueArchives,
):
  | { archiveLe: null; supprimeLe: null }
  | { archiveLe: { not: null }; supprimeLe: null }
  | { supprimeLe: null } {
  if (vue === "archives") return { archiveLe: { not: null }, supprimeLe: null };
  if (vue === "tous") return { ...NON_SUPPRIME };
  return { ...ACTIF, ...NON_SUPPRIME };
}

/** La même chose pour un objet qui ne se supprime pas (une habilitation). */
export function filtreArchivesSansSuppression(
  vue: VueArchives,
): { archiveLe: null } | { archiveLe: { not: null } } | Record<string, never> {
  if (vue === "archives") return { archiveLe: { not: null } };
  if (vue === "tous") return {};
  return ACTIF;
}
