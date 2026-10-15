/**
 * =============================================================================
 *  Service — Imports de fichiers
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
 *
 *  Les règles de dédoublonnage et de non-écrasement vivent dans
 *  `src/lib/import/moteur-import.ts` ; ce service en orchestre le cycle de vie.
 * =============================================================================
 */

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
import { schemaConfirmationImport } from "@/lib/validations";
import {
  echec,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { exigerDroit } from "@/lib/services/droits";

/** Nombre de lignes affichées dans l'aperçu avant validation. */
const LIGNES_APERCU = 5;

export type FichierDepose = {
  nom: string;
  tailleOctets: number;
  contenu: ArrayBuffer;
};

export type AnalyseFichier = {
  batchId: string;
  nomFichier: string;
  enTetes: string[];
  apercu: string[][];
  nombreLignes: number;
  correspondanceProposee: Correspondance;
};

export type BilanImport = {
  batchId: string;
  contactsCrees: number;
  contactsMaj: number;
  comptesCrees: number;
  lignesIgnorees: number;
  /**
   * Anomalies non bloquantes à montrer à l'utilisateur : collaborateur
   * inconnu, fiches archivées restaurées par l'import…
   */
  avertissements: string[];
};

/** Message d'une exception, sans jamais laisser fuiter autre chose qu'un texte. */
function messageErreur(erreur: unknown): string {
  return erreur instanceof Error ? erreur.message : "Erreur inconnue";
}

export async function analyserFichier(
  fichier: FichierDepose,
  contexte: Contexte,
): Promise<ResultatService<AnalyseFichier>> {
  // Le droit se vérifie avant même de lire le fichier : importer, c'est créer
  // des centaines de fiches d'un coup, et déposer des données personnelles.
  const refusDroit = exigerDroit(contexte, "creer", "IMPORT");
  if (refusDroit) return refusDroit;

  if (fichier.tailleOctets === 0) return echec("Aucun fichier sélectionné.");

  const verification = verifierFichier(fichier.nom, fichier.tailleOctets);
  if (!verification.valide) return echec(verification.message);

  // On crée d'abord la trace en base : son identifiant sert à nommer le fichier
  // sur le disque, ce qui garantit qu'aucun nom fourni par l'utilisateur ne
  // sert jamais à construire un chemin.
  const batch = await db.importBatch.create({
    data: {
      nomFichier: fichier.nom,
      tailleOctets: fichier.tailleOctets,
      statut: "EN_COURS",
      // « Qui a importé ce fichier ? » est la première question qu'on se pose
      // devant un import raté.
      realiseParId: contexte.utilisateurId,
    },
    select: { id: true },
  });

  try {
    const chemin = await enregistrerFichierDepose(batch.id, fichier.nom, fichier.contenu);
    const feuille = await lireFichier(chemin);

    if (feuille.lignes.length === 0) {
      await db.importBatch.update({
        where: { id: batch.id },
        data: { statut: "ECHOUE", erreursJson: JSON.stringify(["Fichier sans données."]) },
      });
      await supprimerFichierDepose(chemin);
      return echec("Le fichier ne contient qu'une ligne d'en-tête, sans données.");
    }

    await db.importBatch.update({
      where: { id: batch.id },
      data: { lignesTotal: feuille.lignes.length },
    });

    return reussite({
      batchId: batch.id,
      nomFichier: fichier.nom,
      enTetes: feuille.enTetes,
      apercu: feuille.lignes.slice(0, LIGNES_APERCU),
      nombreLignes: feuille.lignes.length,
      correspondanceProposee: proposerCorrespondance(feuille.enTetes),
    });
  } catch (erreur) {
    // Un fichier illisible n'est pas une panne de l'application : c'est un
    // résultat d'import, qu'on trace sur le lot et qu'on explique à l'écran.
    console.error("Échec de l'analyse du fichier :", erreur);
    await db.importBatch.update({
      where: { id: batch.id },
      data: { statut: "ECHOUE", erreursJson: JSON.stringify([messageErreur(erreur)]) },
    });
    return echec(`Lecture impossible : ${messageErreur(erreur)}`);
  }
}

export async function confirmerImport(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<BilanImport>> {
  const analyse = schemaConfirmationImport.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refusDroit = exigerDroit(contexte, "creer", "IMPORT");
  if (refusDroit) return refusDroit;

  const { batchId, correspondance, proprietaireId, listeId } = analyse.data;

  const batch = await db.importBatch.findUnique({ where: { id: batchId } });
  if (!batch) return echec("Cet import n'existe plus.");

  // Garde-fou contre un double clic ou un rechargement de page, qui
  // importerait le fichier une seconde fois.
  if (batch.statut === "TERMINE") return echec("Ce fichier a déjà été importé.");

  // Les deux champs d'identité sont indispensables : sans eux, on créerait des
  // fiches anonymes inexploitables.
  const champsAffectes = new Set(Object.values(correspondance).filter(Boolean));
  if (!champsAffectes.has("prenom") && !champsAffectes.has("nom")) {
    return echec("Associez au moins une colonne au prénom ou au nom.");
  }

  try {
    const chemin = cheminFichierImport(batchId, batch.nomFichier);
    const feuille = await lireFichier(chemin);

    const resultat = await executerImport({
      batchId,
      lignes: feuille.lignes,
      correspondance,
      proprietaireId,
      listeId,
      contexte,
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

    return reussite({
      batchId,
      contactsCrees: resultat.contactsCrees,
      contactsMaj: resultat.contactsMaj,
      comptesCrees: resultat.comptesCrees,
      lignesIgnorees: resultat.lignesIgnorees,
      avertissements: resultat.avertissements,
    });
  } catch (erreur) {
    console.error("Échec de l'import :", erreur);
    await db.importBatch.update({
      where: { id: batchId },
      data: { statut: "ECHOUE", erreursJson: JSON.stringify([messageErreur(erreur)]) },
    });
    return echec(`L'import a échoué : ${messageErreur(erreur)}`);
  }
}

/** Abandonne un import en cours et nettoie le fichier déposé. */
export async function annulerImport(
  batchId: string,
  contexte: Contexte,
): Promise<ResultatService<{ batchId: string }>> {
  const refusDroit = exigerDroit(contexte, "creer", "IMPORT");
  if (refusDroit) return refusDroit;

  const batch = await db.importBatch.findUnique({ where: { id: batchId } });
  if (!batch) return reussite({ batchId });

  if (batch.statut === "TERMINE") {
    return echec("Un import terminé ne peut pas être annulé.");
  }

  // Un import qui a échoué en cours de route a pu créer une partie des
  // contacts. Supprimer son lot effacerait leur provenance (`importBatchId`),
  // que le RGPD impose de pouvoir documenter : on le conserve donc.
  const contactsRattaches = await db.contact.count({ where: { importBatchId: batchId } });
  if (contactsRattaches > 0) {
    return echec(
      "Cet import a déjà créé des contacts : sa trace est conservée pour documenter leur provenance.",
    );
  }

  await supprimerFichierDepose(cheminFichierImport(batchId, batch.nomFichier));
  await db.importBatch.delete({ where: { id: batchId } });
  return reussite({ batchId });
}
