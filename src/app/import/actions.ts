"use server";

/**
 * =============================================================================
 *  Actions serveur — Import de fichiers
 * =============================================================================
 *  Transport uniquement : le cycle de vie d'un import (analyse, confirmation,
 *  annulation) vit dans `src/lib/services/imports.ts`, et les règles de
 *  dédoublonnage dans `src/lib/import/moteur-import.ts`.
 * =============================================================================
 */

import type { FiltresComposition } from "@/lib/filtres-composition";
import { revalidatePath } from "next/cache";
import * as serviceImports from "@/lib/services/imports";
import * as serviceListes from "@/lib/services/listes";
import type { BilanDeplacement } from "@/lib/services/listes";
import type { AnalyseFichier, BilanImport } from "@/lib/services/imports";
import type { Correspondance } from "@/lib/import/noyau-import";
import { contexteCourant } from "@/lib/utilisateur-courant";
import { appelerService } from "@/lib/actions-serveur";
import type { ResultatAction } from "@/lib/validations";

export type ResultatAnalyse =
  | ({ succes: true } & AnalyseFichier)
  | { succes: false; message: string };

export type ResultatConfirmation =
  | ({ succes: true } & BilanImport)
  | { succes: false; message: string };

export async function analyserFichier(
  _etatPrecedent: ResultatAnalyse | null,
  donnees: FormData,
): Promise<ResultatAnalyse> {
  const fichier = donnees.get("fichier");
  // L'objet est revalidé par le service : toute autre valeur vaut « contacts ».
  const objet = donnees.get("objet") === "CANDIDAT" ? "CANDIDAT" : "CONTACT";

  if (!(fichier instanceof File) || fichier.size === 0) {
    return { succes: false, message: "Aucun fichier sélectionné." };
  }

  const resultat = await appelerService(
    async () =>
      serviceImports.analyserFichier(
        {
          nom: fichier.name,
          tailleOctets: fichier.size,
          contenu: await fichier.arrayBuffer(),
          objet,
        },
        await contexteCourant("IMPORT"),
      ),
    "Le fichier n'a pas pu être lu.",
  );
  if (!resultat.succes) return { succes: false, message: resultat.message };

  revalidatePath("/import");
  return { succes: true, ...resultat.donnees };
}

export async function confirmerImport(
  batchId: string,
  correspondance: Correspondance,
  options: {
    proprietaireId?: string | null;
    listeId?: string | null;
    entite?: string | null;
    correspondancesResponsables?: { valeur: string; choix: string }[];
    filtresListe?: FiltresComposition;
    /** Candidats seulement : « Rapprocher par nom », OPT-IN (20/12/2026). */
    rapprocherParNom?: boolean;
  },
): Promise<ResultatConfirmation> {
  const resultat = await appelerService(
    async () =>
      serviceImports.confirmerImport(
        { batchId, correspondance, ...options },
        await contexteCourant("IMPORT"),
      ),
    "L'import a échoué.",
  );
  if (!resultat.succes) return { succes: false, message: resultat.message };

  revalidatePath("/import");
  revalidatePath("/comptes");
  revalidatePath("/candidats");
  revalidatePath("/");
  return { succes: true, ...resultat.donnees };
}

/** Abandonne un import en cours et nettoie le fichier déposé. */
export async function annulerImport(batchId: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceImports.annulerImport(batchId, await contexteCourant("IMPORT")),
    "L'import n'a pas pu être annulé.",
  );
  if (!resultat.succes) return resultat;

  revalidatePath("/import");
  return { succes: true };
}

export type ResultatDeplacement =
  | ({ succes: true } & BilanDeplacement)
  | { succes: false; message: string };

/** Déplace les contacts créés par un import d'une liste vers une autre. */
export async function deplacerContactsDeLImport(
  batchId: string,
  depuisListeId: string,
  versListeId: string,
): Promise<ResultatDeplacement> {
  const resultat = await appelerService(
    async () =>
      serviceListes.deplacerContactsDeLImport(
        { batchId, depuisListeId, versListeId },
        await contexteCourant("INTERFACE"),
      ),
    "Le déplacement n'a pas pu se faire.",
  );
  if (!resultat.succes) return { succes: false, message: resultat.message };
  revalidatePath(`/import/${batchId}`);
  revalidatePath(`/listes/${depuisListeId}`);
  revalidatePath(`/listes/${versListeId}`);
  return { succes: true, ...resultat.donnees };
}
