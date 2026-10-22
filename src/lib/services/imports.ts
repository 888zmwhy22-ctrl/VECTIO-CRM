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
 *  Un lot porte sur un OBJET, choisi au dépôt : des contacts ou des
 *  candidats. L'objet décide des champs proposés, du droit exigé et du moteur
 *  qui écrit. Les règles de dédoublonnage et de non-écrasement vivent dans
 *  `src/lib/import/moteur-import.ts` (contacts) et
 *  `src/lib/import/moteur-import-candidats.ts` (candidats) ; ce service en
 *  orchestre le cycle de vie.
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
import { champsDeLObjet, proposerCorrespondance } from "@/lib/import/champs-importables";
import { executerImport } from "@/lib/import/moteur-import";
import { executerImportCandidats } from "@/lib/import/moteur-import-candidats";
import { executerImportSignaux } from "@/lib/import/moteur-import-signaux";
import type { Correspondance } from "@/lib/import/noyau-import";
import { lireObjetImport, type ObjetImport } from "@/lib/referentiels";
import { schemaConfirmationImport } from "@/lib/validations";
import {
  echec,
  echecIntrouvable,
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
  /** Ce que le fichier alimente. Des contacts, à défaut. */
  objet?: ObjetImport;
};

/**
 * Le droit exigé suit l'objet : un recruteur importe des candidats, pas des
 * contacts. Un fichier de signaux crée des entreprises, des contacts et des
 * tâches de prospection : c'est le droit d'importer des contacts qui commande.
 */
function droitDImport(objet: string) {
  return objet === "CANDIDAT" ? "IMPORT_CANDIDATS" : "IMPORT_CONTACTS";
}

/**
 * Les colonnes sans lesquelles l'import n'écrirait rien d'exploitable.
 *
 * Elles ne se déduisent pas du drapeau `requis` du catalogue de champs :
 * sur un contact, le prénom OU le nom suffit, alors qu'un signal exige les
 * deux colonnes qui l'identifient.
 */
function colonneManquante(objet: ObjetImport, affectes: Set<string>): string | null {
  if (objet === "SIGNAL") {
    if (!affectes.has("compte.nom")) {
      return "Associez une colonne à l'entreprise : sans elle, un signal ne se rattache à rien.";
    }
    if (!affectes.has("signal.date")) {
      return "Associez une colonne à la date du signal : c'est elle qui empêche un réimport de remonter deux fois le même fait.";
    }
    return null;
  }

  if (!affectes.has("prenom") && !affectes.has("nom")) {
    return "Associez au moins une colonne au prénom ou au nom.";
  }
  return null;
}

export type AnalyseFichier = {
  batchId: string;
  objet: ObjetImport;
  nomFichier: string;
  enTetes: string[];
  apercu: string[][];
  nombreLignes: number;
  correspondanceProposee: Correspondance;
};

export type BilanImport = {
  batchId: string;
  objet: ObjetImport;
  /** Contacts ou candidats créés, selon l'objet du lot. */
  fichesCreees: number;
  /** Fiches retrouvées et complétées (champs vides seulement). */
  fichesCompletees: number;
  /** Entreprises créées : seul l'import de contacts en crée. */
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
  const objet = lireObjetImport(fichier.objet);
  const refusDroit = exigerDroit(contexte, "creer", droitDImport(objet));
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
      objet,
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
      objet,
      nomFichier: fichier.nom,
      enTetes: feuille.enTetes,
      apercu: feuille.lignes.slice(0, LIGNES_APERCU),
      nombreLignes: feuille.lignes.length,
      correspondanceProposee: proposerCorrespondance(feuille.enTetes, champsDeLObjet(objet)),
    });
  } catch (erreur) {
    // Un fichier illisible n'est pas une panne de l'application : c'est un
    // résultat d'import, qu'on trace sur le lot et qu'on explique à l'écran.
    console.error("Échec de l'analyse du fichier :", erreur);
    // Un fichier illisible n'a rien à faire sur le disque : il porte des
    // données personnelles, et aucun import ne viendra le consommer.
    await supprimerFichierDepose(cheminFichierImport(batch.id, fichier.nom));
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

  const { batchId, correspondance, proprietaireId, listeId } = analyse.data;

  const batch = await db.importBatch.findUnique({ where: { id: batchId } });
  if (!batch) return echecIntrouvable("Cet import n'existe plus.");

  const refusDroit = exigerDroit(contexte, "creer", droitDImport(batch.objet));
  if (refusDroit) return refusDroit;
  const objet = lireObjetImport(batch.objet);

  // Zod a vérifié que chaque champ existe ; il faut encore qu'il existe POUR
  // CET OBJET — un champ d'entreprise n'a pas de sens sur un candidat.
  const clesPermises = new Set(champsDeLObjet(objet).map((champ) => champ.cle));
  if (Object.values(correspondance).some((cle) => cle && !clesPermises.has(cle))) {
    return echec("La correspondance vise un champ qui n'existe pas pour ce type d'import.");
  }

  // Garde-fou contre un double clic ou un rechargement de page, qui
  // importerait le fichier une seconde fois.
  if (batch.statut === "TERMINE") return echec("Ce fichier a déjà été importé.");

  const champsAffectes = new Set(Object.values(correspondance).filter(Boolean));
  const manquante = colonneManquante(objet, champsAffectes);
  if (manquante) return echec(manquante);

  try {
    const chemin = cheminFichierImport(batchId, batch.nomFichier);
    const feuille = await lireFichier(chemin);

    // Les trois moteurs rendent le même bilan, dans les mots de leur objet.
    const resultat =
      objet === "SIGNAL"
        ? await executerImportSignaux({
            batchId,
            lignes: feuille.lignes,
            correspondance,
            proprietaireId,
            contexte,
          }).then((bilan) => ({
            ...bilan,
            // « Créés » : les tâches posées dans « À faire ». « Complétés » :
            // les signaux qu'un import précédent avait déjà remontés, et que
            // celui-ci n'a pas récrits.
            fichesCreees: bilan.signauxRetenus,
            fichesCompletees: bilan.signauxDejaConnus,
          }))
        : objet === "CANDIDAT"
        ? await executerImportCandidats({
            batchId,
            lignes: feuille.lignes,
            correspondance,
            proprietaireId,
            contexte,
          }).then((bilan) => ({
            ...bilan,
            fichesCreees: bilan.candidatsCrees,
            fichesCompletees: bilan.candidatsCompletes,
            comptesCrees: 0,
          }))
        : await executerImport({
            batchId,
            lignes: feuille.lignes,
            correspondance,
            proprietaireId,
            listeId,
            contexte,
          }).then((bilan) => ({
            ...bilan,
            fichesCreees: bilan.contactsCrees,
            fichesCompletees: bilan.contactsMaj,
          }));

    await db.importBatch.update({
      where: { id: batchId },
      data: {
        statut: "TERMINE",
        lignesTotal: resultat.lignesTotal,
        fichesCreees: resultat.fichesCreees,
        fichesCompletees: resultat.fichesCompletees,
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
      objet,
      fichesCreees: resultat.fichesCreees,
      fichesCompletees: resultat.fichesCompletees,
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
  const batch = await db.importBatch.findUnique({ where: { id: batchId } });
  if (!batch) return reussite({ batchId });

  const refusDroit = exigerDroit(contexte, "creer", droitDImport(batch.objet));
  if (refusDroit) return refusDroit;

  if (batch.statut === "TERMINE") {
    return echec("Un import terminé ne peut pas être annulé.");
  }

  // Un import qui a échoué en cours de route a pu créer une partie des
  // contacts. Supprimer son lot effacerait leur provenance (`importBatchId`),
  // que le RGPD impose de pouvoir documenter : on le conserve donc.
  const fichesRattachees =
    (await db.contact.count({ where: { importBatchId: batchId } })) +
    (await db.candidat.count({ where: { importBatchId: batchId } }));
  if (fichesRattachees > 0) {
    return echec(
      "Cet import a déjà créé des fiches : sa trace est conservée pour documenter leur provenance.",
    );
  }

  await supprimerFichierDepose(cheminFichierImport(batchId, batch.nomFichier));
  await db.importBatch.delete({ where: { id: batchId } });
  return reussite({ batchId });
}
