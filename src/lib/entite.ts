/**
 * =============================================================================
 *  Les deux entités VECTIO
 * =============================================================================
 *  Le groupe porte deux marques, qui partagent le même CRM mais pas la même
 *  identité visuelle :
 *
 *    · VECTIO MISTRAL     → bleu
 *    · VECTIO CONSULTING  → vert
 *
 *  L'entité active est mémorisée dans un COOKIE, et non dans le stockage local
 *  du navigateur. La raison est précise : le serveur doit connaître l'entité au
 *  moment où il fabrique la page, pour poser `data-entite` directement sur la
 *  balise <html>. Avec `localStorage`, la page arriverait bleue puis
 *  basculerait au vert une fois le JavaScript exécuté — un clignotement visible
 *  à chaque navigation.
 * =============================================================================
 */

export const ENTITES = [
  {
    valeur: "mistral",
    nom: "VECTIO",
    baseline: "MISTRAL",
    /* Couleur du logo, nécessaire hors du système de jetons : le bouton de
       bascule doit afficher la teinte de l'entité VERS laquelle on va. */
    couleur: "#1E5EFF",
  },
  {
    valeur: "consulting",
    nom: "VECTIO",
    baseline: "CONSULTING",
    couleur: "#14B85A",
  },
] as const;

export type Entite = (typeof ENTITES)[number]["valeur"];

export const ENTITE_PAR_DEFAUT: Entite = "mistral";

export const COOKIE_ENTITE = "vectio-entite";

/** Durée de vie du cookie : un an, renouvelé à chaque bascule. */
export const DUREE_COOKIE_SECONDES = 60 * 60 * 24 * 365;

/** Valide une valeur venue du cookie, qui est une donnée non fiable. */
export function lireEntite(valeur: string | undefined | null): Entite {
  return ENTITES.some((e) => e.valeur === valeur)
    ? (valeur as Entite)
    : ENTITE_PAR_DEFAUT;
}

/** L'autre entité — c'est celle vers laquelle un clic fait basculer. */
export function entiteSuivante(courante: Entite): Entite {
  return courante === "mistral" ? "consulting" : "mistral";
}

export function infosEntite(entite: Entite) {
  return ENTITES.find((e) => e.valeur === entite) ?? ENTITES[0];
}
