/**
 * =============================================================================
 *  L'annonce d'ouverture, telle qu'elle voyage jusqu'à l'écran
 * =============================================================================
 *  LA FORME DE LA CARTE « NOUVEAU CLIENT ». Depuis le 08/12/2026, elle salue
 *  le PREMIER R+ d'un client : l'annonce du R+ (revalidée par
 *  `estUneAnnonceRPlus`) y est mise par `ouvertureDuRPlus`. Plus rien n'est
 *  annoncé au D+.
 *
 *  Ce fichier ne dépend ni de Next.js ni de la base : l'écran l'importe.
 * =============================================================================
 */

export type AnnonceOuverture = {
  id: string;
  compteId: string;
  compteNom: string;
  /** Qui a obtenu le R+ (nom complet). */
  parQui: string | null;
  /** Le BM, nom complet. */
  porteur: string | null;
  /** Le candidat, seulement pour qui voit le besoin (règle 17). */
  consultant: string | null;
  /** Date ISO du démarrage prévu. */
  demarreLe: string | null;
  /** Lot K : « Comptes ouverts cette année : n » (société du compte). */
  comptesOuvertsAnnee: number | null;
};
