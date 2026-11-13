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
  },
  {
    valeur: "consulting",
    libelle: "VECTIO CONSULTING",
    ton: "neutre",
    nom: "VECTIO",
    baseline: "CONSULTING",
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

/**
 * Le choix mémorisé par le logo, ou `null` s'il n'y en a pas (ou s'il est
 * illisible) : à la différence de `lireEntite`, on distingue « rien choisi »
 * de « Mistral choisi », ce dont `entiteDAccent` a besoin.
 */
export function lireEntiteChoisie(valeur: string | undefined | null): Entite | null {
  return ENTITES.some((e) => e.valeur === valeur) ? (valeur as Entite) : null;
}

/** L'autre entité — c'est celle vers laquelle un clic fait basculer. */
export function entiteSuivante(courante: Entite): Entite {
  return courante === "mistral" ? "consulting" : "mistral";
}

export function infosEntite(entite: Entite) {
  return ENTITES.find((e) => e.valeur === entite) ?? ENTITES[0];
}

// -----------------------------------------------------------------------------
//  La société qui donne l'accent (lot 11a)
// -----------------------------------------------------------------------------

/** Les sociétés d'une personne, telles que le contexte les porte. */
type SocietesPourAccent = { codes: readonly string[]; toutLeGroupe: boolean };

/**
 * La société dont on prend les couleurs — et qui est aussi l'ENTITÉ ACTIVE des
 * listes (règle 11) : une couleur qui dirait Consulting au-dessus de chiffres
 * Mistral serait un mensonge. ÉCRITE UNE FOIS, ici, sans dépendance : le
 * gabarit, le contexte des services et la bascule du logo la lisent.
 *
 *   - Rattachée au GROUPE (dont tout COSMIC FOUNDER) : la société choisie en
 *     cliquant le logo, Mistral à défaut.
 *   - Rattachée à UNE société connue : celle-là, quoi que dise le cookie — un
 *     cookie recopié d'un collègue n'a pas à repeindre l'écran, ni à vider les
 *     listes d'une personne qui ne voit rien de l'autre société.
 *   - À PLUSIEURS : celle choisie si elle en fait partie, la première sinon.
 *   - Sans société connue (un code ajouté depuis l'organigramme, qui n'a pas
 *     encore de thème, ou personne de connecté) : le choix, Mistral à défaut.
 *
 * Ce n'est pas une décision de droit : le périmètre (`perimetreDe`) borne ce
 * qu'on voit, quelle que soit la couleur.
 */
export function entiteDAccent(
  societes: SocietesPourAccent | null,
  choix: Entite | null,
): Entite {
  if (!societes || societes.toutLeGroupe) return choix ?? ENTITE_PAR_DEFAUT;
  const siennes = ENTITES.map((e) => e.valeur).filter((valeur) => societes.codes.includes(valeur));
  if (siennes.length === 0) return choix ?? ENTITE_PAR_DEFAUT;
  if (choix && siennes.includes(choix)) return choix;
  return siennes[0];
}

/**
 * Vrai si la personne peut changer de société en cliquant le logo : rattachée
 * au Groupe, ou à plus d'une société qui a un thème. Pour les autres, le logo
 * n'est plus un bouton — il ne ferait rien.
 */
export function peutChangerDeSociete(societes: SocietesPourAccent | null): boolean {
  if (!societes) return false;
  if (societes.toutLeGroupe) return true;
  return ENTITES.filter((e) => societes.codes.includes(e.valeur)).length > 1;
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
