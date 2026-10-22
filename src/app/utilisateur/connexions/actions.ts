"use server";

/**
 * =============================================================================
 *  Actions serveur — Connexions à des services extérieurs
 * =============================================================================
 *  Transport pur : lire, appeler le service, rafraîchir l'écran.
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import { appelerService } from "@/lib/actions-serveur";
import { revoquerConnexion } from "@/lib/services/connexions";
import { contexteCourant } from "@/lib/utilisateur-courant";
import type { ResultatAction } from "@/lib/validations";

export async function deconnecterMicrosoft(): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => revoquerConnexion(await contexteCourant()),
    "La déconnexion n'a pas pu être enregistrée.",
  );

  if (!resultat.succes) return { succes: false, message: resultat.message };

  revalidatePath("/utilisateur/connexions");
  return { succes: true };
}
