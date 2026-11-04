"use server";

/**
 * =============================================================================
 *  Actions serveur — Mon profil
 * =============================================================================
 *  Comme partout : lire le formulaire, appeler le service, rafraîchir.
 *
 *  AUCUN IDENTIFIANT N'EST LU DU FORMULAIRE, et c'est le point important : la
 *  fiche réglée est celle du contexte, toujours. Une action serveur est une
 *  simple requête POST — un `utilisateurId` dans ce formulaire serait un
 *  moyen de régler l'écran de quelqu'un d'autre.
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import { enregistrerMesPreferences } from "@/lib/services/utilisateurs";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import { contexteCourant } from "@/lib/utilisateur-courant";
import type { ResultatAction } from "@/lib/validations";

export async function enregistrerPreferences(
  _precedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => enregistrerMesPreferences(lireFormulaire(donnees), await contexteCourant()),
    "Vos préférences n'ont pas pu être enregistrées.",
  );

  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  // `"layout"` et non cette seule page : les animations se coupent dans le
  // gabarit racine, et la page d'accueil préférée change là où « / » renvoie.
  revalidatePath("/", "layout");
  return { succes: true, id: resultat.donnees.id };
}
