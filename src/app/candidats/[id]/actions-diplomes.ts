"use server";

/**
 * Les actions de la carte « Diplômes » d'un candidat (22/12/2026). Chacune
 * lit sa saisie, appelle le service et rafraîchit : le service décide de tout
 * (règle 7) — droit de modifier la fiche, jamais en « voir comme » (règle 15).
 */

import { revalidatePath } from "next/cache";
import * as service from "@/lib/services/diplomes-candidat";
import { contexteCourant } from "@/lib/utilisateur-courant";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import type { ResultatAction } from "@/lib/validations";

export async function ajouterDiplome(
  candidatId: string,
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => service.ajouterDiplome(candidatId, lireFormulaire(donnees), await contexteCourant()),
    "Le diplôme n'a pas pu être enregistré.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  revalidatePath(`/candidats/${candidatId}`);
  return { succes: true, id: resultat.donnees.id };
}

export async function modifierDiplome(
  candidatId: string,
  id: string,
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => service.modifierDiplome(id, lireFormulaire(donnees), await contexteCourant()),
    "Le diplôme n'a pas pu être corrigé.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  revalidatePath(`/candidats/${candidatId}`);
  return { succes: true, id };
}

export async function archiverDiplome(candidatId: string, id: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => service.archiverDiplome(id, await contexteCourant()),
    "Le diplôme n'a pas pu être retiré.",
  );
  if (!resultat.succes) return resultat;
  revalidatePath(`/candidats/${candidatId}`);
  return { succes: true, id };
}
