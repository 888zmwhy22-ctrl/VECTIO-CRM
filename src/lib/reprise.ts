/**
 * =============================================================================
 *  Aller compléter ailleurs, puis revenir (lot « Débloquer en un clic »)
 * =============================================================================
 *  Quand un manque ne se lève pas sur place, un bouton ouvre l'écran exact —
 *  la bonne fiche, la bonne zone, le bon champ mis en évidence — avec une
 *  ADRESSE DE RETOUR. Dès que le manque est levé, l'écran cible ramène
 *  l'utilisateur là où il était bloqué, et la fenêtre d'origine se rouvre
 *  avec ce qu'il avait saisi (le brouillon, `brouillon.ts`).
 *
 *  Quatre paramètres d'adresse, et pas un de plus :
 *    - `retour`    : où revenir — UN CHEMIN INTERNE, jamais une adresse
 *                    complète (sans quoi n'importe quel lien piégé ferait
 *                    rebondir un utilisateur connecté vers un autre site) ;
 *    - `manque`    : le code du manque à lever, et `fiche` : sur quelle fiche ;
 *    - `surligner` : le champ à mettre en évidence ;
 *    - `reprendre` : posé sur l'adresse de retour, la clé de l'action à
 *                    rouvrir.
 *
 *  Fichier PUR : le service, le bandeau et la fenêtre d'origine le lisent.
 * =============================================================================
 */

import type { DefinitionManque, Manque } from "@/lib/manques";

export const PARAM_RETOUR = "retour";
export const PARAM_MANQUE = "manque";
export const PARAM_FICHE = "fiche";
export const PARAM_SURLIGNER = "surligner";
export const PARAM_REPRENDRE = "reprendre";

/** Longueur au-delà de laquelle une adresse de retour est refusée. */
const LONGUEUR_MAX = 1000;

/**
 * L'adresse de retour, si elle est sûre : un chemin qui commence par UNE
 * barre oblique. « //exemple.fr » (même protocole, autre site), une barre
 * inverse que certains navigateurs lisent comme une barre, un schéma
 * (« javascript: ») ou un caractère de contrôle : refusés.
 */
export function adresseDeRetourSure(valeur: unknown): string | null {
  if (typeof valeur !== "string") return null;
  if (valeur.length === 0 || valeur.length > LONGUEUR_MAX) return null;
  if (!valeur.startsWith("/")) return null;
  if (valeur.startsWith("//") || valeur.startsWith("/\\")) return null;
  if (valeur.includes("\\")) return null;
  // Aucun caractère de contrôle (tabulation et retour à la ligne compris).
  for (const caractere of valeur) {
    const code = caractere.charCodeAt(0);
    if (code < 0x20 || code === 0x7f) return null;
  }
  return valeur;
}

/** L'écran cible d'un « aller à », sans l'adresse de retour. */
export function construireAllerA(
  definition: Extract<DefinitionManque, { resolution: "ALLER_A" }>,
  manque: Pick<Manque, "code" | "ficheId">,
): string {
  const chemin = definition.route.replace("[id]", encodeURIComponent(manque.ficheId ?? ""));
  const parametres = new URLSearchParams();
  parametres.set(PARAM_MANQUE, manque.code);
  if (manque.ficheId) parametres.set(PARAM_FICHE, manque.ficheId);
  if (definition.champ) parametres.set(PARAM_SURLIGNER, definition.champ);
  return `${chemin}?${parametres.toString()}#${definition.ancre}`;
}

/**
 * Ajoute l'adresse de retour à un « aller à ». Le retour porte la clé de
 * l'action à rouvrir (`reprendre`) : c'est elle que la fenêtre d'origine
 * reconnaît en revenant.
 */
export function adresseAvecRetour(allerA: string, origine: string, cleAction: string): string {
  const [avantAncre, ancre] = allerA.split("#");
  const retour = adresseDeReprise(origine, cleAction);
  const separateur = avantAncre.includes("?") ? "&" : "?";
  return `${avantAncre}${separateur}${PARAM_RETOUR}=${encodeURIComponent(retour)}${ancre ? `#${ancre}` : ""}`;
}

/** L'adresse d'origine, avec la clé de l'action à rouvrir. */
export function adresseDeReprise(origine: string, cleAction: string): string {
  const [chemin, requete = ""] = origine.split("?");
  const parametres = new URLSearchParams(requete);
  parametres.set(PARAM_REPRENDRE, cleAction);
  return `${chemin}?${parametres.toString()}`;
}

/** Ce que l'écran cible lit de son adresse pour ramener l'utilisateur. */
export type RepriseDemandee = {
  retour: string;
  code: string;
  ficheId: string;
  surligner: string | null;
};

export function lireRepriseDemandee(parametres: Record<string, string | string[] | undefined>): RepriseDemandee | null {
  const premier = (cle: string) => {
    const valeur = parametres[cle];
    return Array.isArray(valeur) ? valeur[0] : valeur;
  };
  const retour = adresseDeRetourSure(premier(PARAM_RETOUR));
  const code = premier(PARAM_MANQUE);
  const ficheId = premier(PARAM_FICHE);
  if (!retour || !code || !ficheId) return null;
  return { retour, code, ficheId, surligner: premier(PARAM_SURLIGNER) ?? null };
}
