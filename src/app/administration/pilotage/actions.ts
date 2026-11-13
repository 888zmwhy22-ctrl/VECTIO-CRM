"use server";

/**
 * =============================================================================
 *  Actions serveur — Réglages du pilotage (lot 10a)
 * =============================================================================
 *  Transport uniquement : les règles vivent dans
 *  `src/lib/services/reglages-pilotage.ts`.
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import * as serviceReglages from "@/lib/services/reglages-pilotage";
import { contexteCourant } from "@/lib/utilisateur-courant";
import { appelerService } from "@/lib/actions-serveur";
import type { ResultatAction } from "@/lib/validations";

type Seuils = { seuilBesoinsPause: string; seuilRdvTroisSemaines: string; seuilAppelsParJour: string };

/** Lot 10d : les probabilités d'aboutir par étape, en pourcents. */
type Probabilites = {
  probabiliteOuvert: string;
  probabiliteShoote: string;
  probabiliteRt: string;
  probabiliteRPlus: string;
};

export async function modifierReglageGeneral(
  entree: Seuils & Probabilites & { jourPointHebdo: string },
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceReglages.modifierParametresPilotage(entree, await contexteCourant()),
    "Le réglage n'a pas pu être enregistré.",
  );
  if (!resultat.succes) return resultat;

  revalidatePath("/administration/pilotage");
  // Les probabilités changent les montants pondérés de ces écrans-là.
  revalidatePath("/besoins");
  revalidatePath("/tableau-de-bord");
  return { succes: true, message: "Réglage général enregistré." };
}

export async function modifierSeuilsPersonnels(utilisateurId: string, entree: Seuils): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceReglages.modifierSeuilsPersonnels(utilisateurId, entree, await contexteCourant()),
    "Les seuils n'ont pas pu être enregistrés.",
  );
  if (!resultat.succes) return resultat;

  revalidatePath("/administration/pilotage");
  return { succes: true, id: utilisateurId };
}
