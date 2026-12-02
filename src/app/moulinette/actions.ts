"use server";

/**
 * Actions serveur — Moulinette TJM. Deux LECTURES, appelées par la fenêtre de
 * la bulle et par le panneau des fiches. `contexteLecture()` : une lecture ne
 * lève pas (règle 17). Tout ce qu'elles rendent est décidé par
 * `services/moulinette.ts`, y compris l'interrupteur.
 */

import { lireBaseMoulinette, lireParametresMoulinette } from "@/lib/services/moulinette";
import { contexteLecture } from "@/lib/utilisateur-courant";

export async function parametresMoulinette() {
  const resultat = await lireParametresMoulinette(await contexteLecture());
  return resultat.succes ? { ouverte: true as const, parametres: resultat.donnees } : { ouverte: false as const, message: resultat.message };
}

export async function baseMoulinette(candidatId: string) {
  const resultat = await lireBaseMoulinette(candidatId, await contexteLecture());
  return resultat.succes ? { ouverte: true as const, ...resultat.donnees } : { ouverte: false as const, message: resultat.message };
}
