"use server";

/** Actions serveur — Charges mensuelles (lot 17). Aucune règle ici (règle 7). */

import { revalidatePath } from "next/cache";
import { enregistrerCharges } from "@/lib/services/finance-saisie";
import { contexteCourant } from "@/lib/utilisateur-courant";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import type { ResultatAction } from "@/lib/validations";

export async function enregistrerChargesAction(_etat: ResultatAction | null, donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => enregistrerCharges(lireFormulaire(donnees), await contexteCourant()),
    "Les charges n'ont pas pu être enregistrées.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  revalidatePath("/administration/charges-mensuelles");
  revalidatePath("/finance");
  revalidatePath("/finance/saisie");
  return { succes: true, message: "Enregistré." };
}
