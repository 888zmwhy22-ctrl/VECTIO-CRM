"use server";

/**
 * Actions serveur de Ma journée — un RDV pris via Flunter, confirmé en P+
 * (10/12/2026). L'action lit la saisie, appelle le service, rafraîchit ;
 * c'est le service qui décide (règle 7).
 */

import { revalidatePath } from "next/cache";
import { appelerService } from "@/lib/actions-serveur";
import { confirmerRdvFlunter as confirmer } from "@/lib/services/rdv-flunter";
import { relireAppelsFlunterSiDu } from "@/lib/services/flunter-envoi";
import { contexteCourant } from "@/lib/utilisateur-courant";
import type { ResultatAction } from "@/lib/validations";

export async function confirmerRdvFlunter(entree: {
  contactId: string;
  dateRendezVous: string;
  compteRendu?: string;
}): Promise<ResultatAction> {
  const resultat = await appelerService(async () => {
    const r = await confirmer(entree, await contexteCourant());
    return r.succes ? { succes: true as const, donnees: null } : r;
  }, "Le rendez-vous n'a pas pu être enregistré.");
  if (!resultat.succes) return resultat;
  revalidatePath("/");
  revalidatePath("/tableau-de-bord");
  revalidatePath(`/contacts/${entree.contactId}`);
  return { succes: true, message: "Rendez-vous consigné en P+." };
}

/**
 * La relecture automatique des appels Flunter (règle 25), APRÈS l'affichage
 * de Ma journée ou du Mode appel (11/12/2026). Une action serveur explicite,
 * attendue jusqu'au bout : l'import n'est pas un geste lancé puis abandonné à
 * la fin de la requête. Le service ne lève jamais, refuse en « voir comme » et
 * laisse la base refuser avant cinq minutes ; une panne se tait. Rend vrai
 * quand des appels ont été relus, pour que l'écran se rafraîchisse.
 */
export async function relireMesAppelsFlunter(): Promise<boolean> {
  try {
    return await relireAppelsFlunterSiDu(await contexteCourant(), { maintenant: new Date() });
  } catch {
    return false;
  }
}
