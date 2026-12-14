/**
 * =============================================================================
 *  La position de la bulle d'actions (décision de Louis du 14/12/2026)
 * =============================================================================
 *  La bulle se GLISSE où l'on veut (souris et tactile) et sa place est
 *  mémorisée par navigateur (`localStorage`) : un confort d'écran, pas une
 *  donnée du CRM. Trois règles, ici, en fonctions PURES :
 *
 *   · un CLIC n'est pas un GLISSÉ : sous `SEUIL_GLISSE` pixels, le geste
 *     ouvre le menu comme avant ; au-delà, il déplace et n'ouvre rien ;
 *   · la bulle reste TOUJOURS visible : toute position est ramenée dans
 *     l'écran (`ramenerDansLEcran`) — à la reprise, au redimensionnement ;
 *   · une valeur mémorisée illisible est ignorée : la bulle revient à sa
 *     place par défaut, jamais nulle part.
 * =============================================================================
 */

export const CLE_POSITION_BULLE = "vectio-bulle-position";

/** Au-delà de ce déplacement (en pixels), le geste est un glissé, pas un clic. */
export const SEUIL_GLISSE = 6;

/** L'écart minimum entre la bulle et le bord de l'écran. */
export const MARGE_BULLE = 8;

export type PositionBulle = { x: number; y: number };
type Taille = { largeur: number; hauteur: number };

export function estUnGlisse(dx: number, dy: number, seuil = SEUIL_GLISSE): boolean {
  return Math.hypot(dx, dy) > seuil;
}

/** Ramène le coin haut-gauche de la bulle dans l'écran, marges comprises. */
export function ramenerDansLEcran(position: PositionBulle, bulle: Taille, ecran: Taille, marge = MARGE_BULLE): PositionBulle {
  const borner = (valeur: number, taille: number, place: number) => {
    const max = place - taille - marge;
    // Écran plus petit que la bulle : on la colle à la marge de gauche / du haut.
    if (max < marge) return marge;
    return Math.min(Math.max(valeur, marge), max);
  };
  return {
    x: Math.round(borner(position.x, bulle.largeur, ecran.largeur)),
    y: Math.round(borner(position.y, bulle.hauteur, ecran.hauteur)),
  };
}

/** Relit la position mémorisée ; `null` si elle est absente ou illisible. */
export function lirePositionMemorisee(texte: string | null): PositionBulle | null {
  if (!texte) return null;
  try {
    const lu: unknown = JSON.parse(texte);
    if (typeof lu !== "object" || lu === null) return null;
    const { x, y } = lu as Record<string, unknown>;
    if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    return { x, y };
  } catch {
    return null;
  }
}
