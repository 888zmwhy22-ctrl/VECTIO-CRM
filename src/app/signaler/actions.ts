"use server";

/**
 * =============================================================================
 *  Action serveur — Signaler un problème (lot 3b)
 * =============================================================================
 *  Lire le formulaire, appeler le service. La VERSION est celle du serveur
 *  qui reçoit, jamais une valeur du formulaire : c'est elle qu'on veut
 *  connaître quand on cherche la cause.
 * =============================================================================
 */

import { signalerProbleme } from "@/lib/services/signalements";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import { contexteCourant } from "@/lib/utilisateur-courant";
import { versionCrm } from "@/lib/version";
import type { ResultatAction } from "@/lib/validations";

export async function envoyerSignalement(
  _precedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      signalerProbleme(lireFormulaire(donnees), await contexteCourant(), { version: versionCrm() }),
    "Votre signalement n'a pas pu être envoyé.",
  );

  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  return { succes: true, id: resultat.donnees.id };
}
