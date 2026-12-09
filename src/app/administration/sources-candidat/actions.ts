"use server";

/**
 * Administration › Sources des candidats. Transport seulement : qui décide
 * (`GERER_SOURCING`) et le journal vivent dans `services/sources-candidat.ts`.
 */

import { revalidatePath } from "next/cache";
import { appelerService } from "@/lib/actions-serveur";
import {
  ajouterSourceCandidat as serviceAjouter,
  archiverSourceCandidat as serviceArchiver,
  modifierSourceCandidat as serviceModifier,
} from "@/lib/services/sources-candidat";
import { contexteCourant } from "@/lib/utilisateur-courant";

type Retour = { succes: true } | { succes: false; message: string };

function rafraichir() {
  revalidatePath("/administration/sources-candidat");
  revalidatePath("/candidats");
  revalidatePath("/candidats/sourcing");
}

export async function ajouterSource(libelle: string): Promise<Retour> {
  const resultat = await appelerService(async () => serviceAjouter({ libelle }, await contexteCourant()), "La source n'a pas pu être ajoutée.");
  if (!resultat.succes) return { succes: false, message: resultat.message };
  rafraichir();
  return { succes: true };
}

export async function renommerSource(code: string, libelle: string): Promise<Retour> {
  const resultat = await appelerService(async () => serviceModifier({ code, libelle }, await contexteCourant()), "La source n'a pas pu être renommée.");
  if (!resultat.succes) return { succes: false, message: resultat.message };
  rafraichir();
  return { succes: true };
}

export async function deplacerSource(code: string, ordre: number): Promise<Retour> {
  const resultat = await appelerService(async () => serviceModifier({ code, ordre }, await contexteCourant()), "L'ordre n'a pas pu être changé.");
  if (!resultat.succes) return { succes: false, message: resultat.message };
  rafraichir();
  return { succes: true };
}

export async function archiverSource(code: string, archiver: boolean): Promise<Retour> {
  const resultat = await appelerService(async () => serviceArchiver({ code, archiver }, await contexteCourant()), "La source n'a pas pu être archivée.");
  if (!resultat.succes) return { succes: false, message: resultat.message };
  rafraichir();
  return { succes: true };
}
