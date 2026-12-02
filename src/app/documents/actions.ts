"use server";

/**
 * Actions serveur — génération des documents de mission (PTC, ordre de
 * mission, suivi). Tout se décide dans `services/documents-mission.ts` :
 * droit sur la fiche d'origine, modèle de la société, contrôle du fichier.
 */

import { revalidatePath } from "next/cache";
import { apercevoirGeneration, genererDocumentMission, type ApercuGeneration } from "@/lib/services/documents-mission";
import { appelerService } from "@/lib/actions-serveur";
import { contexteCourant } from "@/lib/utilisateur-courant";
import type { ResultatService } from "@/lib/services/contexte";

type Demande = { type: string; ficheId: string; candidatId?: string };

export async function apercevoirDocument(demande: Demande): Promise<ResultatService<ApercuGeneration>> {
  return appelerService(async () => apercevoirGeneration(demande, await contexteCourant()), "L'aperçu n'a pas pu être lu.");
}

export async function genererDocument(
  demande: Demande,
): Promise<ResultatService<{ id: string; nomFichier: string; aCompleter: string[]; pointsHorsModele: number }>> {
  const resultat = await appelerService(async () => genererDocumentMission(demande, await contexteCourant()), "Le document n'a pas pu être généré.");
  if (!resultat.succes) return resultat;
  const { document, aCompleter, pointsHorsModele } = resultat.donnees;
  revalidatePath(`/candidats/${document.candidatId}`);
  if (document.missionId) revalidatePath(`/missions/${document.missionId}`);
  if (document.besoinId) revalidatePath(`/besoins/${document.besoinId}`);
  return { succes: true, donnees: { id: document.id, nomFichier: document.nomFichier, aCompleter, pointsHorsModele } };
}
