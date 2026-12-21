"use server";

/**
 * Actions serveur — Administration › Territoires (19/12/2026) : les référents
 * de région. Le service (`services/referents-regions.ts`) décide de tout.
 */

import { revalidatePath } from "next/cache";
import { appelerService } from "@/lib/actions-serveur";
import type { ResultatAction } from "@/lib/validations";
import { contexteCourant } from "@/lib/utilisateur-courant";

/**
 * 19/12/2026 (retours de Sophie) : les référents d'une région — une
 * information sur le prospect. Qui décide et le journal : le service.
 */
export async function fixerReferentsRegion(region: string, utilisateurIds: string[]): Promise<ResultatAction> {
  const { fixerReferentsRegion: serviceFixer } = await import("@/lib/services/referents-regions");
  const resultat = await appelerService(
    async () => serviceFixer({ region, utilisateurIds }, await contexteCourant()),
    "Les référents n'ont pas pu être enregistrés.",
  );
  if (!resultat.succes) return { succes: false, message: resultat.message };
  revalidatePath("/administration/territoires");
  revalidatePath("/prospection/appel");
  return { succes: true, message: resultat.donnees.modifie ? "Référents enregistrés." : "Rien n'a changé." };
}

/**
 * 21/12/2026 (lot « Territoires », règle 96) : les départements réservés à
 * un BM dans une société. Le service décide de tout (`fixerTerritoireDuBm`).
 */
export async function fixerTerritoireDuBm(societe: string, utilisateurId: string, departements: string[]): Promise<ResultatAction> {
  const { fixerTerritoireDuBm: serviceFixer } = await import("@/lib/services/reservations-territoire");
  const resultat = await appelerService(
    async () => serviceFixer({ societe, utilisateurId, departements }, await contexteCourant()),
    "La zone n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return { succes: false, message: resultat.message };
  revalidatePath("/administration/territoires");
  revalidatePath("/prospection/appel");
  return { succes: true, message: resultat.donnees.modifie ? "Zone enregistrée." : "Rien n'a changé." };
}
