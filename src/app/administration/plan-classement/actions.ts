"use server";

/**
 * Actions serveur — Plan de classement (lot 11a). Lire le formulaire, appeler
 * le service, rafraîchir : aucune règle ici.
 */

import { revalidatePath } from "next/cache";
import { enregistrerProcessus, enregistrerRegleClassement, enregistrerTypeDocumentaire } from "@/lib/services/plan-classement";
import { contexteCourant } from "@/lib/utilisateur-courant";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import type { ResultatAction } from "@/lib/validations";

const ECRAN = "/administration/plan-classement";

export async function enregistrerProcessusAction(_etat: ResultatAction | null, donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => enregistrerProcessus(lireFormulaire(donnees), await contexteCourant()),
    "Le processus n'a pas pu être enregistré.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  revalidatePath(ECRAN);
  return { succes: true, id: resultat.donnees.id, message: `Processus ${resultat.donnees.code} enregistré.` };
}

export async function enregistrerTypeAction(_etat: ResultatAction | null, donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => enregistrerTypeDocumentaire(lireFormulaire(donnees), await contexteCourant()),
    "Le type n'a pas pu être enregistré.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  revalidatePath(ECRAN);
  return { succes: true, id: resultat.donnees.id, message: `Type ${resultat.donnees.code} enregistré.` };
}

export async function enregistrerRegleAction(_etat: ResultatAction | null, donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => enregistrerRegleClassement(lireFormulaire(donnees), await contexteCourant()),
    "La règle n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  revalidatePath(ECRAN);
  return { succes: true, id: resultat.donnees.id, message: "Version de la règle enregistrée." };
}
