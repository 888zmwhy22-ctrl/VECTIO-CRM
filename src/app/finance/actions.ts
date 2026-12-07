"use server";

/**
 * Actions serveur — Espace Finance (lot 17). Lire le formulaire, appeler le
 * service, rafraîchir : aucune règle ici (règle 7).
 */

import { revalidatePath } from "next/cache";
import { enregistrerCra, enregistrerFacture } from "@/lib/services/finance-saisie";
import { contexteCourant } from "@/lib/utilisateur-courant";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import type { ResultatAction } from "@/lib/validations";

export async function enregistrerCraAction(_etat: ResultatAction | null, donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => enregistrerCra(lireFormulaire(donnees), await contexteCourant()),
    "Le CRA n'a pas pu être enregistré.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  revalidatePath("/finance");
  revalidatePath("/finance/saisie");
  return { succes: true, id: resultat.donnees.id, message: "CRA enregistré." };
}

export async function enregistrerFactureAction(_etat: ResultatAction | null, donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => enregistrerFacture(lireFormulaire(donnees), await contexteCourant()),
    "La facture n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  revalidatePath("/finance");
  revalidatePath("/finance/saisie");
  return { succes: true, id: resultat.donnees.id, message: "Facture enregistrée." };
}
