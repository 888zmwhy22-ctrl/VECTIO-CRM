/**
 * =============================================================================
 *  Service — Documents des candidats
 * =============================================================================
 *  Dépôt, lecture, archivage. Le fichier va dans le stockage de documents
 *  (local ou SharePoint, voir src/lib/documents/stockage.ts) ; la base garde
 *  le rattachement, le type et l'identifiant opaque.
 *
 *  Un document ne se supprime pas : il s'archive, comme tout le reste. Seule
 *  l'anonymisation d'un candidat, décidée par un administrateur, efface les
 *  fichiers (voir `rgpd-candidats.ts`).
 *
 *  CONTRÔLE DU FORMAT : on ne croit ni l'extension seule, ni le type annoncé
 *  par le navigateur. On lit les premiers octets du fichier — la « signature »
 *  propre à chaque format. Un exécutable renommé en « cv.pdf » est refusé.
 * =============================================================================
 */

import { estDocumentRh } from "@/lib/referentiels";
import { refusDeContenu } from "@/lib/contenu-fichier";
import { fonctionActive } from "@/lib/interrupteurs";
import { peutVoirLeDossierDuConsultant } from "@/lib/services/competences";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { z } from "zod";
import { db } from "@/lib/db";
import { refusDepotSansSharePoint, stockageDocuments } from "@/lib/documents/stockage";
import { TYPES_DOCUMENT, valeursAutorisees, type TypeDocument } from "@/lib/referentiels";
import { nomComplet } from "@/lib/utils";
import {
  echec,
  echecEtat,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { changerArchivage } from "@/lib/services/archivage";
import { exigerDroit } from "@/lib/services/droits";
import { journaliserCreation, tracerTelechargement } from "@/lib/services/journal";
import { perimetreDe } from "@/lib/services/perimetre";
import { MISSION_PARENTE, MISSIONS_QUI_OCCUPENT, refusSurDocument } from "@/lib/services/visibilite";
import type { Document, Prisma } from "@/generated/prisma/client";

/** Un CV dépasse rarement 2 Mo ; 10 laisse passer un scan de titre de séjour. */
export const TAILLE_MAX_DOCUMENT = 10 * 1024 * 1024;

type Format = { mime: string; signature: number[] };

/** Formats acceptés, et les premiers octets qui les identifient. */
const FORMATS: Record<string, Format> = {
  ".pdf": { mime: "application/pdf", signature: [0x25, 0x50, 0x44, 0x46] }, // %PDF
  ".docx": {
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    signature: [0x50, 0x4b], // archive ZIP
  },
  ".odt": { mime: "application/vnd.oasis.opendocument.text", signature: [0x50, 0x4b] },
  ".doc": { mime: "application/msword", signature: [0xd0, 0xcf, 0x11, 0xe0] },
  ".jpg": { mime: "image/jpeg", signature: [0xff, 0xd8, 0xff] },
  ".jpeg": { mime: "image/jpeg", signature: [0xff, 0xd8, 0xff] },
  ".png": { mime: "image/png", signature: [0x89, 0x50, 0x4e, 0x47] },
};

export const EXTENSIONS_DOCUMENT = Object.keys(FORMATS);

export type FichierRecu = {
  nom: string;
  tailleOctets: number;
  contenu: ArrayBuffer | Uint8Array;
};

const schemaDepot = z.object({
  candidatId: z.string().trim().min(1),
  type: z.enum(valeursAutorisees(TYPES_DOCUMENT)),
  /**
   * Mission concernée, pour un ordre de mission ou un avenant. Le document
   * reste rattaché au CANDIDAT — il vit dans son dossier, et l'anonymisation
   * RGPD l'efface donc sans connaître les missions. `missionId` n'ajoute
   * qu'un classement.
   */
  missionId: z.preprocess(
    (valeur) => (valeur === undefined || valeur === null || valeur === "" ? null : valeur),
    z.string().trim().min(1).nullable(),
  ),
});

function signatureCorrespond(octets: Uint8Array, signature: number[]): boolean {
  return signature.every((octet, index) => octets[index] === octet);
}

/** Un fichier dont la taille, l'extension et le contenu ont été contrôlés. */
export type FichierVerifie = {
  nom: string;
  tailleOctets: number;
  extension: string;
  mime: string;
  contenu: Uint8Array;
};

/**
 * Les contrôles d'un fichier reçu, écrits UNE fois : le dépôt d'un document
 * et le sourcing éclair (lot 10e) les appellent tous deux. Rien n'est écrit.
 */
export function verifierFichierDocument(fichier: FichierRecu): ResultatService<FichierVerifie> {
  // Lot 3b (I8) : avant même de lire le fichier. Tous les chemins de dépôt
  // passent par cette vérification, sans rien écrire avant elle.
  const fermeture = refusDepotSansSharePoint();
  if (fermeture) return echecEtat(fermeture);
  if (fichier.tailleOctets === 0) return echec("Aucun fichier sélectionné.");
  if (fichier.tailleOctets > TAILLE_MAX_DOCUMENT) return echec("Le fichier dépasse 10 Mo.");

  const extension = path.extname(fichier.nom).toLowerCase();
  const format = FORMATS[extension];
  if (!format) {
    return echec(`Format non accepté. Formats possibles : ${EXTENSIONS_DOCUMENT.join(", ")}.`);
  }

  const contenu = fichier.contenu instanceof Uint8Array ? fichier.contenu : new Uint8Array(fichier.contenu);
  if (!signatureCorrespond(contenu, format.signature)) {
    return echec(`Ce fichier n'est pas un vrai « ${extension} » : son contenu ne correspond pas à son extension.`);
  }
  // Audit I4 : ni macros, ni script PDF, ni programme caché (`contenu-fichier.ts`).
  const refusContenu = fonctionActive("CONTROLE_CONTENU_FICHIERS") ? refusDeContenu(extension, contenu) : null;
  if (refusContenu) return echec(refusContenu);

  return reussite({
    nom: path.basename(fichier.nom),
    tailleOctets: fichier.tailleOctets,
    extension,
    mime: format.mime,
    contenu,
  });
}

/**
 * Range le fichier dans le dossier du candidat, AVANT toute écriture en base,
 * et rend la clé de stockage. Si la transaction qui suit échoue, l'appelant
 * l'efface (`stockageDocuments().effacer`) : rien ne reste orphelin.
 */
export async function rangerFichierCandidat(
  candidat: { id: string; prenom: string; nom: string },
  documentId: string,
  fichier: FichierVerifie,
): Promise<string> {
  return stockageDocuments().deposer({
    candidatId: candidat.id,
    documentId,
    extension: fichier.extension,
    nomDossier: `${candidat.nom.toUpperCase()} ${candidat.prenom}`,
    nomFichier: fichier.nom,
    typeMime: fichier.mime,
    contenu: fichier.contenu,
  });
}

/** La ligne du document et son journal, dans la transaction de l'appelant. */
export async function ecrireDocument(
  transaction: Prisma.TransactionClient,
  donnees: {
    documentId: string;
    candidatId: string;
    missionId: string | null;
    /** Lot « Documents de mission » : le besoin d'une PTC générée. */
    besoinId?: string | null;
    /** La version du modèle d'un document GÉNÉRÉ ; absente pour un dépôt. */
    modeleVersionId?: string | null;
    type: string;
    fichier: FichierVerifie;
    cleStockage: string;
  },
  contexte: Contexte,
): Promise<Document> {
  const cree = await transaction.document.create({
    data: {
      id: donnees.documentId,
      candidatId: donnees.candidatId,
      missionId: donnees.missionId,
      besoinId: donnees.besoinId ?? null,
      modeleVersionId: donnees.modeleVersionId ?? null,
      type: donnees.type,
      // Le nom d'origine est gardé pour l'affichage et le téléchargement ;
      // il ne sert jamais à construire un chemin.
      nomFichier: donnees.fichier.nom.slice(0, 200),
      // Le type déduit du contenu, pas celui annoncé par le navigateur.
      typeMime: donnees.fichier.mime,
      tailleOctets: donnees.fichier.tailleOctets,
      cleStockage: donnees.cleStockage,
      deposeParId: contexte.utilisateurId,
    },
  });
  await journaliserCreation(transaction, "DOCUMENT", cree.id, contexte);
  return cree;
}

/**
 * Retire un fichier que l'on VIENT de ranger, quand l'écriture en base qui
 * devait l'accompagner a échoué : un orphelin que personne n'a jamais vu.
 * C'est la seule exception à la règle 16 hors de l'anonymisation, et elle
 * vit ici, dans un seul fichier, pour que le test d'architecture la voie.
 */
export async function retirerFichierOrphelin(cleStockage: string): Promise<void> {
  await stockageDocuments().effacer(cleStockage).catch(() => undefined);
}

/** Un identifiant de document, généré AVANT le dépôt : le fichier le porte. */
export function nouvelIdentifiantDocument(): string {
  return randomUUID().replaceAll("-", "");
}

export async function deposerDocument(
  entree: unknown,
  fichier: FichierRecu,
  contexte: Contexte,
): Promise<ResultatService<Document>> {
  const analyse = schemaDepot.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refusDroit = exigerDroit(contexte, "creer", "DOCUMENT");
  if (refusDroit) return refusDroit;
  // Q3b : un bilan signé ou un compte rendu d'entretien ne passe que par le
  // dossier RH, qui vérifie la ligne hiérarchique.
  if (estDocumentRh(analyse.data.type)) return echec("Ce document se dépose depuis le dossier « Bilans et entretiens ».");

  const verifie = verifierFichierDocument(fichier);
  if (!verifie.succes) return verifie;

  const candidat = await db.candidat.findUnique({
    where: { id: analyse.data.candidatId },
    select: { id: true, prenom: true, nom: true, archiveLe: true, anonymiseLe: true },
  });
  if (!candidat) return echecIntrouvable("Ce candidat n'existe plus.");
  if (candidat.anonymiseLe) return echec("Ce candidat a été anonymisé : on ne lui joint plus de document.");
  if (candidat.archiveLe) return echec("Ce candidat est archivé : restaurez-le avant de lui joindre un document.");

  // Un ordre de mission rattaché à la mission d'un AUTRE consultant passerait
  // inaperçu à l'écran, et validerait un D+ qui ne doit pas l'être.
  if (analyse.data.missionId) {
    const mission = await db.mission.findUnique({
      where: { id: analyse.data.missionId },
      select: { candidatId: true, archiveLe: true },
    });
    if (!mission) return echecIntrouvable("Cette mission n'existe plus.");
    if (mission.archiveLe) return echec("Cette mission est archivée : restaurez-la d'abord.");
    if (mission.candidatId !== candidat.id) {
      return echec("Cette mission concerne un autre consultant.");
    }
  }

  // Le fichier part d'abord dans le stockage, sous un identifiant généré ici :
  // si l'écriture en base échoue ensuite, on l'efface, et rien ne reste orphelin.
  const documentId = nouvelIdentifiantDocument();
  const cleStockage = await rangerFichierCandidat(candidat, documentId, verifie.donnees);

  try {
    const document = await db.$transaction((transaction) =>
      ecrireDocument(
        transaction,
        {
          documentId,
          candidatId: candidat.id,
          missionId: analyse.data.missionId,
          type: analyse.data.type,
          fichier: verifie.donnees,
          cleStockage,
        },
        contexte,
      ),
    );
    return reussite(document);
  } catch (erreur) {
    await retirerFichierOrphelin(cleStockage);
    throw erreur;
  }
}

export type ContenuDocument = { nomFichier: string; typeMime: string; contenu: Uint8Array };

/**
 * Les pièces dont chaque téléchargement laisse une ligne au journal : elles
 * disent la situation administrative ou la rémunération d'une personne. Un CV
 * ne s'y trouve pas — il circule par nature, et tracer chaque ouverture
 * noierait les lignes qui comptent.
 */
export const TYPES_TELECHARGEMENT_TRACE: readonly TypeDocument[] = ["CONTRAT", "TITRE_SEJOUR", "BILAN_SIGNE", "ENTRETIEN_PARCOURS_SIGNE"];

/** Le même message pour « n'existe pas » et « pas pour vous » (règle 10). */
const DOCUMENT_INTROUVABLE = "Ce document n'existe plus.";

/**
 * Le contenu d'un document, pour qui voit sa fiche PARENTE — et pour personne
 * d'autre (`refusSurDocument`, la même règle que la fiche).
 *
 * UN REFUS SE DIT COMME UNE ABSENCE : répondre « pas dans votre périmètre »
 * confirmerait qu'un identifiant désigne bien un dossier, et à qui il
 * appartient. Seule une pièce effacée par l'anonymisation le dit, et
 * seulement à qui voit la fiche.
 */
export async function lireDocument(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<ContenuDocument>> {
  const [document, perimetre] = await Promise.all([
    db.document.findUnique({
      where: { id },
      include: {
        mission: MISSION_PARENTE,
        candidat: { select: { statut: true, proprietaireId: true, missions: MISSIONS_QUI_OCCUPENT } },
      },
    }),
    perimetreDe(contexte),
  ]);
  if (!document) return echecIntrouvable(DOCUMENT_INTROUVABLE);
  if (refusSurDocument(contexte, perimetre, document)) return echecIntrouvable(DOCUMENT_INTROUVABLE);
  // Q3b : une pièce RH se lit comme le dossier RH — la ligne et les RH —, pas
  // comme la fiche, qu'un consultant au vivier ouvre à tous.
  if (estDocumentRh(document.type) && !(await peutVoirLeDossierDuConsultant(document.candidatId, contexte))) {
    return echecIntrouvable(DOCUMENT_INTROUVABLE);
  }
  if (document.fichierEffaceLe) {
    return echec("Ce document a été effacé lors de l'anonymisation du candidat.");
  }

  const contenu = await stockageDocuments()
    .lire(document.cleStockage)
    .catch((erreur: unknown) => {
      // Un fichier absent du stockage est une panne d'exploitation, pas une
      // réponse à donner : elle part au journal du serveur, la personne lit
      // « introuvable ».
      console.error("Document illisible dans le stockage", document.id, erreur);
      return null;
    });
  if (!contenu) return echecIntrouvable(DOCUMENT_INTROUVABLE);

  if ((TYPES_TELECHARGEMENT_TRACE as readonly string[]).includes(document.type)) {
    await tracerTelechargement(document.id, contexte);
  }

  return reussite({ nomFichier: document.nomFichier, typeMime: document.typeMime, contenu });
}

export async function archiverDocument(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<Document>> {
  return changerArchivage(
    "archiver",
    "DOCUMENT",
    {
      lire: () => db.document.findUnique({ where: { id } }),
      ecrire: (client, data) => client.document.update({ where: { id }, data }),
    },
    contexte,
    "Ce document n'existe plus.",
  );
}

export async function restaurerDocument(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<Document>> {
  return changerArchivage(
    "restaurer",
    "DOCUMENT",
    {
      lire: () => db.document.findUnique({ where: { id } }),
      ecrire: (client, data) => client.document.update({ where: { id }, data }),
    },
    contexte,
    "Ce document n'existe plus.",
  );
}

/** Nom affiché du dossier d'un candidat, partagé avec l'anonymisation. */
export function nomDossierCandidat(candidat: { prenom: string; nom: string }): string {
  return `${candidat.nom.toUpperCase()} ${candidat.prenom}`;
}

/** Libellé lisible d'un candidat pour les messages. */
export function libelleCandidat(candidat: { prenom: string; nom: string }): string {
  return nomComplet(candidat.prenom, candidat.nom);
}
