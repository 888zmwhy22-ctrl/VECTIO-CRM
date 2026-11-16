"use server";

/**
 * Actions serveur — Consultants. Le contrôle du droit est dans le service
 * (règle 15) : la rémunération est refusée à qui ne peut pas la voir, même si
 * la requête arrive sans passer par l'écran.
 */

import { revalidatePath } from "next/cache";
import { renseignerSalaire, saisirCoutMensuel } from "@/lib/services/consultants";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import { contexteCourant } from "@/lib/utilisateur-courant";
import type { ResultatAction } from "@/lib/validations";

export async function enregistrerSalaire(
  id: string,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => renseignerSalaire(id, lireFormulaire(donnees), await contexteCourant()),
    "La rémunération n'a pas pu être enregistrée.",
  );

  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  revalidatePath(`/consultants/${id}`);
  revalidatePath(`/candidats/${id}`);
  return { succes: true, id: resultat.donnees.id };
}

/** Lot « Variable » : le coût d'un mois, saisi faute de paie synchronisée. */
export async function enregistrerCoutMensuel(id: string, donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => saisirCoutMensuel(id, lireFormulaire(donnees), await contexteCourant()),
    "Le coût n'a pas pu être enregistré.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  revalidatePath(`/consultants/${id}`);
  revalidatePath("/tableau-de-bord");
  return { succes: true, id, message: "Coût enregistré." };
}

