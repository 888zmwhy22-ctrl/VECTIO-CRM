"use server";

/**
 * Actions serveur — Paramètres financiers (corrections terrain V1, point 4).
 * Lire le formulaire, appeler le service, rafraîchir : aucune règle ici.
 */

import { revalidatePath } from "next/cache";
import { enregistrerParametresFinanciers } from "@/lib/services/parametres-financiers";
import { contexteCourant } from "@/lib/utilisateur-courant";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import type { ResultatAction } from "@/lib/validations";

export async function enregistrerParametres(
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => enregistrerParametresFinanciers(lireFormulaire(donnees), await contexteCourant()),
    "Les paramètres financiers n'ont pas pu être enregistrés.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  revalidatePath("/administration/parametres-financiers");
  // Le coût calculé des fiches et la marge des missions en dépendent.
  revalidatePath("/consultants", "layout");
  revalidatePath("/missions", "layout");
  return { succes: true, id: resultat.donnees.id, message: "Version enregistrée." };
}
