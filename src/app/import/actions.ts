"use server";

/**
 * =============================================================================
 *  Actions serveur — Import de fichiers
 * =============================================================================
 *  L'import se déroule en deux temps, volontairement :
 *
 *    1. `analyserFichier`  — le fichier est enregistré, ses en-têtes lus, et une
 *                            correspondance de colonnes est PROPOSÉE.
 *    2. `confirmerImport`  — après validation (et éventuelle correction) de la
 *                            correspondance par l'utilisateur, les données sont
 *                            écrites en base.
 *
 *  Rien n'est jamais écrit sans passer par l'étape 2. C'est ce qui évite de
 *  polluer la base avec un fichier mal formaté — un import raté se répare
 *  beaucoup moins facilement qu'il ne se prévient.
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import {
  lireFichier,
  enregistrerFichierDepose,
  supprimerFichierDepose,
  cheminFichierImport,
  verifierFichier,
} from "@/lib/import/lecteur-fichier";
import { proposerCorrespondance } from "@/lib/import/champs-importables";
import { executerImport, type Correspondance } from "@/lib/import/moteur-import";
import type { ResultatAction } from "@/lib/validations";

/** Nombre de lignes affichées dans l'aperçu avant validation. */
const LIGNES_APERCU = 5;

export type ResultatAnalyse =
  | {
      succes: true;
      batchId: string;
      nomFichier: string;
      enTetes: string[];
      apercu: string[][];
      nombreLignes: number;
      correspondanceProposee: Correspondance;
    }
  | { succes: false; message: string };

export async function analyserFichier(
  _etatPrecedent: ResultatAnalyse | null,
  donnees: FormData,
): Promise<ResultatAnalyse> {
  const fichier = donnees.get("fichier");

  if (!(fichier instanceof File) || fichier.size === 0) {
    return { succes: false, message: "Aucun fichier sélectionné." };
  }

  const verification = verifierFichier(fichier.name, fichier.size);
  if (!verification.valide) {
    return { succes: false, message: verification.message };
  }

  // On crée d'abord la trace en base : son identifiant sert à nommer le fichier
  // sur le disque, ce qui garantit qu'aucun nom fourni par l'utilisateur ne
  // sert jamais à construire un chemin.
  const batch = await db.importBatch.create({
    data: {
      nomFichier: fichier.name,
      tailleOctets: fichier.size,
      statut: "EN_COURS",
    },
    select: { id: true },
  });

  try {
    const chemin = await enregistrerFichierDepose(
      batch.id,
      fichier.name,
      await fichier.arrayBuffer(),
    );

    const feuille = await lireFichier(chemin);

    if (feuille.lignes.length === 0) {
      await db.importBatch.update({
        where: { id: batch.id },
        data: { statut: "ECHOUE", erreursJson: JSON.stringify(["Fichier sans données."]) },
      });
      await supprimerFichierDepose(chemin);
      return {
        succes: false,
        message: "Le fichier ne contient qu'une ligne d'en-tête, sans données.",
      };
    }

    await db.importBatch.update({
      where: { id: batch.id },
      data: { lignesTotal: feuille.lignes.length },
    });

    revalidatePath("/import");

    return {
      succes: true,
      batchId: batch.id,
      nomFichier: fichier.name,
      enTetes: feuille.enTetes,
      apercu: feuille.lignes.slice(0, LIGNES_APERCU),
      nombreLignes: feuille.lignes.length,
      correspondanceProposee: proposerCorrespondance(feuille.enTetes),
    };
  } catch (erreur) {
    console.error("Échec de l'analyse du fichier :", erreur);

    await db.importBatch.update({
      where: { id: batch.id },
      data: {
        statut: "ECHOUE",
        erreursJson: JSON.stringify([
          erreur instanceof Error ? erreur.message : "Erreur inconnue",
        ]),
      },
    });

    return {
      succes: false,
      message:
        erreur instanceof Error
          ? `Lecture impossible : ${erreur.message}`
          : "Le fichier n'a pas pu être lu.",
    };
  }
}

export type ResultatConfirmation =
  | {
      succes: true;
      batchId: string;
      contactsCrees: number;
      contactsMaj: number;
      comptesCrees: number;
      lignesIgnorees: number;
    }
  | { succes: false; message: string };

export async function confirmerImport(
  batchId: string,
  correspondance: Correspondance,
  options: { proprietaireId?: string | null; listeId?: string | null },
): Promise<ResultatConfirmation> {
  const batch = await db.importBatch.findUnique({ where: { id: batchId } });

  if (!batch) {
    return { succes: false, message: "Cet import n'existe plus." };
  }
  if (batch.statut === "TERMINE") {
    // Garde-fou contre un double clic ou un rechargement de page, qui
    // importerait le fichier une seconde fois.
    return { succes: false, message: "Ce fichier a déjà été importé." };
  }

  // Les deux champs d'identité sont indispensables : sans eux, on créerait des
  // fiches anonymes inexploitables.
  const champsAffectes = new Set(Object.values(correspondance).filter(Boolean));
  if (!champsAffectes.has("prenom") && !champsAffectes.has("nom")) {
    return {
      succes: false,
      message: "Associez au moins une colonne au prénom ou au nom.",
    };
  }

  try {
    const chemin = cheminFichierImport(batchId, batch.nomFichier);
    const feuille = await lireFichier(chemin);

    const resultat = await executerImport({
      batchId,
      lignes: feuille.lignes,
      correspondance,
      proprietaireId: options.proprietaireId,
      listeId: options.listeId,
    });

    await db.importBatch.update({
      where: { id: batchId },
      data: {
        statut: "TERMINE",
        lignesTotal: resultat.lignesTotal,
        contactsCrees: resultat.contactsCrees,
        contactsMaj: resultat.contactsMaj,
        comptesCrees: resultat.comptesCrees,
        lignesIgnorees: resultat.lignesIgnorees,
        // La correspondance est conservée pour pouvoir la rejouer telle quelle
        // sur le prochain fichier de même format.
        mappingJson: JSON.stringify(correspondance),
        erreursJson:
          resultat.erreurs.length > 0 ? JSON.stringify(resultat.erreurs) : null,
      },
    });

    // Le fichier a fait son office : on le supprime. Conserver des données
    // personnelles en double sur le disque serait une mauvaise pratique RGPD.
    await supprimerFichierDepose(chemin);

    revalidatePath("/import");
    revalidatePath("/contacts");
    revalidatePath("/comptes");
    revalidatePath("/");

    return {
      succes: true,
      batchId,
      contactsCrees: resultat.contactsCrees,
      contactsMaj: resultat.contactsMaj,
      comptesCrees: resultat.comptesCrees,
      lignesIgnorees: resultat.lignesIgnorees,
    };
  } catch (erreur) {
    console.error("Échec de l'import :", erreur);

    await db.importBatch.update({
      where: { id: batchId },
      data: {
        statut: "ECHOUE",
        erreursJson: JSON.stringify([
          erreur instanceof Error ? erreur.message : "Erreur inconnue",
        ]),
      },
    });

    return {
      succes: false,
      message:
        erreur instanceof Error
          ? `L'import a échoué : ${erreur.message}`
          : "L'import a échoué.",
    };
  }
}

/** Abandonne un import en cours et nettoie le fichier déposé. */
export async function annulerImport(batchId: string): Promise<ResultatAction> {
  const batch = await db.importBatch.findUnique({ where: { id: batchId } });
  if (!batch) return { succes: true };

  if (batch.statut === "TERMINE") {
    return { succes: false, message: "Un import terminé ne peut pas être annulé." };
  }

  await supprimerFichierDepose(cheminFichierImport(batchId, batch.nomFichier));
  await db.importBatch.delete({ where: { id: batchId } });

  revalidatePath("/import");
  return { succes: true };
}
