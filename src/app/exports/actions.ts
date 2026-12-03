"use server";

/**
 * Lot 12 — les exports des pages d'analyse. L'action lit la demande et
 * appelle le service, qui vérifie le droit et écrit la trace (règle 7).
 */

import { appelerService } from "@/lib/actions-serveur";
import { exporterPageAffichee, tracerImpressionPage } from "@/lib/services/exports-analyses";
import { contexteCourant } from "@/lib/utilisateur-courant";

export async function exporterPageAction(entree: unknown) {
  return appelerService(async () => exporterPageAffichee(entree, await contexteCourant()), "L'export n'a pas pu être produit.");
}

export async function tracerImpressionAction(entree: unknown) {
  return appelerService(async () => tracerImpressionPage(entree, await contexteCourant()), "L'impression n'a pas pu être préparée.");
}
