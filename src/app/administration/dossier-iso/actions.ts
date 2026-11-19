"use server";

/** Actions serveur — les pièces hors CRM du dossier ISO 9001 (Q5). Le service vérifie tout. */

import { revalidatePath } from "next/cache";
import { archiverPieceDossier, enregistrerPieceDossier } from "@/lib/services/dossier-iso";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import { contexteCourant } from "@/lib/utilisateur-courant";
import type { ResultatAction } from "@/lib/validations";

export async function enregistrerPiece(_precedent: ResultatAction | null, donnees: FormData): Promise<ResultatAction> {
  const id = String(donnees.get("id") ?? "") || undefined;
  const resultat = await appelerService(
    async () => enregistrerPieceDossier(lireFormulaire(donnees), await contexteCourant(), id),
    "La pièce n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  revalidatePath("/administration/dossier-iso");
  return { succes: true, id: resultat.donnees.id };
}

export async function archiverPiece(donnees: FormData): Promise<void> {
  const id = String(donnees.get("id") ?? "");
  await appelerService(async () => archiverPieceDossier(id, await contexteCourant()), "La pièce n'a pas pu être archivée.");
  revalidatePath("/administration/dossier-iso");
}
