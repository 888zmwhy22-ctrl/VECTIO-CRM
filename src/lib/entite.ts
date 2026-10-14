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
 *
 *  ENTITÉ PORTEUSE : chaque besoin (et demain chaque mission, chaque facture)
 *  appartient à une entité. Comptes et contacts, eux, sont partagés par le
 *  groupe. Les listes de besoins, l'écran « À faire » et le tableau de bord
 *  montrent par défaut l'entité active ; la portée « groupe » montre les deux.
 *
 *  Ce fichier ne dépend de rien : il sert au navigateur comme au serveur.
 * =============================================================================
 */

/**
 * Les entités, au format des référentiels (`valeur`, `libelle`, `ton`) : elles
 * se valident avec Zod, s'affichent en badge et alimentent les filtres comme
 * n'importe quelle liste de `src/lib/referentiels.ts`. Elles vivent ici, et non
 * là-bas, parce que la bascule de marque en a aussi besoin — une seule source.
 *
 * TON NEUTRE POUR LES DEUX, ET C'EST VOULU. Les tons de badge suivent la
 * palette du thème actif : un ton « info » rendrait le badge MISTRAL vert dans
 * le thème CONSULTING, ce qui induirait en erreur. Et une couleur fixe par
 * entité enfreindrait la règle de la charte (aucun bleu dans CONSULTING,
 * aucun vert dans MISTRAL, voir `globals.css`). Le libellé porte donc seul
 * l'information.
 */
export const ENTITES = [
  {
    valeur: "mistral",
    libelle: "VECTIO MISTRAL",
    ton: "neutre",
    nom: "VECTIO",
    baseline: "MISTRAL",
    /* Couleur du logo, nécessaire hors du système de jetons : le bouton de
       bascule doit afficher la teinte de l'entité VERS laquelle on va. */
    couleur: "#1E5EFF",
  },
  {
    valeur: "consulting",
    libelle: "VECTIO CONSULTING",
    ton: "neutre",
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

// -----------------------------------------------------------------------------
//  Portée d'affichage : une entité, ou le groupe entier
// -----------------------------------------------------------------------------

export const PORTEE_GROUPE = "groupe";

export type Portee = Entite | typeof PORTEE_GROUPE;

/** Paramètre d'URL de la portée, commun aux listes et au tableau de bord. */
export const PARAMETRE_PORTEE = "portee";

/** Les portées proposées, au format des référentiels (pour `BarreFiltres`). */
export const PORTEES = [
  ...ENTITES.map(({ valeur, libelle, ton }) => ({ valeur, libelle, ton })),
  {
    valeur: PORTEE_GROUPE,
    libelle: "Groupe (les deux entités)",
    ton: "neutre",
    aide: "Besoins de VECTIO MISTRAL et de VECTIO CONSULTING réunis.",
  },
] as const;

/**
 * Portée demandée dans l'URL ; sans paramètre (ou avec une valeur inconnue),
 * c'est l'entité active. Dans l'URL plutôt que dans un cookie : une vue
 * « groupe » se partage par simple copier-coller du lien, comme les filtres.
 */
export function lirePortee(valeur: string | undefined | null, entiteActive: Entite): Portee {
  if (valeur === PORTEE_GROUPE) return PORTEE_GROUPE;
  return ENTITES.some((e) => e.valeur === valeur) ? (valeur as Entite) : entiteActive;
}

export function libellePortee(portee: Portee): string {
  return PORTEES.find((p) => p.valeur === portee)?.libelle ?? portee;
}

/** Clause Prisma : les besoins de la portée. */
export function filtreBesoinsParPortee(portee: Portee): { entite?: Entite } {
  return portee === PORTEE_GROUPE ? {} : { entite: portee };
}

/**
 * Clause Prisma : les tâches de la portée.
 *
 * Une tâche n'a pas d'entité propre. Rattachée à un besoin, elle suit
 * l'entité de ce besoin. Rattachée seulement à un compte ou à un contact —
 * partagés par le groupe —, elle est de niveau groupe et reste visible quelle
 * que soit l'entité active : masquer « Rappeler le DSI de Méridien » à un BM
 * parce qu'il a basculé de marque ferait oublier une relance.
 */
export function filtreTachesParPortee(
  portee: Portee,
): { OR?: [{ besoinId: null }, { besoin: { is: { entite: Entite } } }] } {
  if (portee === PORTEE_GROUPE) return {};
  return { OR: [{ besoinId: null }, { besoin: { is: { entite: portee } } }] };
}
