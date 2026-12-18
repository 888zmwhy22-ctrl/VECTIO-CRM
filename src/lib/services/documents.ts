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

import { estDocumentRh, statutALaNaissance } from "@/lib/referentiels";
import { cleJour } from "@/lib/periodes";
import { classerDocument, PREFIXES_REFERENCE, referenceCandidat, referenceDeFiche, type Classement } from "@/lib/plan-classement";
import { lireReglesDeRangement } from "@/lib/services/plan-classement";
import { societesPorteusesDe } from "@/lib/services/societes";
import { refusDeContenu } from "@/lib/contenu-fichier";
import { createHash, randomUUID } from "node:crypto";
import path from "node:path";
import { z } from "zod";
import { db } from "@/lib/db";
import { refusDepotSansSharePoint, stockageDocuments } from "@/lib/documents/stockage";
import { lireTexteCv } from "@/lib/cv/lecture";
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
import { exigerDroitSurFiche, perimetreDe } from "@/lib/services/perimetre";
import { MISSIONS_QUI_OCCUPENT, refusSurPersonne } from "@/lib/services/visibilite";
import { PARENTS_DU_DOCUMENT, voitLeDocument } from "@/lib/services/visibilite-documents";
import type { Document, Mission, Prisma } from "@/generated/prisma/client";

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
  const refusContenu = refusDeContenu(extension, contenu);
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
 * Ce qui décide où un fichier se range (lot 11a) : son type, et la fiche qui
 * donne sa société et nomme son dossier. Lot 11b : un document peut aussi
 * appartenir à un compte (contrat client) ou à un collaborateur (annexe
 * variable, matériel).
 */
export type Rangement = {
  type: string;
  missionId?: string | null;
  besoinId?: string | null;
  compteId?: string | null;
  utilisateurId?: string | null;
};

/**
 * Un fichier rangé : sa clé de stockage, et le classement qu'il a reçu — à
 * écrire sur le document. Pour un CV, son texte lu (lot « Recherche de
 * profils par l'IA ») : lu ICI, avant la transaction, parce qu'un PDF se lit
 * en quelques centaines de millisecondes qu'une transaction n'a pas à attendre.
 */
export type FichierRange = { cle: string; classement: Classement; texteCv?: string | null };

/**
 * Réserve la référence d'un candidat qui n'existe pas encore : son CV se
 * range AVANT la transaction qui le crée, et son dossier porte déjà sa
 * référence (« C-0142 », décision D4). Un numéro réservé puis abandonné
 * laisse un trou, comme toute séquence : c'est sans conséquence.
 */
export async function reserverNumeroCandidat(): Promise<number> {
  const [ligne] = await db.$queryRaw<{ numero: bigint }[]>`SELECT nextval('"candidats_numero_seq"') AS numero`;
  return Number(ligne.numero);
}

/**
 * LA FICHE QUI NOMME LE DOSSIER (D4, lot 11b) : la mission (« M-0031 »), le
 * compte (« E-0012 »), le collaborateur (« U-0007 »), le besoin (« B-0041 »),
 * sinon le candidat (« C-0142 »). Une pièce de mission se range sous la
 * mission — un contrat de sous-traitance, une attestation de vigilance, un
 * ordre de mission —, une PTF sous son besoin. Jamais un nom de personne.
 */
async function ficheDuRangement(
  numeroCandidat: number | null,
  rangement: Rangement,
): Promise<{ reference: string | null; entite: string | null }> {
  if (rangement.missionId) {
    const mission = await db.mission.findUnique({ where: { id: rangement.missionId }, select: { numero: true, entite: true } });
    if (mission) return { reference: referenceDeFiche(PREFIXES_REFERENCE.mission, mission.numero), entite: mission.entite };
  }
  if (rangement.compteId) {
    const compte = await db.compte.findUnique({ where: { id: rangement.compteId }, select: { numero: true, entite: true } });
    if (compte) return { reference: referenceDeFiche(PREFIXES_REFERENCE.compte, compte.numero), entite: compte.entite };
  }
  if (rangement.utilisateurId) {
    const utilisateur = await db.utilisateur.findUnique({ where: { id: rangement.utilisateurId }, select: { numero: true } });
    if (utilisateur) return { reference: referenceDeFiche(PREFIXES_REFERENCE.collaborateur, utilisateur.numero), entite: null };
  }
  if (rangement.besoinId) {
    const besoin = await db.besoin.findUnique({ where: { id: rangement.besoinId }, select: { numero: true, entite: true } });
    if (besoin) return { reference: referenceDeFiche(PREFIXES_REFERENCE.besoin, besoin.numero), entite: besoin.entite };
  }
  return { reference: numeroCandidat === null ? null : referenceCandidat(numeroCandidat), entite: null };
}

/**
 * Le classement d'un document qui va naître (lot 11a, ISO 9001, 7.5) : la
 * société de sa fiche, sinon celle de qui dépose ; le processus de son type ;
 * le chemin de la règle EN VIGUEUR. Interrupteur éteint : aucun classement.
 */
async function classementDuDepot(
  fiche: { reference: string | null; entite: string | null },
  rangement: Rangement,
  contexte: Contexte,
  maintenant: Date,
): Promise<Classement> {
  const jour = cleJour(maintenant);
  const regles = await lireReglesDeRangement(jour);
  let entite = fiche.entite;
  if (!entite) {
    const porteuses = await societesPorteusesDe(contexte);
    entite = porteuses.find((societe) => societe.code === contexte.entite)?.code ?? porteuses[0]?.code ?? null;
  }
  return classerDocument({
    type: rangement.type,
    entite,
    fiche: fiche.reference ?? "",
    jour,
    types: regles.types,
    regle: regles.regle,
  });
}

/**
 * Range le fichier, AVANT toute écriture en base, et rend sa clé de stockage
 * avec le classement reçu. Si la transaction qui suit échoue, l'appelant
 * l'efface (`retirerFichierOrphelin`) : rien ne reste orphelin.
 *
 * Le fichier se range sous le chemin de la règle en vigueur —
 * `{societe}/{processus}/{type}/{annee}/{fiche}` —, la fiche désignée par sa
 * RÉFÉRENCE, jamais par un nom (D4). Sans règle ou interrupteur éteint, il va
 * dans le dossier du candidat, comme avant.
 */
export async function rangerFichierCandidat(
  candidat: { id: string; prenom: string; nom: string; numero?: number },
  documentId: string,
  fichier: FichierVerifie,
  rangement: Rangement,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<FichierRange> {
  const numero =
    candidat.numero ??
    (await db.candidat.findUniqueOrThrow({ where: { id: candidat.id }, select: { numero: true } })).numero;
  const fiche = await ficheDuRangement(numero, rangement);
  const classement = await classementDuDepot(fiche, rangement, contexte, maintenant);
  const cle = await stockageDocuments().deposer({
    candidatId: candidat.id,
    documentId,
    extension: fichier.extension,
    nomDossier: `${candidat.nom.toUpperCase()} ${candidat.prenom}`,
    chemin: classement.chemin,
    nomFichier: fichier.nom,
    typeMime: fichier.mime,
    contenu: fichier.contenu,
  });
  return { cle, classement, texteCv: rangement.type === "CV" ? await texteDuCv(fichier) : null };
}

/**
 * Le texte d'un CV, pour la recherche de profils. Chaîne vide quand il ne se
 * lit pas (scanné, format inconnu) : « lu, rien à en tirer », que la reprise
 * des CV déjà déposés ne retentera pas. La lecture est celle du CRM
 * (`src/lib/cv/`), sans IA ni réseau.
 */
export async function texteDuCv(fichier: { contenu: Uint8Array; extension: string }): Promise<string> {
  const { issue, texte } = await lireTexteCv(fichier.contenu, fichier.extension);
  return issue === "LU" ? texte.slice(0, TEXTE_CV_MAX) : "";
}

/** Au-delà, un CV n'apprend plus rien à la recherche : on garde le début. */
export const TEXTE_CV_MAX = 40_000;

/**
 * Lot 11b : range le fichier d'un document SANS candidat — un contrat client
 * (compte), une annexe variable (collaborateur). Faute de classement
 * (interrupteur éteint), le dossier est la référence de la fiche : jamais un
 * nom (D4).
 */
export async function rangerFichierDeFiche(
  rangement: Rangement & ({ compteId: string } | { utilisateurId: string }),
  documentId: string,
  fichier: FichierVerifie,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<FichierRange> {
  const fiche = await ficheDuRangement(null, rangement);
  if (!fiche.reference) throw new Error("Fiche de rangement introuvable.");
  const classement = await classementDuDepot(fiche, rangement, contexte, maintenant);
  const cle = await stockageDocuments().deposer({
    candidatId: (rangement.compteId ?? rangement.utilisateurId)!,
    documentId,
    extension: fichier.extension,
    nomDossier: fiche.reference,
    chemin: classement.chemin ?? fiche.reference,
    nomFichier: fichier.nom,
    typeMime: fichier.mime,
    contenu: fichier.contenu,
  });
  return { cle, classement };
}

/**
 * L'empreinte SHA-256 d'un fichier, en hexadécimal (18/12/2026) : un même CV
 * ré-importé, même renommé, retrouve sa fiche (`services/import-cv.ts`).
 */
export function empreinteDuContenu(contenu: Uint8Array): string {
  return createHash("sha256").update(contenu).digest("hex");
}

/** La ligne du document et son journal, dans la transaction de l'appelant. */
export async function ecrireDocument(
  transaction: Prisma.TransactionClient,
  donnees: {
    documentId: string;
    /** Lot 11b : `null` pour un document de compte ou de collaborateur seul. */
    candidatId: string | null;
    missionId: string | null;
    compteId?: string | null;
    utilisateurId?: string | null;
    /** Lot 11b : la pièce signée garde le lien vers son brouillon. */
    brouillonId?: string | null;
    /** Lot 11b : la date que porte la pièce (attestation, Kbis). */
    datePiece?: Date | null;
    /** Lot 11b : l'échéance d'un contrat client. */
    echeanceLe?: Date | null;
    /** Lot « Documents de mission » : le besoin d'une PTC générée. */
    besoinId?: string | null;
    /** La version du modèle d'un document GÉNÉRÉ ; absente pour un dépôt. */
    modeleVersionId?: string | null;
    type: string;
    fichier: FichierVerifie;
    /** Ce que `rangerFichierCandidat` a rendu : la clé et le classement reçu. */
    range: FichierRange;
  },
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<Document> {
  const genere = Boolean(donnees.modeleVersionId);
  const classe = Boolean(donnees.range.classement.chemin || donnees.range.classement.entite || donnees.brouillonId);
  const statut = classe ? statutALaNaissance(donnees.type, genere) : null;
  const cree = await transaction.document.create({
    data: {
      id: donnees.documentId,
      candidatId: donnees.candidatId,
      missionId: donnees.missionId,
      besoinId: donnees.besoinId ?? null,
      compteId: donnees.compteId ?? null,
      utilisateurId: donnees.utilisateurId ?? null,
      brouillonId: donnees.brouillonId ?? null,
      datePiece: donnees.datePiece ?? null,
      echeanceLe: donnees.echeanceLe ?? null,
      modeleVersionId: donnees.modeleVersionId ?? null,
      type: donnees.type,
      // Le nom d'origine est gardé pour l'affichage et le téléchargement ;
      // il ne sert jamais à construire un chemin.
      nomFichier: donnees.fichier.nom.slice(0, 200),
      // Le type déduit du contenu, pas celui annoncé par le navigateur.
      typeMime: donnees.fichier.mime,
      tailleOctets: donnees.fichier.tailleOctets,
      cleStockage: donnees.range.cle,
      deposeParId: contexte.utilisateurId,
      // Lot 11a : le classement reçu au rangement, écrit une fois pour toutes.
      entite: donnees.range.classement.entite,
      processusCode: donnees.range.classement.processusCode,
      cheminClassement: donnees.range.classement.chemin,
      statut,
      signeLe: statut === "SIGNE" ? maintenant : null,
      texteCv: donnees.range.texteCv ?? null,
      // Import CV robuste : retrouver la fiche d'un même fichier ré-importé.
      empreinteContenu: empreinteDuContenu(donnees.fichier.contenu),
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
    select: {
      id: true,
      prenom: true,
      nom: true,
      statut: true,
      archiveLe: true,
      anonymiseLe: true,
      proprietaireId: true,
      missions: MISSIONS_QUI_OCCUPENT,
    },
  });
  if (!candidat) return echecIntrouvable("Ce candidat n'existe plus.");
  if (candidat.anonymiseLe) return echec("Ce candidat a été anonymisé : on ne lui joint plus de document.");
  if (candidat.archiveLe) return echec("Ce candidat est archivé : restaurez-le avant de lui joindre un document.");

  // Un ordre de mission rattaché à la mission d'un AUTRE consultant passerait
  // inaperçu à l'écran, et validerait un D+ qui ne doit pas l'être. La fiche
  // est relue EN ENTIER : c'est elle que juge le périmètre (société, porteur).
  let mission: Mission | null = null;
  if (analyse.data.missionId) {
    mission = await db.mission.findUnique({ where: { id: analyse.data.missionId } });
    if (!mission) return echecIntrouvable("Cette mission n'existe plus.");
    if (mission.archiveLe) return echec("Cette mission est archivée : restaurez-la d'abord.");
    if (mission.candidatId !== candidat.id) {
      return echec("Cette mission concerne un autre consultant.");
    }
  }

  // QUI PEUT JOINDRE LA PIÈCE (règles 15, 17 et 37), décidé avant toute
  // écriture, fichier compris. Deux cas, et ils ne se ressemblent pas :
  //   - une pièce de MISSION (ordre de mission, contrat du D+) porte le client
  //     et souvent le prix : elle suit la MISSION — son porteur et sa ligne la
  //     déposent, même quand le consultant est suivi ailleurs (règle 37) ;
  //   - une pièce du CANDIDAT (CV, titre de séjour…) se dépose par QUICONQUE
  //     VOIT LA FICHE (décision de Louis du 10/12/2026) : même verdict que
  //     pour l'ouvrir (`refusSurPersonne`, la règle du vivier). Un candidat
  //     disponible, lisible de tous, reçoit le CV d'un collègue qui l'a
  //     retrouvé ; un consultant en mission hors périmètre reste refusé.
  // « Voir comme » est refusé en amont (`exigerDroit` → `exigerEcriture`).
  const refusFiche = mission
    ? await exigerDroitSurFiche(contexte, "modifier", "MISSION", mission)
    : refusSurPersonne(contexte, await perimetreDe(contexte), candidat);
  if (refusFiche) return refusFiche;

  // Le fichier part d'abord dans le stockage, sous un identifiant généré ici :
  // si l'écriture en base échoue ensuite, on l'efface, et rien ne reste orphelin.
  const documentId = nouvelIdentifiantDocument();
  const range = await rangerFichierCandidat(
    candidat,
    documentId,
    verifie.donnees,
    { type: analyse.data.type, missionId: analyse.data.missionId },
    contexte,
  );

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
          range,
        },
        contexte,
      ),
    );
    return reussite(document);
  } catch (erreur) {
    await retirerFichierOrphelin(range.cle);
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
      include: PARENTS_DU_DOCUMENT,
    }),
    perimetreDe(contexte),
  ]);
  if (!document) return echecIntrouvable(DOCUMENT_INTROUVABLE);
  // La fiche parente, et pour une pièce RH ou de collaborateur, la pyramide
  // et les RH (Q3b, lot 11b) — pas la fiche, qu'un consultant au vivier
  // ouvre à tous.
  if (!(await voitLeDocument(contexte, perimetre, document))) return echecIntrouvable(DOCUMENT_INTROUVABLE);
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
