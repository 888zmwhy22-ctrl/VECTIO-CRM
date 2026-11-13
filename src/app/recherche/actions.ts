"use server";

/**
 * =============================================================================
 *  Actions serveur — Bulle d'actions et recherche ⌘K (lot 10c)
 * =============================================================================
 *  Deux LECTURES, appelées depuis un composant client monté une fois dans
 *  `layout.tsx`. Elles passent par `contexteLecture()` : la bulle vit sur
 *  chaque écran, y compris quand personne n'est connecté, et une lecture ne
 *  doit pas lever (règle 17). Tout ce qu'elles rendent est décidé par
 *  `services/recherche.ts`.
 * =============================================================================
 */

import * as serviceRecherche from "@/lib/services/recherche";
import { lireChallengeAMettreEnAvant } from "@/lib/services/challenges";
import { contexteLecture } from "@/lib/utilisateur-courant";

export async function rechercher(q: string) {
  const resultat = await serviceRecherche.rechercherPartout({ q }, await contexteLecture());
  return resultat.succes ? resultat.donnees : { q, resultats: [], ailleurs: [] };
}

/**
 * Lot 10g : le challenge public en cours à proposer dans la bulle d'actions
 * — `null` s'il n'y en a aucun de visible pour cette personne. Pas d'entrée
 * de menu (règle 34), donc c'est l'un des deux seuls chemins avec ⌘K.
 */
export async function challengeAMettreEnAvant() {
  return lireChallengeAMettreEnAvant(await contexteLecture());
}

/** Les fiches que la bulle sait reconnaître dans une adresse. */
const FICHES = [
  { prefixe: "/comptes/", type: "COMPTE" },
  { prefixe: "/contacts/", type: "CONTACT" },
  { prefixe: "/besoins/", type: "BESOIN" },
] as const;

/**
 * La fiche de la page affichée, d'après son adresse (« /comptes/ckx…/… »).
 * Les pages de création (« /comptes/nouveau ») ne sont pas des fiches.
 */
export async function contexteDeLaPage(chemin: string) {
  for (const fiche of FICHES) {
    if (!chemin.startsWith(fiche.prefixe)) continue;
    const id = chemin.slice(fiche.prefixe.length).split("/")[0];
    if (!id || id === "nouveau" || id === "ouvertures" || id === "pipeline") return null;
    return serviceRecherche.lireContexteBulle({ type: fiche.type, id }, await contexteLecture());
  }
  return null;
}
