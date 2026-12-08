"use server";

/** Actions serveur — Finance › Charges (lot « Charges détaillées »). Aucune règle ici (règle 7). */

import { revalidatePath } from "next/cache";
import {
  ajouterPosteCharge,
  confirmerMoisDeCharges,
  enregistrerMontantCharge,
  modifierPosteCharge,
  recopierChargesJusquEnDecembre,
  retirerPosteCharge,
} from "@/lib/services/charges";
import { contexteCourant } from "@/lib/utilisateur-courant";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import type { Contexte, ResultatService } from "@/lib/services/contexte";
import type { ResultatAction } from "@/lib/validations";

/** Les écrans qui lisent les charges : celui-ci, et l'EBITDA de l'espace Finance. */
function rafraichir() {
  revalidatePath("/direction/charges");
  revalidatePath("/direction");
}

async function agir<T>(
  donnees: FormData,
  service: (entree: unknown, contexte: Contexte) => Promise<ResultatService<T>>,
  panne: string,
  succes: (valeur: T) => string,
): Promise<ResultatAction> {
  const resultat = await appelerService(async () => service(lireFormulaire(donnees), await contexteCourant()), panne);
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  rafraichir();
  return { succes: true, message: succes(resultat.donnees) };
}

export async function ajouterPosteAction(_etat: ResultatAction | null, donnees: FormData): Promise<ResultatAction> {
  return agir(donnees, ajouterPosteCharge, "Le poste n'a pas pu être ajouté.", () => "Poste ajouté.");
}

export async function modifierPosteAction(_etat: ResultatAction | null, donnees: FormData): Promise<ResultatAction> {
  return agir(donnees, modifierPosteCharge, "Le poste n'a pas pu être modifié.", () => "Enregistré.");
}

export async function retirerPosteAction(_etat: ResultatAction | null, donnees: FormData): Promise<ResultatAction> {
  return agir(donnees, retirerPosteCharge, "Le poste n'a pas pu être retiré.", () => "Poste retiré.");
}

export async function enregistrerMontantAction(_etat: ResultatAction | null, donnees: FormData): Promise<ResultatAction> {
  return agir(donnees, enregistrerMontantCharge, "Le montant n'a pas pu être enregistré.", () => "Enregistré.");
}

export async function confirmerMoisAction(_etat: ResultatAction | null, donnees: FormData): Promise<ResultatAction> {
  return agir(donnees, confirmerMoisDeCharges, "Le mois n'a pas pu être confirmé.", () => "Mois confirmé.");
}

export async function recopierAction(_etat: ResultatAction | null, donnees: FormData): Promise<ResultatAction> {
  return agir(
    donnees,
    recopierChargesJusquEnDecembre,
    "La recopie n'a pas pu être faite.",
    ({ mois, ecrits }) => `Recopié sur ${mois} mois (${ecrits} montant${ecrits > 1 ? "s" : ""} changé${ecrits > 1 ? "s" : ""}).`,
  );
}
