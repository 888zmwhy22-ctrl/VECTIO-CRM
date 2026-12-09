"use server";

/**
 * Indicateurs qualité (MGT-TAB-001). Transport seulement : qui écrit
 * (`QUALITE_PILOTER`, le COSMIC FOUNDER) et le journal vivent dans
 * `services/registres-qualite.ts`.
 */

import { revalidatePath } from "next/cache";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import {
  ajouterDecisionQualite,
  changerStatutDecisionQualite,
  enregistrerAuditInterne,
  enregistrerEnqueteInterne,
  enregistrerMiseAJourRisques,
  enregistrerReunionQualite,
  enregistrerSaisieMensuelle,
  modifierDelaisIndicateurs,
  modifierReglageIndicateur,
} from "@/lib/services/registres-qualite";
import { contexteCourant } from "@/lib/utilisateur-courant";
import type { ResultatAction } from "@/lib/validations";
import type { ResultatService } from "@/lib/services/contexte";

function rafraichir() {
  revalidatePath("/qualite/indicateurs");
  revalidatePath("/qualite/registres");
  revalidatePath("/administration/indicateurs-qualite");
}

async function agir<T>(appel: () => Promise<ResultatService<T>>, donnees: FormData, panne: string): Promise<ResultatAction> {
  const resultat = await appelerService(appel, panne);
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  rafraichir();
  return { succes: true };
}

export async function saisirChiffreDuMois(_etat: ResultatAction | null, donnees: FormData) {
  return agir(async () => enregistrerSaisieMensuelle(lireFormulaire(donnees), await contexteCourant()), donnees, "Le chiffre n'a pas pu être enregistré.");
}

export async function enregistrerEnquete(_etat: ResultatAction | null, donnees: FormData) {
  return agir(async () => enregistrerEnqueteInterne(lireFormulaire(donnees), await contexteCourant()), donnees, "L'enquête n'a pas pu être enregistrée.");
}

export async function enregistrerReunion(_etat: ResultatAction | null, donnees: FormData) {
  const entree = { ...lireFormulaire(donnees), participants: donnees.getAll("participants").map(String) };
  return agir(async () => enregistrerReunionQualite(entree, await contexteCourant()), donnees, "La réunion n'a pas pu être enregistrée.");
}

export async function ajouterDecision(_etat: ResultatAction | null, donnees: FormData) {
  return agir(async () => ajouterDecisionQualite(lireFormulaire(donnees), await contexteCourant()), donnees, "La décision n'a pas pu être enregistrée.");
}

export async function changerStatutDecision(id: string, statut: string) {
  const resultat = await appelerService(async () => changerStatutDecisionQualite(id, { statut }, await contexteCourant()), "Le statut n'a pas pu être changé.");
  if (resultat.succes) rafraichir();
  return resultat.succes ? { succes: true as const } : { succes: false as const, message: resultat.message };
}

export async function enregistrerAudit(id: string | null, _etat: ResultatAction | null, donnees: FormData) {
  return agir(async () => enregistrerAuditInterne(lireFormulaire(donnees), await contexteCourant(), id ?? undefined), donnees, "L'audit n'a pas pu être enregistré.");
}

export async function enregistrerRisques(_etat: ResultatAction | null, donnees: FormData) {
  return agir(async () => enregistrerMiseAJourRisques(lireFormulaire(donnees), await contexteCourant()), donnees, "La mise à jour n'a pas pu être enregistrée.");
}

export async function reglerIndicateur(_etat: ResultatAction | null, donnees: FormData) {
  return agir(async () => modifierReglageIndicateur(lireFormulaire(donnees), await contexteCourant()), donnees, "Le réglage n'a pas pu être enregistré.");
}

export async function reglerDelais(_etat: ResultatAction | null, donnees: FormData) {
  return agir(async () => modifierDelaisIndicateurs(lireFormulaire(donnees), await contexteCourant()), donnees, "Les délais n'ont pas pu être enregistrés.");
}
