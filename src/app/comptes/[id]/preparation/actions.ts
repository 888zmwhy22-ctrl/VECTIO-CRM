"use server";

/**
 * =============================================================================
 *  Actions serveur — Préparation d'un rendez-vous
 * =============================================================================
 *  Transport pur. La recherche d'actualités est une ACTION, pas un
 *  chargement : elle part d'un clic, parce qu'elle fait sortir le nom du
 *  client du CRM. Ouvrir la fiche ne déclenche rien (règle 20).
 * =============================================================================
 */

import { appelerService } from "@/lib/actions-serveur";
import { chercherActualites, type Actualites } from "@/lib/services/ia";
import { contexteCourant } from "@/lib/utilisateur-courant";

export type ResultatActualitesAction =
  | ({ succes: true } & Actualites)
  | { succes: false; message: string };

export async function chercherLesActualites(
  compteId: string,
): Promise<ResultatActualitesAction> {
  const resultat = await appelerService(
    async () => chercherActualites({ compteId }, await contexteCourant()),
    "La recherche d'actualités n'a pas abouti.",
  );

  return resultat.succes
    ? { succes: true, ...resultat.donnees }
    : { succes: false, message: resultat.message };
}
