"use server";

/**
 * Actions serveur — la fin de mois groupée (audit Business first). Transport
 * seulement : chaque geste est un service de `fin-de-mois.ts` (règle 7).
 */

import { revalidatePath } from "next/cache";
import * as finDeMois from "@/lib/services/fin-de-mois";
import { contexteCourant } from "@/lib/utilisateur-courant";
import { appelerService } from "@/lib/actions-serveur";
import type { ResultatService } from "@/lib/services/contexte";

type Demande = { societe: string; annee: number; mois: number };
type Reponse = { succes: true; bilan: finDeMois.BilanFinDeMois } | { succes: false; message: string };

async function geste(
  appel: () => Promise<ResultatService<finDeMois.BilanFinDeMois>>,
  messagePanne: string,
): Promise<Reponse> {
  const resultat = await appelerService(appel, messagePanne);
  if (!resultat.succes) return { succes: false, message: resultat.message };
  revalidatePath("/finance");
  revalidatePath("/finance/saisie");
  return { succes: true, bilan: resultat.donnees };
}

export async function validerCraPrevus(demande: Demande): Promise<Reponse> {
  return geste(async () => finDeMois.validerLesCraPrevus(demande, await contexteCourant()), "Les CRA n'ont pas pu être validés.");
}

export async function facturerCraValides(demande: Demande): Promise<Reponse> {
  return geste(async () => finDeMois.facturerLesCraValides(demande, await contexteCourant()), "Les factures n'ont pas pu être émises.");
}

export async function reprendreCharges(demande: Demande): Promise<Reponse> {
  return geste(
    async () => finDeMois.reprendreChargesDuMoisPrecedent(demande, await contexteCourant()),
    "Les charges n'ont pas pu être reprises.",
  );
}

export async function marquerReglees(entree: { factureIds: string[]; payeeLe: string }): Promise<Reponse> {
  return geste(async () => finDeMois.marquerFacturesReglees(entree, await contexteCourant()), "Les règlements n'ont pas pu être enregistrés.");
}
