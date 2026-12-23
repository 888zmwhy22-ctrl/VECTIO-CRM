"use server";

/**
 * =============================================================================
 *  Actions serveur — Réglages généraux (lot 10a)
 * =============================================================================
 *  Transport uniquement : les règles vivent dans
 *  `src/lib/services/reglages-pilotage.ts`.
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import * as serviceReglages from "@/lib/services/reglages-pilotage";
import * as serviceCalendrier from "@/lib/services/calendrier";
import { contexteCourant } from "@/lib/utilisateur-courant";
import { appelerService } from "@/lib/actions-serveur";
import type { ResultatAction } from "@/lib/validations";

export async function modifierReglageGeneral(
  entree: {
    jourPointHebdo: string;
    annoncerOuverturesAuGroupe: boolean;
    joursReservationEchange: string;
    joursReservationSansReponse: string;
    plafondIaDollarsMois: string;
    alerteIaDollarsMois: string;
  },
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceReglages.modifierParametresPilotage(entree, await contexteCourant()),
    "Le réglage n'a pas pu être enregistré.",
  );
  if (!resultat.succes) return resultat;

  revalidatePath("/administration/pilotage");
  // Les délais de réservation changent ce que montre le Mode appel.
  revalidatePath("/tableau-de-bord");
  revalidatePath("/prospection");
  revalidatePath("/administration/ia");
  return { succes: true, message: "Réglage général enregistré." };
}

/** Le lundi de Pentecôte d'une année : férié ou travaillé (service : `calendrier.ts`). */
export async function reglerPentecote(annee: number, lundiPentecoteFerie: boolean): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceCalendrier.reglerPentecote({ annee, lundiPentecoteFerie }, await contexteCourant()),
    "Le réglage n'a pas pu être enregistré.",
  );
  if (!resultat.succes) return resultat;

  revalidatePath("/administration/pilotage");
  revalidatePath("/pilotage/objectifs");
  revalidatePath("/tableau-de-bord");
  return {
    succes: true,
    message: `Lundi de Pentecôte ${annee} : ${lundiPentecoteFerie ? "férié" : "travaillé"}.`,
  };
}
