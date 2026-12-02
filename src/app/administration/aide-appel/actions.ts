"use server";

/**
 * Aide à l'appel — les phrases d'accroche. Transport seulement : qui décide
 * (GERER_MODELES_ACCROCHE) et le journal vivent dans
 * `src/lib/services/aide-appel.ts`.
 */

import { revalidatePath } from "next/cache";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import { modifierModelesAccroche as serviceModifier } from "@/lib/services/aide-appel";
import { contexteCourant } from "@/lib/utilisateur-courant";
import type { ResultatAction } from "@/lib/validations";

export async function modifierModelesAccroche(_etatPrecedent: ResultatAction | null, donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceModifier(lireFormulaire(donnees), await contexteCourant()),
    "Les phrases n'ont pas pu être enregistrées.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  revalidatePath("/administration/aide-appel");
  return { succes: true, message: "Phrases enregistrées : le prochain contact appelé les verra." };
}
