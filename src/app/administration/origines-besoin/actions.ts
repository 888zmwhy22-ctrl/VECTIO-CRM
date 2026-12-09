"use server";

/**
 * Administration › Origines des besoins. Transport seulement : qui décide
 * (`GERER_ORIGINES_BESOIN`) et le journal vivent dans
 * `services/origines-besoin.ts`.
 */

import { revalidatePath } from "next/cache";
import { appelerService } from "@/lib/actions-serveur";
import {
  ajouterValeurListeBesoin,
  archiverValeurListeBesoin,
  modifierValeurListeBesoin,
} from "@/lib/services/origines-besoin";
import type { ListeBesoin } from "@/lib/referentiels";
import { contexteCourant } from "@/lib/utilisateur-courant";

type Retour = { succes: true } | { succes: false; message: string };

function rafraichir() {
  revalidatePath("/administration/origines-besoin");
  revalidatePath("/besoins/nouveau");
}

export async function ajouterValeur(liste: ListeBesoin, libelle: string): Promise<Retour> {
  const resultat = await appelerService(async () => ajouterValeurListeBesoin({ liste, libelle }, await contexteCourant()), "La valeur n'a pas pu être ajoutée.");
  if (!resultat.succes) return { succes: false, message: resultat.message };
  rafraichir();
  return { succes: true };
}

export async function renommerValeur(liste: ListeBesoin, code: string, libelle: string): Promise<Retour> {
  const resultat = await appelerService(async () => modifierValeurListeBesoin({ liste, code, libelle }, await contexteCourant()), "La valeur n'a pas pu être renommée.");
  if (!resultat.succes) return { succes: false, message: resultat.message };
  rafraichir();
  return { succes: true };
}

export async function deplacerValeur(liste: ListeBesoin, code: string, ordre: number): Promise<Retour> {
  const resultat = await appelerService(async () => modifierValeurListeBesoin({ liste, code, ordre }, await contexteCourant()), "L'ordre n'a pas pu être changé.");
  if (!resultat.succes) return { succes: false, message: resultat.message };
  rafraichir();
  return { succes: true };
}

export async function archiverValeur(liste: ListeBesoin, code: string, archiver: boolean): Promise<Retour> {
  const resultat = await appelerService(async () => archiverValeurListeBesoin({ liste, code, archiver }, await contexteCourant()), "La valeur n'a pas pu être archivée.");
  if (!resultat.succes) return { succes: false, message: resultat.message };
  rafraichir();
  return { succes: true };
}
