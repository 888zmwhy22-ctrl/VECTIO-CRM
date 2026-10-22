"use server";

/**
 * =============================================================================
 *  Actions serveur — Explorateur
 * =============================================================================
 *  Une seule écriture sur cet écran : mettre la vue courante de côté. Tout le
 *  reste est de la lecture, et passe par l'URL.
 *
 *  Aucun contrôle de droit ici — il est dans le service (règle 15).
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import { enregistrerVue } from "@/lib/services/explorateur";
import { appelerService } from "@/lib/actions-serveur";
import { contexteCourant } from "@/lib/utilisateur-courant";
import type { ResultatAction } from "@/lib/validations";

export async function mettreLaVueDeCote(
  requete: string,
  nom: string,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => enregistrerVue({ nom, requete }, await contexteCourant()),
    "Cette vue n'a pas pu être enregistrée.",
  );

  if (!resultat.succes) return { succes: false, message: resultat.message };

  revalidatePath("/pilotage/explorateur");
  return { succes: true, id: resultat.donnees.id };
}
