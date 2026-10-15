/**
 * =============================================================================
 *  Droits — qui peut faire quoi
 * =============================================================================
 *  POURQUOI DANS LA COUCHE DE SERVICES ET NON DANS L'INTERFACE : cacher un
 *  bouton n'interdit rien. Les actions de formulaire sont de simples requêtes
 *  POST, et au lot 6 l'API et l'assistant IA appelleront ces mêmes services
 *  sans passer par un seul écran. Un droit vérifié ici vaut pour tous les
 *  canaux ; un droit vérifié dans une page ne protège que cette page.
 *
 *  LE MODÈLE RETENU : tout le monde LIT tout, chacun ÉCRIT sur ses fiches.
 *    - La lecture n'est pas cloisonnée, et c'est voulu : le dédoublonnage et
 *      l'alerte « ce contact a déjà été appelé le 12/09 par Camille »
 *      (principe 6 de la vision) supposent de voir le portefeuille des
 *      autres. Un CRM qui cache les contacts des collègues fabrique des
 *      doublons et des appels en double chez le client.
 *    - L'écriture est limitée à ses propres fiches, sauf pour MANAGER et
 *      ADMIN. Le journal des modifications reste le garde-fou a posteriori.
 *
 *  Ce fichier ne contient aucune requête : il décide à partir du contexte et
 *  de la fiche déjà lue. Il est donc testable sans base de données.
 * =============================================================================
 */

import { libelle, ROLES, type Role } from "@/lib/referentiels";
import { echec, type Contexte, type EchecService } from "@/lib/services/contexte";

/** Objets sur lesquels un droit se vérifie. */
export type ObjetProtege =
  | "COMPTE"
  | "CONTACT"
  | "BESOIN"
  | "ACTIVITE"
  | "TACHE"
  | "LISTE"
  | "IMPORT"
  | "UTILISATEUR";

/**
 * - `creer`   : ajouter une fiche (aucune notion de propriétaire encore) ;
 * - `modifier`: changer une fiche existante, archivage et restauration compris ;
 * - `gerer`   : administrer (rôles des utilisateurs, annulation d'un import).
 */
export type ActionProtegee = "creer" | "modifier" | "gerer";

/**
 * Les champs par lesquels une fiche « appartient » à quelqu'un. Toutes nos
 * fiches en portent au moins un : propriétaire pour un compte, un contact ou
 * un besoin, auteur pour un échange, assigné pour une tâche, créateur pour une
 * liste.
 */
export type FicheProtegee = {
  proprietaireId?: string | null;
  auteurId?: string | null;
  assigneAId?: string | null;
  creeParId?: string | null;
};

type Pouvoirs = {
  /** Peut écrire sur les fiches de tout le monde. */
  ecritureTotale: boolean;
  /** Objets sur lesquels ce rôle peut écrire. */
  objets: readonly ObjetProtege[];
  /** Peut importer un fichier de prospection. */
  importer: boolean;
  /** Peut administrer les utilisateurs et leurs rôles. */
  administrer: boolean;
};

const TOUS_LES_OBJETS: readonly ObjetProtege[] = [
  "COMPTE",
  "CONTACT",
  "BESOIN",
  "ACTIVITE",
  "TACHE",
  "LISTE",
];

/** Objets du recrutement, seuls ouverts en écriture à un RECRUTEUR. */
const OBJETS_RECRUTEMENT: readonly ObjetProtege[] = ["BESOIN", "ACTIVITE", "TACHE", "LISTE"];

/**
 * La matrice des droits, en un seul endroit. L'ajouter ici est le seul moyen
 * d'ouvrir un droit : un service ne décide jamais par lui-même.
 */
const POUVOIRS: Record<Role, Pouvoirs> = {
  ADMIN: {
    ecritureTotale: true,
    objets: TOUS_LES_OBJETS,
    importer: true,
    administrer: true,
  },
  MANAGER: {
    ecritureTotale: true,
    objets: TOUS_LES_OBJETS,
    importer: true,
    // Changer le rôle d'un collègue reste réservé à l'ADMIN : c'est le seul
    // droit qui permet de s'octroyer tous les autres.
    administrer: false,
  },
  COMMERCIAL: {
    ecritureTotale: false,
    objets: TOUS_LES_OBJETS,
    importer: true,
    administrer: false,
  },
  RECRUTEUR: {
    ecritureTotale: false,
    objets: OBJETS_RECRUTEMENT,
    importer: false,
    administrer: false,
  },
  SUPPORT: {
    // Lecture seule : la fonction support consulte, elle ne démarche pas.
    ecritureTotale: false,
    objets: [],
    importer: false,
    administrer: false,
  },
};

/** Vrai si la fiche appartient à la personne qui agit. */
export function estSienne(contexte: Contexte, fiche: FicheProtegee | undefined): boolean {
  if (!fiche || !contexte.utilisateurId) return false;

  return [fiche.proprietaireId, fiche.auteurId, fiche.assigneAId, fiche.creeParId].includes(
    contexte.utilisateurId,
  );
}

/**
 * Décide si l'action est permise. `fiche` n'est utile que pour `modifier` :
 * c'est elle qui dit à qui la donnée appartient.
 */
export function peut(
  contexte: Contexte,
  action: ActionProtegee,
  objet: ObjetProtege,
  fiche?: FicheProtegee,
): boolean {
  const pouvoirs = POUVOIRS[contexte.role];
  if (!pouvoirs) return false;

  if (objet === "UTILISATEUR") return pouvoirs.administrer;
  if (objet === "IMPORT") return pouvoirs.importer;
  if (action === "gerer") return pouvoirs.administrer;

  if (!pouvoirs.objets.includes(objet)) return false;
  if (action === "creer") return true;

  return pouvoirs.ecritureTotale || estSienne(contexte, fiche);
}

const NOMS_OBJETS: Record<ObjetProtege, string> = {
  COMPTE: "une entreprise",
  CONTACT: "un contact",
  BESOIN: "un besoin",
  ACTIVITE: "un échange",
  TACHE: "une tâche",
  LISTE: "une liste",
  IMPORT: "un import de fichier",
  UTILISATEUR: "les utilisateurs",
};

const VERBES: Record<ActionProtegee, string> = {
  creer: "créer",
  modifier: "modifier",
  gerer: "administrer",
};

/**
 * Renvoie un refus lisible, ou `null` si l'action est permise. À appeler dans
 * chaque service APRÈS la relecture de la fiche (le journal l'exige de toute
 * façon) et AVANT l'écriture.
 *
 * Le message distingue les deux refus possibles, parce qu'ils n'appellent pas
 * la même réaction : « votre rôle ne le permet pas » se règle avec un
 * administrateur, « cette fiche est à quelqu'un d'autre » se règle entre
 * collègues.
 */
export function exigerDroit(
  contexte: Contexte,
  action: ActionProtegee,
  objet: ObjetProtege,
  fiche?: FicheProtegee,
): EchecService | null {
  if (peut(contexte, action, objet, fiche)) return null;

  const nomDuRole = libelle(ROLES, contexte.role);

  // Le rôle autorise l'objet, mais la fiche est à quelqu'un d'autre.
  if (action === "modifier" && peut(contexte, "creer", objet)) {
    return echec(
      `Cette fiche appartient à un autre collaborateur. Son propriétaire, un manager ou un administrateur peut la modifier.`,
    );
  }

  return echec(`Votre rôle (${nomDuRole}) ne permet pas de ${VERBES[action]} ${NOMS_OBJETS[objet]}.`);
}
