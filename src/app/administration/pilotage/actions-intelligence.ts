"use server";

/**
 * Actions serveur — les réglages du score de compte (lot « Intelligence de
 * compte »). Transport uniquement : les règles vivent dans
 * `src/lib/services/intelligence-compte.ts`.
 */

import { revalidatePath } from "next/cache";
import * as serviceIntelligence from "@/lib/services/intelligence-compte";
import { contexteCourant } from "@/lib/utilisateur-courant";
import { appelerService } from "@/lib/actions-serveur";
import type { ResultatAction } from "@/lib/validations";

export async function modifierReglagesIntelligence(entree: {
  poidsSignaux: string;
  poidsRelation: string;
  poidsCouverture: string;
  poidsNosGens: string;
  poidsBesoins: string;
  poidsDsi: string;
  directionsAttendues: string[];
}): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceIntelligence.modifierReglagesIntelligence(entree, await contexteCourant()),
    "Le réglage n'a pas pu être enregistré.",
  );
  if (!resultat.succes) return resultat;

  revalidatePath("/administration/pilotage");
  // Changer un poids reclasse les comptes de tout le monde.
  revalidatePath("/prospection");
  revalidatePath("/tableau-de-bord");
  return { succes: true, message: "Réglage du score enregistré." };
}
