"use server";

/**
 * Action serveur — allumer ou éteindre Claude pour un usage (lot 20). Le
 * service décide de tout : permission `ACTIVER_CLAUDE`, clé posée, journal.
 */

import { revalidatePath } from "next/cache";
import { appelerService } from "@/lib/actions-serveur";
import { basculerClaude, type UsageClaude } from "@/lib/services/activation-claude";
import { contexteCourant } from "@/lib/utilisateur-courant";
import type { ResultatService } from "@/lib/services/contexte";
import { lireLesCvDejaDeposes, type BilanLectureCv } from "@/lib/services/textes-cv";

export async function basculerClaudeAction(usage: UsageClaude, actif: boolean): Promise<ResultatService<null>> {
  const resultat = await appelerService(async () => basculerClaude({ usage, actif }, await contexteCourant()), "La bascule n'a pas pu être enregistrée.");
  if (!resultat.succes) return resultat;
  revalidatePath("/administration/ia");
  revalidatePath("/candidats", "layout");
  revalidatePath("/besoins", "layout");
  return { succes: true, donnees: null };
}

/**
 * Lot « Recherche de profils par l'IA » : lire les CV déposés avant ce lot,
 * cent par cent. Le service décide (permission `ACTIVER_CLAUDE`).
 */
export async function lireLesCvAction(): Promise<ResultatService<BilanLectureCv>> {
  const resultat = await appelerService(async () => lireLesCvDejaDeposes(await contexteCourant()), "Les CV n'ont pas pu être lus.");
  if (resultat.succes) revalidatePath("/administration/ia");
  return resultat;
}
