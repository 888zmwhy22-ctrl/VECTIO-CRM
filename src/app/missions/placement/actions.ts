"use server";

/**
 * Actions serveur — le placement éclair (19/12/2026). Elles lisent le
 * formulaire, appellent `placerEnMission` (services/placement-eclair.ts), qui
 * décide de tout, et rafraîchissent les écrans touchés.
 */

import { revalidatePath } from "next/cache";
import { appelerService } from "@/lib/actions-serveur";
import { PIECES_PLACEMENT, placerEnMission, type CleDePiecePlacement, type FichiersPlacement } from "@/lib/services/placement-eclair";
import { contexteCourant } from "@/lib/utilisateur-courant";
import type { EchecService } from "@/lib/services/contexte";

export type ResultatPlacement =
  | { succes: true; missionId: string; rappels: string[] }
  | (EchecService & { ressemblances?: { id: string; nom: string }[] });

/** Un champ fichier vide n'est pas une pièce : le navigateur l'envoie quand même. */
async function lirePiece(donnees: FormData, nom: string) {
  const fichier = donnees.get(nom);
  if (!(fichier instanceof File) || fichier.size === 0) return undefined;
  return { nom: fichier.name, tailleOctets: fichier.size, contenu: await fichier.arrayBuffer() };
}

export async function placer(donnees: FormData): Promise<ResultatPlacement> {
  const cles = Object.keys(PIECES_PLACEMENT) as CleDePiecePlacement[];
  const texte = (nom: string) => {
    const valeur = donnees.get(nom);
    return typeof valeur === "string" ? valeur : undefined;
  };
  const resultat = await appelerService(async () => {
    const fichiers: FichiersPlacement = {};
    const datesPieces: Record<string, string> = {};
    for (const cle of cles) {
      const piece = await lirePiece(donnees, cle);
      if (piece) fichiers[cle] = piece;
      const date = texte(`date_${cle}`);
      if (date) datesPieces[cle] = date;
    }
    const entree = {
      candidatId: texte("candidatId"),
      besoinId: texte("besoinId"),
      compteId: texte("compteId"),
      nouveauCompteNom: texte("nouveauCompteNom"),
      nouveauCompteDecision: texte("nouveauCompteDecision"),
      entite: texte("entite"),
      poste: texte("poste"),
      tjmVendu: texte("tjmVendu"),
      contrat: texte("contrat"),
      salaireCentimes: texte("salaireCentimes"),
      tjmPropose: texte("tjmPropose"),
      dateRPlus: texte("dateRPlus"),
      dateRhPlus: texte("dateRhPlus"),
      dateDemarrage: texte("dateDemarrage"),
      finPrevueLe: texte("finPrevueLe"),
      demarrer: texte("demarrer"),
      confirmerMalgreConflit: texte("confirmerMalgreConflit"),
      datesPieces,
    };
    return placerEnMission(entree, fichiers, await contexteCourant());
  }, "Le placement n'a pas pu être enregistré.");

  if (!resultat.succes) return resultat;
  const { missionId, besoinId, candidatId, compteId, rappels } = resultat.donnees;
  revalidatePath("/missions");
  revalidatePath(`/missions/${missionId}`);
  revalidatePath(`/besoins/${besoinId}`);
  revalidatePath(`/candidats/${candidatId}`);
  revalidatePath(`/comptes/${compteId}`);
  revalidatePath("/");
  return { succes: true, missionId, rappels };
}
