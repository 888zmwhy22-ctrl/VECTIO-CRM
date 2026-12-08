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

/**
 * Lot « Connexions API » : importer ses appels Flunter. Le service décide de
 * tout (interrupteur, clé, rattachement) ; l'action rafraîchit les écrans
 * qui comptent les cold calls.
 */
export async function importerMesAppelsFlunter(jours: number) {
  const { importerAppelsFlunter } = await import("@/lib/services/flunter");
  const resultat = await appelerService(
    async () => importerAppelsFlunter({ jours }, await contexteCourant()),
    "L'import des appels Flunter n'a pas abouti.",
  );
  if (!resultat.succes) return { succes: false as const, message: resultat.message };
  revalidatePath("/utilisateur/connexions");
  revalidatePath("/tableau-de-bord");
  return { succes: true as const, bilan: resultat.donnees };
}

/** Lot « Flunter » : un appel vers un inconnu qu'on ne veut pas transformer en contact. */
export async function ignorerAppelFlunter(id: string): Promise<ResultatAction> {
  const { ignorerAppelInconnu } = await import("@/lib/services/flunter-inconnus");
  const resultat = await appelerService(
    async () => ignorerAppelInconnu(id, await contexteCourant()),
    "L'appel n'a pas pu être retiré de la liste.",
  );
  if (!resultat.succes) return { succes: false, message: resultat.message };
  revalidatePath("/utilisateur/connexions");
  return { succes: true };
}
