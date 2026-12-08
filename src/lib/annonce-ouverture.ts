/**
 * =============================================================================
 *  L'annonce d'ouverture, telle qu'elle voyage jusqu'à l'écran
 * =============================================================================
 *  DEUX CHEMINS, UN SEUL FORMAT (corrections terrain V1). Les autres écrans
 *  la reçoivent par le flux en direct (`/api/annonces`) ; l'AUTEUR du D+ la
 *  reçoit dans la réponse de son propre geste, sans dépendre du flux. Les
 *  deux passent par `versAnnonce`, et l'écran revalide avec `estUneAnnonce` :
 *  ce qui arrive du réseau n'est cru sur parole nulle part.
 *
 *  Ce fichier ne dépend ni de Next.js ni de la base : l'écran l'importe.
 * =============================================================================
 */

export type AnnonceOuverture = {
  id: string;
  compteId: string;
  compteNom: string;
  /** Prénom de qui a fait le D+. */
  parQui: string | null;
  /** Le BM qui porte la mission, nom complet. */
  porteur: string | null;
  /** Le consultant, seulement pour qui voit la mission (règle 17). */
  consultant: string | null;
  /** Date ISO du démarrage réel. */
  demarreLe: string | null;
  /** Lot K : « Comptes ouverts cette année : n » (société du compte). */
  comptesOuvertsAnnee: number | null;
};

export function versAnnonce(ouverture: {
  id: string;
  compteId: string;
  compteNom: string;
  parQui: string | null;
  porteur: string | null;
  consultant: string | null;
  demarreLe: Date | null;
  comptesOuvertsAnnee?: number | null;
}): AnnonceOuverture {
  return {
    id: ouverture.id,
    compteId: ouverture.compteId,
    compteNom: ouverture.compteNom,
    parQui: ouverture.parQui,
    porteur: ouverture.porteur,
    consultant: ouverture.consultant,
    demarreLe: ouverture.demarreLe ? ouverture.demarreLe.toISOString() : null,
    comptesOuvertsAnnee: ouverture.comptesOuvertsAnnee ?? null,
  };
}

const texteOuVide = (valeur: unknown) => valeur === null || typeof valeur === "string";

export function estUneAnnonce(valeur: unknown): valeur is AnnonceOuverture {
  if (typeof valeur !== "object" || valeur === null) return false;
  const candidate = valeur as Record<string, unknown>;
  return (
    typeof candidate.id === "string" &&
    typeof candidate.compteId === "string" &&
    typeof candidate.compteNom === "string" &&
    texteOuVide(candidate.parQui) &&
    texteOuVide(candidate.porteur) &&
    texteOuVide(candidate.consultant) &&
    texteOuVide(candidate.demarreLe) &&
    (candidate.comptesOuvertsAnnee === undefined ||
      candidate.comptesOuvertsAnnee === null ||
      typeof candidate.comptesOuvertsAnnee === "number")
  );
}

/** L'événement de fenêtre par lequel le panneau du D+ remet l'annonce à l'écran. */
export const EVENEMENT_ANNONCE_LOCALE = "vectio:annonce-ouverture";
