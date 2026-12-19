/**
 * =============================================================================
 *  Socle de la couche de services
 * =============================================================================
 *  POURQUOI UNE COUCHE DE SERVICES
 *  -------------------------------
 *  Toute la logique métier — validation, garde-fous, effets de bord — vit dans
 *  `src/lib/services/`. Les actions serveur de l'interface ne font plus que
 *  transporter les données jusqu'ici. Au lot 6, l'API et le serveur MCP
 *  appelleront exactement les mêmes fonctions : mêmes validations, mêmes
 *  règles RGPD, même journal. Une règle codée deux fois finit toujours par
 *  diverger ; codée une fois ici, elle s'applique à tous les canaux.
 *
 *  DEUX RÈGLES POUR TOUT FICHIER DE CE DOSSIER (vérifiées par ESLint)
 *  -------------------------------------------------------------------
 *    1. Aucun import de `next/*`. Un service qui lirait un cookie ou
 *       rafraîchirait un cache ne pourrait être appelé ni par un test, ni par
 *       un serveur MCP, qui ne tournent pas dans une requête Next.js.
 *    2. Le contexte (qui agit, pour quelle entité, par quel canal) est TOUJOURS
 *       reçu en paramètre, jamais deviné. C'est l'appelant qui sait d'où vient
 *       la demande.
 *
 *  ERREURS
 *  -------
 *  Une saisie invalide ou une règle métier non respectée est un cas NORMAL :
 *  le service renvoie `{ succes: false }` avec un message lisible. Une
 *  exception, elle, signale une vraie panne (base injoignable, bug) et
 *  remonte telle quelle à l'appelant, qui décide comment l'afficher.
 *
 *  Un échec porte en plus un `code`, qui dit de quelle NATURE est le refus.
 *  L'interface ne s'en sert pas — elle affiche le message, et c'est tout.
 *  L'API du lot 6, elle, doit répondre 403 à un refus de droit et 404 à une
 *  fiche disparue : sans ce code, elle devrait deviner d'après le texte du
 *  message, et se casserait au premier mot reformulé.
 * =============================================================================
 */

import type { z } from "zod";
import type { Entite } from "@/lib/entite";
import type { OrigineEcriture } from "@/lib/referentiels";
import { TOUTES_LES_PERMISSIONS, type Permission, type Portee } from "@/lib/permissions";
import type { ManqueAffiche } from "@/lib/manques";
import { erreursParChamp } from "@/lib/validations";
import { libelleDuChamp } from "@/lib/libelles-champs";

/** Qui agit, avec quels droits, pour quelle entité, et par quel canal. */
/**
 * L'habilitation telle que les services la voient : ce qu'elle permet, et
 * jusqu'où. Le nom n'est là que pour les messages de refus et le bandeau de
 * « voir comme » — aucune décision ne s'appuie dessus.
 */
export type HabilitationEffective = {
  id: string | null;
  nom: string;
  permissions: ReadonlySet<Permission>;
  portee: Portee;
};

/** Personne n'est connecté : aucune permission, et le périmètre le plus étroit. */
export const AUCUNE_HABILITATION: HabilitationEffective = {
  id: null,
  nom: "Aucune habilitation",
  permissions: new Set<Permission>(),
  portee: "SOI",
};

export type SocietesDuContexte = { codes: readonly string[]; toutLeGroupe: boolean };

/** Aucune société : rien de cloisonné n'est visible. */
export const AUCUNE_SOCIETE: SocietesDuContexte = { codes: [], toutLeGroupe: false };

export type Contexte = {
  /**
   * Collaborateur à l'origine de l'écriture. `null` uniquement sur une base
   * vide, sans aucun utilisateur : on préfère enregistrer la donnée sans
   * auteur plutôt que de bloquer la saisie.
   */
  utilisateurId: string | null;
  /**
   * Ce que ce collaborateur a le droit de faire (voir `droits.ts`).
   *
   * POURQUOI L'HABILITATION VOYAGE DANS LE CONTEXTE : un service n'a pas le
   * droit de lire la session (règle 7 : aucun import de `next/*`), et c'est
   * heureux — l'API et le serveur MCP n'ont pas de session du tout. Elle est
   * donc établie UNE fois, par l'appelant qui sait qui parle, et transmise.
   *
   * DEPUIS LE LOT 8, CE N'EST PLUS UN RÔLE. Un rôle était un mot dont le code
   * seul connaissait le sens ; une habilitation est un jeu de permissions que
   * le propriétaire du CRM compose lui-même. Le contexte porte donc la LISTE,
   * jamais le nom : un service qui déciderait d'après le nom de
   * l'habilitation rendrait le paramétrage inopérant le jour où on en crée
   * une huitième.
   */
  habilitation: HabilitationEffective;
  /** Entité active, qui sert de valeur par défaut pour l'entité porteuse. */
  entite: Entite;
  /**
   * LES SOCIÉTÉS DE LA PERSONNE (lot 9d, règle 32) : avec la pyramide et
   * l'habilitation, ce qui décide de ce qu'elle voit. Établies au même
   * endroit que l'habilitation, et pour la même raison — un service ne lit
   * pas la session.
   *
   * `toutLeGroupe` : rattachée au Groupe VECTIO, elle voit toutes les
   * sociétés ; `codes` est alors sans objet. Il ne PORTE aucune affaire : un
   * besoin se crée dans une société, jamais « au Groupe ».
   */
  societes: SocietesDuContexte;
  origine: OrigineEcriture;
  /**
   * MODE « VOIR COMME » (lot 8). `null` dans tous les cas sauf un.
   *
   * Quand il est renseigné, tout le reste du contexte est celui de la personne
   * REGARDÉE — son identifiant, son habilitation, donc son périmètre —, et ce
   * champ dit qui regarde réellement. C'est ce qui donne au mode son seul
   * intérêt : voir exactement ce que l'autre voit, et non une approximation.
   *
   * SA PRÉSENCE INTERDIT TOUTE ÉCRITURE (`exigerEcriture`, dans `droits.ts`).
   * Sans cela, le mode écrirait sous le nom de quelqu'un d'autre, ce qui
   * rendrait tout l'historique du CRM douteux : plus aucune ligne de journal
   * ne prouverait que la personne nommée a fait ce qu'on lui attribue.
   *
   * FACULTATIF, et dans ce sens-là seulement : son absence veut dire « personne
   * ne regarde par les yeux d'un autre », ce qui est la vérité de toutes les
   * autres portes — l'API, le serveur MCP, les scripts, les tests. Seul le
   * navigateur peut entrer dans ce mode, et un seul fichier l'y met
   * (`src/lib/utilisateur-courant.ts`, règle 10). L'oublier ailleurs autorise
   * donc l'écriture, ce qui est exact ; l'exiger partout n'ajouterait qu'un
   * `observateur: null` de bruit dans chaque fabrique de contexte.
   */
  observateur?: Observateur | null;
};

/** Qui regarde, en mode « voir comme », et depuis quand. */
export type Observateur = {
  utilisateurId: string;
  prenom: string;
  nom: string;
  depuisLe: Date;
};

/**
 * Nature d'un refus. L'absence de code vaut « règle métier » : c'est le cas le
 * plus courant (il manque une condition pour avancer), et c'est pourquoi aucun
 * service existant n'a eu à changer pour en poser un.
 */
export type CodeEchec =
  /** Les données reçues ne passent pas le schéma Zod. */
  | "VALIDATION"
  /** Le rôle de la personne ne permet pas cette action. */
  | "DROIT"
  /** La fiche existe, mais hors du périmètre de la personne (règle 17). */
  | "PERIMETRE"
  /** La fiche demandée n'existe pas, ou plus. */
  | "INTROUVABLE"
  /** L'état de la fiche interdit l'opération (archivée, anonymisée, déjà faite). */
  | "ETAT"
  /** Trop d'appels en peu de temps (voir `src/lib/limitation.ts`). */
  | "CADENCE";

export type EchecService = {
  succes: false;
  message: string;
  /** Nature du refus, pour les appelants qui doivent la traduire (API, MCP). */
  code?: CodeEchec;
  /** Messages d'erreur par champ, pour un affichage sous chaque saisie. */
  erreurs?: Record<string, string[]>;
  /**
   * Lot 9d : le compte existe déjà, dans une AUTRE société (règle 32). Son
   * identifiant permet à l'écran d'offrir « Demander l'accès » — et rien de
   * plus : la phrase dit chez qui, suivi par qui, et à quel Founder référent
   * s'adresser.
   */
  /**
   * Un compte qu'on ne peut pas ouvrir : d'une autre société, ou — depuis le
   * 18/12/2026 — suivi par un collègue hors de son équipe (`collegue`).
   */
  compteDejaOuvert?: { id: string; phrase: string; collegue?: boolean };
  /**
   * Lot « Intelligence de compte » : des comptes au nom VOISIN existent
   * (« Méridien » face à « Méridien Tech »). Ce n'est pas un refus : l'écran
   * propose « Rattacher comme filiale de X » ou « C'est une entité
   * distincte », et la création repart avec le choix.
   */
  ressemblances?: { id: string; nom: string }[];
  /**
   * Lot « Débloquer en un clic » : ce qui manque, code par code, avec la
   * façon de le lever pour QUI DEMANDE (`resoudreManques`). Le message reste
   * la phrase complète : un appelant qui ignore ce champ ne perd rien.
   */
  manques?: ManqueAffiche[];
  /**
   * 19/12/2026 : un rendez-vous du même contact existe déjà à un jour près
   * (`consignerLeRdv`). Ce n'est pas un refus définitif : l'écran le nomme et
   * propose « consigner quand même », qui repart avec `confirmerDoublon`.
   */
  rdvExistant?: { id: string; le: Date; sujet: string };
};

/** Joint les manques résolus à un refus déjà écrit. */
export function avecManques(refus: EchecService, manques: ManqueAffiche[]): EchecService {
  return manques.length > 0 ? { ...refus, manques } : refus;
}

export type ResultatService<T> = { succes: true; donnees: T } | EchecService;

export function reussite<T>(donnees: T): ResultatService<T> {
  return { succes: true, donnees };
}

/** Refus pour règle métier : il manque une condition pour avancer. */
export function echec(
  message: string,
  erreurs?: Record<string, string[]>,
): EchecService {
  return { succes: false, message, erreurs };
}

/** Traduit un refus de Zod en échec lisible, champ par champ. */
export function echecValidation(erreur: z.ZodError): EchecService {
  const erreurs = erreursParChamp(erreur);
  return {
    succes: false,
    code: "VALIDATION",
    message: messageDeValidation(erreurs),
    erreurs,
  };
}

/**
 * LE MESSAGE NOMME LES CHAMPS (correctif du 08/12/2026, « plus jamais de
 * message sans détail ») : « Certains champs sont invalides : Formation 2 ›
 * Année (40 caractères au plus.). » Un écran qui n'affiche que le message —
 * l'éditeur du dossier de compétences le faisait — et l'API disent ainsi
 * quoi corriger ; le bandeau d'un formulaire détaille en plus chaque champ.
 */
export function messageDeValidation(erreurs: Record<string, string[]>): string {
  const champs = Object.entries(erreurs).filter(([champ]) => champ !== "_global");
  const globaux = erreurs._global ?? [];
  if (champs.length === 0) return globaux.length > 0 ? globaux.join(" ") : "Certains champs sont invalides.";
  const MONTRES = 4;
  const liste = champs.slice(0, MONTRES).map(([champ, messages]) => `${libelleDuChamp(champ)} (${messages[0].replace(/\.$/, "")})`);
  const reste = champs.length > MONTRES ? ` et ${champs.length - MONTRES} autre(s)` : "";
  return `Certains champs sont invalides : ${liste.join(" ; ")}${reste}.`;
}

/** La fiche demandée n'existe pas, ou plus. */
export function echecIntrouvable(
  message: string,
  erreurs?: Record<string, string[]>,
): EchecService {
  return { succes: false, code: "INTROUVABLE", message, erreurs };
}

/** Le rôle ne permet pas l'action, ou la fiche est hors du périmètre. */
export function echecDroit(
  message: string,
  code: "DROIT" | "PERIMETRE" = "DROIT",
): EchecService {
  return { succes: false, code, message };
}

/** L'état de la fiche interdit l'opération. */
export function echecEtat(
  message: string,
  erreurs?: Record<string, string[]>,
): EchecService {
  return { succes: false, code: "ETAT", message, erreurs };
}

/** Trop d'appels en peu de temps. */
export function echecCadence(message: string): EchecService {
  return { succes: false, code: "CADENCE", message };
}

/**
 * LE CONTEXTE DU SYSTÈME (règle 20, troisième mécanisme) : une écriture qui
 * n'est l'action de PERSONNE — figer un challenge à son échéance, envoyer un
 * point hebdo échu (lot S5 bis). Elle se journalise sous l'origine `SYSTEME`,
 * jamais au nom de qui a déclenché la lecture. Ne JAMAIS le donner à une
 * écriture qu'une personne demande : il porte toutes les permissions.
 */
export function contexteSysteme(): Contexte {
  return {
    utilisateurId: null,
    habilitation: { id: null, nom: "Système", permissions: new Set(TOUTES_LES_PERMISSIONS), portee: "GROUPE" },
    entite: "mistral",
    societes: { codes: [], toutLeGroupe: true },
    origine: "SYSTEME",
  };
}
