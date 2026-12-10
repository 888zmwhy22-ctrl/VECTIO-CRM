"use server";

/**
 * Actions serveur de Ma journée — un RDV pris via Flunter, confirmé en P+
 * (10/12/2026). L'action lit la saisie, appelle le service, rafraîchit ;
 * c'est le service qui décide (règle 7).
 */

import { revalidatePath } from "next/cache";
import { appelerService } from "@/lib/actions-serveur";
import { confirmerRdvFlunter as confirmer } from "@/lib/services/rdv-flunter";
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
