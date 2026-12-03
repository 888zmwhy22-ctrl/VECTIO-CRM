"use server";

/**
 * Action serveur — générer le dossier de compétences. Le service décide de
 * tout : visibilité du candidat, anonymat, modèle de la société (règle 7).
 */

import { revalidatePath } from "next/cache";
import { genererDossierCompetences } from "@/lib/services/dossier-competences";
import { appelerService } from "@/lib/actions-serveur";
import { contexteCourant } from "@/lib/utilisateur-courant";
import type { ResultatService } from "@/lib/services/contexte";

export async function genererDossier(demande: unknown): Promise<ResultatService<{ id: string; nomFichier: string }>> {
  const resultat = await appelerService(
    async () => genererDossierCompetences(demande, await contexteCourant()),
    "Le dossier n'a pas pu être généré.",
  );
  if (!resultat.succes) return resultat;
  const { document } = resultat.donnees;
  revalidatePath(`/candidats/${document.candidatId}`);
  if (document.besoinId) revalidatePath(`/besoins/${document.besoinId}`);
  return { succes: true, donnees: { id: document.id, nomFichier: document.nomFichier } };
}
