/**
 * =============================================================================
 *  La couleur de la barre du navigateur (lot 11a)
 * =============================================================================
 *  LE SEUL ENDROIT DE `src/`, HORS DE `globals.css`, OÙ S'ÉCRIT UNE COULEUR.
 *  La balise `<meta name="theme-color">` attend une valeur LITTÉRALE : elle
 *  est lue par le navigateur avant toute feuille de style, et une variable CSS
 *  n'y a pas de sens. `tests/architecture.test.ts` nomme ce fichier comme
 *  exception, avec cette raison.
 *
 *  Ces valeurs RECOPIENT le jeton `--color-fond` de `globals.css` : une barre
 *  sombre au-dessus d'une page claire trahirait immédiatement le raccourci. Un
 *  test compare les deux, pour qu'un changement de fond ne laisse pas la barre
 *  en arrière.
 * =============================================================================
 */

import type { Entite } from "@/lib/entite";
import type { Theme } from "@/lib/referentiels";

export const FOND_CLAIR = "#f5f7fa";

export const FOND_SOMBRE: Record<Entite, string> = {
  mistral: "#050a16",
  consulting: "#03110a",
};

/**
 * Les couleurs à annoncer : une seule pour un thème choisi, deux (selon le
 * réglage du système) pour « comme mon ordinateur ».
 */
export function couleursBarreNavigateur(
  theme: Theme,
  entite: Entite,
): { media?: string; color: string }[] {
  if (theme === "clair") return [{ color: FOND_CLAIR }];
  if (theme === "sombre") return [{ color: FOND_SOMBRE[entite] }];
  return [
    { media: "(prefers-color-scheme: light)", color: FOND_CLAIR },
    { media: "(prefers-color-scheme: dark)", color: FOND_SOMBRE[entite] },
  ];
}
