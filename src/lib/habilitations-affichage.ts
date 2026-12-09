/**
 * =============================================================================
 *  Le nom d'une habilitation, tel qu'on le lit (09/12/2026)
 * =============================================================================
 *  VOIE A DE LA PASSATION (section 5.4.2), décidée par Louis : l'habilitation
 *  COSMIC FOUNDER s'AFFICHE « Founder », mais garde son nom de gestion, unique
 *  en base, que règles, tests et journal connaissent. Deux habilitations
 *  s'affichent donc « Founder » : là où l'on ATTRIBUE, on montre les deux noms
 *  (« Founder — COSMIC FOUNDER ») pour qu'on ne confie jamais l'une en croyant
 *  donner l'autre.
 *
 *  L'ÉTOILE du compte créateur (« Founder ★ », info-bulle « Créateur du CRM »)
 *  ne se montre qu'à qui gère les utilisateurs : c'est lui qui a besoin de
 *  savoir que ce compte ne se touche pas. Pour les autres, le serveur n'envoie
 *  rien — `etoileVisible` décide, côté serveur (règle 15).
 *
 *  Fichier PUR : ni base, ni `next/*`.
 * =============================================================================
 */

import type { Contexte } from "@/lib/services/contexte";

/** Le code de l'habilitation Admin CRM : on la reconnaît par lui, jamais par son nom (règle 14). */
export const CODE_ADMIN_CRM = "ADMIN_CRM";

/** Ce qui suit le nom du compte créateur, et son info-bulle. */
export const ETOILE_CREATEUR = "★";
export const INFO_BULLE_CREATEUR = "Créateur du CRM";

type NomsDHabilitation = { nom: string; nomAffiche?: string | null };

/** Le nom qu'on lit : le nom d'affichage s'il existe, sinon le nom de gestion. */
export function nomDHabilitationAffiche(habilitation: NomsDHabilitation): string {
  return habilitation.nomAffiche?.trim() || habilitation.nom;
}

/**
 * Le libellé d'une habilitation là où on l'ATTRIBUE ou la compose :
 * « Founder — COSMIC FOUNDER ». Les deux noms dès qu'ils diffèrent.
 */
export function libelleDAttribution(habilitation: NomsDHabilitation): string {
  const affiche = nomDHabilitationAffiche(habilitation);
  return affiche === habilitation.nom ? affiche : `${affiche} — ${habilitation.nom}`;
}

/** L'étoile du créateur se montre-t-elle à ce lecteur ? Seulement à qui gère les utilisateurs. */
export function etoileVisible(contexte: Pick<Contexte, "habilitation">): boolean {
  return contexte.habilitation.permissions.has("GERER_UTILISATEURS");
}
