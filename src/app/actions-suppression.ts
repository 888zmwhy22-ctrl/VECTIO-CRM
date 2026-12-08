"use server";

/**
 * Action serveur de la suppression définitive (lot J), commune à toutes les
 * fiches : elle ne fait qu'appeler le service, qui décide de tout (droit,
 * archivage préalable, blocages), puis rafraîchit TOUT — une fiche supprimée
 * quitte des listes, des menus et des compteurs dans tout le CRM.
 */

import { revalidatePath } from "next/cache";
import { appelerService } from "@/lib/actions-serveur";
import { estObjetSupprimable, supprimerDefinitivement } from "@/lib/services/suppression";
import { contexteCourant } from "@/lib/utilisateur-courant";
import type { ResultatAction } from "@/lib/validations";

export async function supprimerDefinitivementAction(objet: string, id: string): Promise<ResultatAction> {
  if (!estObjetSupprimable(objet)) return { succes: false, message: "Cet élément ne se supprime pas." };
  const resultat = await appelerService(
    async () => supprimerDefinitivement(objet, id, await contexteCourant()),
    "La suppression n'a pas pu se faire.",
  );
  if (!resultat.succes) return resultat;
  revalidatePath("/", "layout");
  return { succes: true, id };
}
