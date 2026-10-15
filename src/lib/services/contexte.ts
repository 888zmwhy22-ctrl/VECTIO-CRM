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
 * =============================================================================
 */

import type { z } from "zod";
import type { Entite } from "@/lib/entite";
import type { OrigineEcriture, Role } from "@/lib/referentiels";
import { erreursParChamp } from "@/lib/validations";

/** Qui agit, avec quels droits, pour quelle entité, et par quel canal. */
export type Contexte = {
  /**
   * Collaborateur à l'origine de l'écriture. `null` uniquement sur une base
   * vide, sans aucun utilisateur : on préfère enregistrer la donnée sans
   * auteur plutôt que de bloquer la saisie.
   */
  utilisateurId: string | null;
  /**
   * Rôle de ce collaborateur, d'où découlent ses droits (voir `droits.ts`).
   *
   * POURQUOI LE RÔLE VOYAGE DANS LE CONTEXTE : un service n'a pas le droit de
   * lire la session (règle 7 : aucun import de `next/*`), et c'est heureux —
   * l'API et le serveur MCP du lot 6 n'auront pas de session du tout. Le rôle
   * est donc établi UNE fois, par l'appelant qui sait qui parle, et transmis.
   */
  role: Role;
  /** Entité active, qui sert de valeur par défaut pour l'entité porteuse. */
  entite: Entite;
  origine: OrigineEcriture;
};

export type EchecService = {
  succes: false;
  message: string;
  /** Messages d'erreur par champ, pour un affichage sous chaque saisie. */
  erreurs?: Record<string, string[]>;
};

export type ResultatService<T> = { succes: true; donnees: T } | EchecService;

export function reussite<T>(donnees: T): ResultatService<T> {
  return { succes: true, donnees };
}

export function echec(
  message: string,
  erreurs?: Record<string, string[]>,
): EchecService {
  return { succes: false, message, erreurs };
}

/** Traduit un refus de Zod en échec lisible, champ par champ. */
export function echecValidation(erreur: z.ZodError): EchecService {
  return echec("Certains champs sont invalides.", erreursParChamp(erreur));
}
