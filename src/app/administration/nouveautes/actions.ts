"use server";

/**
 * Action serveur — écrire les nouveautés d'une version (lot 3b). Le droit
 * est vérifié par le service (`PUBLIER_NOUVEAUTES`).
 */

import { revalidatePath } from "next/cache";
import { publierNouveautes } from "@/lib/services/nouveautes";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import { contexteCourant } from "@/lib/utilisateur-courant";
import type { ResultatAction } from "@/lib/validations";

export async function enregistrerNouveautes(
  _precedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => publierNouveautes(lireFormulaire(donnees), await contexteCourant()),
    "Les nouveautés n'ont pas pu être enregistrées.",
  );

  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  // Le gabarit entier : la bannière vit dans `layout.tsx`.
  revalidatePath("/", "layout");
  return { succes: true };
}
