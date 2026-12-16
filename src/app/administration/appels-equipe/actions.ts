"use server";

/**
 * Lot « Listes par BM » 3 : relire les appels Flunter de l'équipe, confirmer
 * l'auteur d'un appel mis de côté, ou l'écarter. Les droits sont dans le
 * service (`flunter-equipe.ts`).
 */

import { revalidatePath } from "next/cache";
import { contexteCourant } from "@/lib/utilisateur-courant";
import { appelerService } from "@/lib/actions-serveur";

export async function relireAppelsDeLEquipe(jours: number) {
  const service = await import("@/lib/services/flunter-equipe");
  const resultat = await appelerService(
    async () => service.relireAppelsEquipe({ jours }, await contexteCourant()),
    "La relecture des appels de l'équipe n'a pas abouti.",
  );
  if (resultat.succes) revalidatePath("/administration/appels-equipe");
  return resultat;
}

export async function confirmerAuteur(id: string, auteurId: string, memoriser: boolean) {
  const service = await import("@/lib/services/flunter-equipe");
  const resultat = await appelerService(
    async () => service.confirmerAuteurAppel({ id, auteurId, memoriser }, await contexteCourant()),
    "L'auteur n'a pas pu être confirmé.",
  );
  if (resultat.succes) revalidatePath("/administration/appels-equipe");
  return resultat;
}

export async function ignorerAppel(id: string) {
  const service = await import("@/lib/services/flunter-equipe");
  const resultat = await appelerService(async () => service.ignorerAppelSansAuteur(id, await contexteCourant()), "L'appel n'a pas pu être écarté.");
  if (resultat.succes) revalidatePath("/administration/appels-equipe");
  return resultat;
}
