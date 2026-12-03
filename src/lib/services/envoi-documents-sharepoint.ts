/**
 * =============================================================================
 *  Service — Envoi des documents vers SharePoint (jour J, lot 3b)
 * =============================================================================
 *  La base réelle du Mac est restaurée en production avec ses fiches Document,
 *  qui pointent encore vers des fichiers locaux (`candidat/document.pdf`).
 *  Ces fichiers sont déposés sur le disque de l'application
 *  (`/home/documents-candidats`), puis ce service les envoie, un par un, dans
 *  le dossier SharePoint de leur candidat, et remplace la clé en base par
 *  l'identifiant SharePoint. Marche à suivre : `docs/EXPLOITATION.md`,
 *  section 3, étape 8.
 *
 *  POURQUOI DANS L'APPLICATION, ET PAS DEPUIS LE MAC (décision du
 *  propriétaire, 05/11/2026) : SharePoint n'ouvre son site qu'à l'identité
 *  managée de l'application. L'envoi passe donc par le code qui servira tous
 *  les jours, sans secret ni permission Microsoft de plus.
 *
 *  TROIS PROMESSES, et l'écran les montre :
 *    · CONTRÔLE AVANT — chaque fiche avec fichier retrouve son fichier, à la
 *      bonne taille. Un fichier absent ou tronqué n'est PAS envoyé : il est
 *      nommé, et la clé de sa fiche reste locale, donc visible au contrôle
 *      après.
 *    · REPRENABLE — une fiche dont la clé n'a plus la forme locale est déjà
 *      partie : relancer n'envoie que ce qui manque. L'envoi se fait par lots,
 *      parce qu'une requête web d'App Service est coupée au bout de quelques
 *      minutes ; on clique jusqu'à ce qu'il ne reste rien.
 *    · CONTRÔLE APRÈS — autant de fichiers dans SharePoint que de fiches, plus
 *      aucune clé locale, chaque fichier dans le dossier de SON candidat et à
 *      la taille de sa fiche. Le transfert n'est fini que si tout est vrai.
 *
 *  CE QUE L'ON NE FAIT PAS : effacer. Le fichier local reste sur le disque
 *  (la sauvegarde du Mac le garde aussi), et un fichier déposé deux fois dans
 *  SharePoint — envoi interrompu entre le dépôt et l'écriture en base — n'est
 *  pas retiré par le code : le contrôle après le trahit par le compte, et une
 *  personne le retire à la main (règle 16 : seule l'anonymisation efface).
 *
 *  `cleStockage` est un champ TECHNIQUE (jamais affiché, hors du journal) :
 *  le changer n'écrit donc aucune ligne d'historique. La preuve de l'envoi,
 *  c'est le contrôle après.
 * =============================================================================
 */

import path from "node:path";
import { db } from "@/lib/db";
import type { StockagesDuTransfert } from "@/lib/documents/stockage";
import { estCleLocale } from "@/lib/documents/stockage-local";
import { estDossierDuCandidat } from "@/lib/documents/stockage-sharepoint";
import { libellePermission } from "@/lib/permissions";
import {
  echecEtat,
  echecDroit,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { aLaPermission, exigerPermission } from "@/lib/services/droits";
import { journaliserModification } from "@/lib/services/journal";
import { libelleCandidat, nomDossierCandidat } from "@/lib/services/documents";

/**
 * Documents envoyés par clic. Un CV pèse rarement plus de 2 Mo : vingt-cinq
 * envois tiennent largement sous la coupure d'une requête d'App Service.
 */
export const LOT_ENVOI = 25;

/** Un document qui ne passe pas un contrôle, nommé pour qu'on le retrouve. */
export type AnomalieDocument = {
  documentId: string;
  candidat: string;
  nomFichier: string;
  probleme: string;
};

export type ControleAvant = {
  /** Fiches dont le fichier existe (tout sauf les effacés par l'anonymisation). */
  fiches: number;
  /** Parmi elles, celles qui pointent encore vers le disque local. */
  clesLocales: number;
  /** Fichiers locaux retrouvés, à la taille de leur fiche. */
  presents: number;
  /** Déjà dans SharePoint (envoi commencé ou documents déposés depuis). */
  dejaEnvoyes: number;
  anomalies: AnomalieDocument[];
};

export type BilanEnvoi = {
  envoyes: number;
  /** Clés locales encore à envoyer, anomalies comprises. */
  restants: number;
  anomalies: AnomalieDocument[];
};

export type ControleApres = {
  fiches: number;
  fichiersSharePoint: number;
  clesLocales: number;
  /** Fichiers trouvés dans le dossier de leur candidat, à la bonne taille. */
  bienRanges: number;
  anomalies: AnomalieDocument[];
  /** Tout est vrai : le transfert est fini. */
  conforme: boolean;
};

/**
 * Lire n'écrit rien : on se contente de la permission, sans passer par
 * `exigerPermission`, qui refuse tout en mode « voir comme ».
 */
function refusLecture(contexte: Contexte) {
  if (aLaPermission(contexte, "ENVOYER_DOCUMENTS_SHAREPOINT")) return null;
  return echecDroit(
    `Votre habilitation (${contexte.habilitation.nom}) ne porte pas « ${libellePermission("ENVOYER_DOCUMENTS_SHAREPOINT")} ».`,
  );
}

/**
 * SharePoint n'est pas branché : il n'y a nulle part où envoyer, ni rien à
 * contrôler. Un code `ETAT` (409), parce que ce n'est pas un droit qui manque
 * mais une étape de la mise en service (étape 7 bis).
 */
const SANS_SHAREPOINT =
  "SharePoint n'est pas branché sur cette application : faites d'abord l'étape 7 bis de docs/EXPLOITATION.md.";

/**
 * Toutes les fiches qui ont un fichier, ARCHIVÉES COMPRISES — à la différence
 * de toute autre lecture (règle 8) : archiver une fiche ne retire pas son
 * fichier, et un contrat archivé qui ne partirait pas serait perdu le jour où
 * on le restaure. Seule l'anonymisation retire un fichier (`fichierEffaceLe`).
 */
function documentsAvecFichier() {
  return db.document.findMany({
    where: { fichierEffaceLe: null },
    orderBy: { creeLe: "asc" },
    select: {
      id: true,
      candidatId: true,
      nomFichier: true,
      typeMime: true,
      tailleOctets: true,
      cleStockage: true,
      cheminClassement: true,
      compteId: true,
      utilisateurId: true,
      candidat: { select: { prenom: true, nom: true } },
    },
  });
}

type DocumentATransferer = Awaited<ReturnType<typeof documentsAvecFichier>>[number];

/**
 * Le dossier attendu d'un fichier : celui de son candidat, comme avant le
 * lot 11b. Un document SANS candidat (contrat client, annexe variable) n'a que
 * son chemin de classement, dont le dernier dossier est la référence de sa
 * fiche (« E-0012 »).
 */
function bienRange(dossier: string, document: Pick<DocumentATransferer, "cheminClassement" | "candidatId">): boolean {
  if (document.candidatId) return estDossierDuCandidat(dossier, document.candidatId);
  const dernier = document.cheminClassement?.split("/").filter(Boolean).at(-1);
  return dernier !== undefined && dossier === dernier;
}

function anomalie(document: DocumentATransferer, probleme: string): AnomalieDocument {
  return {
    documentId: document.id,
    // Lot 11b : un contrat client, une annexe variable n'ont pas de candidat.
    candidat: document.candidat ? libelleCandidat(document.candidat) : "—",
    nomFichier: document.nomFichier,
    probleme,
  };
}

/**
 * Le fichier local d'une fiche, s'il est là et entier. Une taille différente
 * de celle de la fiche est un fichier tronqué ou remplacé : l'envoyer
 * installerait dans SharePoint un document qu'on croirait bon.
 */
async function lireFichierLocal(
  stockages: StockagesDuTransfert,
  document: DocumentATransferer,
): Promise<{ contenu: Uint8Array } | { probleme: string }> {
  let contenu: Uint8Array;
  try {
    contenu = await stockages.source.lire(document.cleStockage);
  } catch {
    return { probleme: "Fichier absent du disque de l'application" };
  }
  if (contenu.byteLength !== document.tailleOctets) {
    return {
      probleme: `Taille différente : ${contenu.byteLength} octets sur le disque, ${document.tailleOctets} sur la fiche`,
    };
  }
  return { contenu };
}

export async function controlerAvantEnvoi(
  contexte: Contexte,
  stockages: StockagesDuTransfert | null,
): Promise<ResultatService<ControleAvant>> {
  const refus = refusLecture(contexte);
  if (refus) return refus;
  if (!stockages) return echecEtat(SANS_SHAREPOINT);

  const documents = await documentsAvecFichier();
  const anomalies: AnomalieDocument[] = [];
  let clesLocales = 0;
  let presents = 0;

  for (const document of documents) {
    if (!estCleLocale(document.cleStockage)) continue;
    clesLocales += 1;
    const lecture = await lireFichierLocal(stockages, document);
    if ("probleme" in lecture) anomalies.push(anomalie(document, lecture.probleme));
    else presents += 1;
  }

  return reussite({
    fiches: documents.length,
    clesLocales,
    presents,
    dejaEnvoyes: documents.length - clesLocales,
    anomalies,
  });
}

export async function envoyerDocumentsVersSharePoint(
  contexte: Contexte,
  stockages: StockagesDuTransfert | null,
  lot: number = LOT_ENVOI,
): Promise<ResultatService<BilanEnvoi>> {
  const refus = exigerPermission(contexte, "ENVOYER_DOCUMENTS_SHAREPOINT");
  if (refus) return refus;
  if (!stockages) return echecEtat(SANS_SHAREPOINT);

  const aEnvoyer = (await documentsAvecFichier()).filter((document) =>
    estCleLocale(document.cleStockage),
  );
  const anomalies: AnomalieDocument[] = [];
  let envoyes = 0;

  for (const document of aEnvoyer) {
    if (envoyes >= lot) break;

    const lecture = await lireFichierLocal(stockages, document);
    if ("probleme" in lecture) {
      anomalies.push(anomalie(document, lecture.probleme));
      continue;
    }

    const nouvelleCle = await stockages.cible.deposer({
      candidatId: document.candidatId ?? document.compteId ?? document.utilisateurId ?? document.id,
      documentId: document.id,
      extension: path.extname(document.cleStockage),
      nomDossier: document.candidat ? nomDossierCandidat(document.candidat) : (document.cheminClassement ?? document.id),
      // Lot 11a : un document classé garde le chemin qu'il a reçu.
      chemin: document.cheminClassement,
      nomFichier: document.nomFichier,
      typeMime: document.typeMime,
      contenu: lecture.contenu,
    });

    await db.$transaction(async (transaction) => {
      // Relire la fiche COMPLÈTE avant d'écrire (règle 9), et n'écrire que si
      // sa clé est toujours celle qu'on a lue : deux clics simultanés ne
      // remplaceraient pas deux fois la même clé.
      const avant = await transaction.document.findUniqueOrThrow({ where: { id: document.id } });
      if (avant.cleStockage !== document.cleStockage) return;
      const apres = await transaction.document.update({
        where: { id: document.id },
        data: { cleStockage: nouvelleCle },
      });
      await journaliserModification(transaction, "DOCUMENT", document.id, avant, apres, contexte);
    });
    envoyes += 1;
  }

  const restants = await db.document.findMany({
    where: { fichierEffaceLe: null },
    select: { cleStockage: true },
  });
  return reussite({
    envoyes,
    restants: restants.filter((document) => estCleLocale(document.cleStockage)).length,
    anomalies,
  });
}

export async function controlerApresEnvoi(
  contexte: Contexte,
  stockages: StockagesDuTransfert | null,
): Promise<ResultatService<ControleApres>> {
  const refus = refusLecture(contexte);
  if (refus) return refus;
  if (!stockages) return echecEtat(SANS_SHAREPOINT);

  const documents = await documentsAvecFichier();
  const anomalies: AnomalieDocument[] = [];
  let clesLocales = 0;
  let bienRanges = 0;

  for (const document of documents) {
    if (estCleLocale(document.cleStockage)) {
      clesLocales += 1;
      anomalies.push(anomalie(document, "Pas encore envoyé : la fiche pointe vers le disque local"));
      continue;
    }

    const fichier = await stockages.inventaire.decrire(document.cleStockage);
    if (!fichier) {
      anomalies.push(anomalie(document, "Introuvable dans SharePoint"));
    } else if (!fichier.dossier || !bienRange(fichier.dossier, document)) {
      anomalies.push(
        anomalie(
          document,
          fichier.dossier
            ? `Rangé dans le dossier d'un autre candidat (« ${fichier.dossier} »)`
            : "Rangé hors des dossiers de candidats",
        ),
      );
    } else if (fichier.taille !== document.tailleOctets) {
      anomalies.push(
        anomalie(
          document,
          `Taille différente : ${fichier.taille} octets dans SharePoint, ${document.tailleOctets} sur la fiche`,
        ),
      );
    } else {
      bienRanges += 1;
    }
  }

  const fichiersSharePoint = await stockages.inventaire.compterFichiers();

  return reussite({
    fiches: documents.length,
    fichiersSharePoint,
    clesLocales,
    bienRanges,
    anomalies,
    conforme:
      anomalies.length === 0 &&
      clesLocales === 0 &&
      bienRanges === documents.length &&
      fichiersSharePoint === documents.length,
  });
}
