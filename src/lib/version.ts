/**
 * =============================================================================
 *  La version du CRM — lue à un seul endroit (lot 3b)
 * =============================================================================
 *  Elle est inscrite au BUILD par `next.config.ts` : `0.1.0+6e481a8` (version
 *  du paquet + commit), et la date du commit. Le paquet construit pour la
 *  recette est promu tel quel en production : les deux disent donc la même
 *  version, et c'est ce que vérifie le déploiement (`/sante`).
 *
 *  Elle sert à trois choses : le pied du menu, la clé des « Nouveautés » et
 *  le signalement d'un problème. Aucune ne doit la recalculer.
 * =============================================================================
 */

/** `0.1.0+6e481a8`, ou `local` hors build. */
export function versionCrm(): string {
  return process.env.NEXT_PUBLIC_VERSION_CRM || "local";
}

/** `AAAA-MM-JJ`, la date du commit construit ; vide si inconnue. */
export function dateVersionCrm(): string {
  return process.env.NEXT_PUBLIC_DATE_VERSION_CRM || "";
}

/** Ce que lit un humain : « Version 6e481a8 · 18/11/2026 ». */
export function libelleVersion(version = versionCrm(), date = dateVersionCrm()): string {
  const commit = version.includes("+") ? version.split("+")[1] : version;
  const [annee, mois, jour] = date.split("-");
  const quand = annee && mois && jour ? ` · ${jour}/${mois}/${annee}` : "";
  return `Version ${commit}${quand}`;
}

