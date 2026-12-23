"use server";

/**
 * Administration › Modèles de mail no go (23/12/2026). Transport seulement :
 * qui décide (`GERER_MODELES_MAILS`) et le journal vivent dans
 * `services/mails-no-go.ts`.
 */

import { revalidatePath } from "next/cache";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import * as service from "@/lib/services/mails-no-go";
import { contexteCourant } from "@/lib/utilisateur-courant";
import type { ResultatAction } from "@/lib/validations";

function rafraichir() {
  revalidatePath("/administration/modeles-mails");
  revalidatePath("/candidats/[id]", "page");
}

export async function creerModele(_etat: ResultatAction | null, donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(async () => service.creerModeleMailNoGo(lireFormulaire(donnees), await contexteCourant()), "Le modèle n'a pas pu être créé.");
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  rafraichir();
  return { succes: true, id: resultat.donnees.id };
}

export async function modifierModele(id: string, _etat: ResultatAction | null, donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(async () => service.modifierModeleMailNoGo(id, lireFormulaire(donnees), await contexteCourant()), "Le modèle n'a pas pu être corrigé.");
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  rafraichir();
  return { succes: true, id };
}

export async function archiverModele(id: string, archiver: boolean): Promise<ResultatAction> {
  const resultat = await appelerService(async () => service.archiverModeleMailNoGo(id, archiver, await contexteCourant()), "Le modèle n'a pas pu être archivé.");
  if (!resultat.succes) return resultat;
  rafraichir();
  return { succes: true, id };
}
