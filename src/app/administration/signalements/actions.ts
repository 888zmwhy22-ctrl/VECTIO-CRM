"use server";

/**
 * Action serveur — marquer un problème signalé comme traité (lot 3b). Le
 * droit est vérifié par le service (`CONSULTER_SIGNALEMENTS`).
 */

import { revalidatePath } from "next/cache";
import { marquerSignalementTraite } from "@/lib/services/signalements";
import { appelerService } from "@/lib/actions-serveur";
import { contexteCourant } from "@/lib/utilisateur-courant";

export async function marquerTraite(donnees: FormData): Promise<void> {
  const id = String(donnees.get("id") ?? "");
  await appelerService(
    async () => marquerSignalementTraite(id, await contexteCourant()),
    "Le signalement n'a pas pu être marqué traité.",
  );
  revalidatePath("/administration/signalements");
}
