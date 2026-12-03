/**
 * =============================================================================
 *  Service — La bibliothèque de modèles (lot 11a, ISO 9001, 7.5)
 * =============================================================================
 *  Tous les modèles du groupe, société par société, avec leur fiche ISO :
 *  code (« FOR-GRH-05 »), intitulé, processus, nature, version et indice de
 *  révision. Deux sortes de modèles y vivent :
 *
 *  - ceux qu'un MOTEUR remplit (PTF, ordre de mission, suivi, dossier de
 *    compétences — `documents-mission.ts`) : leurs versions se déposent par
 *    `deposerVersionModele`, comme avant ;
 *  - ceux de la SEULE bibliothèque (politique, procédure, formulaire à
 *    imprimer) : ils se consultent et se téléchargent, ne se génèrent nulle
 *    part. Leur `type` est « BIBLIOTHEQUE:<code> ».
 *
 *  QUI : tout le monde LIT la bibliothèque (la norme veut l'information
 *  documentée disponible là où elle sert) ; seul le COSMIC FOUNDER dépose,
 *  codifie et retire (`GERER_MODELES_DOCUMENTS`, décision D1). Un code qui ne
 *  suit pas la codification est un CONSEIL DE DIRECTION (lot 11c) : signalé
 *  à qui lit les conseils, jamais refusé.
 *
 *  RIEN NE SE SUPPRIME : un modèle se RETIRE (`retireLe`) et se rétablit ; un
 *  code posé ne change plus (règle 14). Tout se journalise (règle 9).
 * =============================================================================
 */

import path from "node:path";
import { z } from "zod";
import { db } from "@/lib/db";
import { cleJour } from "@/lib/periodes";
import { refusFonctionEteinte } from "@/lib/interrupteurs";
import { voitLesConseils } from "@/lib/conseils-direction";
import { codeSuitLaCodification, regleEnVigueur } from "@/lib/plan-classement";
import { typeModele } from "@/lib/documents-mission";
import { verifierFichierDocument, type FichierRecu } from "@/lib/services/documents";
import {
  echec,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { aLaPermission, exigerPermission } from "@/lib/services/droits";
import { journaliserCreation, journaliserModification } from "@/lib/services/journal";

const PREFIXE_BIBLIOTHEQUE = "BIBLIOTHEQUE:";

/** Ce qu'un modèle de la seule bibliothèque peut être : un document à lire ou à remplir à la main. */
const MIMES_BIBLIOTHEQUE: Record<string, string> = {
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".pdf": "application/pdf",
};

export function estModeleDeBibliotheque(type: string): boolean {
  return type.startsWith(PREFIXE_BIBLIOTHEQUE);
}

function mimeDe(nomFichier: string): string {
  return MIMES_BIBLIOTHEQUE[path.extname(nomFichier).toLowerCase()] ?? "application/octet-stream";
}

export type VersionDeBibliotheque = {
  id: string;
  numero: number;
  indiceIso: string | null;
  nomFichier: string;
  deposeLe: Date;
};

export type ModeleDeBibliotheque = {
  id: string;
  /** PTF, ordre de mission… ; `null` pour un modèle de la seule bibliothèque. */
  moteur: string | null;
  code: string | null;
  intitule: string;
  processusCode: string | null;
  natureCode: string | null;
  societe: { code: string; nom: string };
  retireLe: Date | null;
  enVigueur: VersionDeBibliotheque | null;
  /** Toutes les versions : pour qui gère la bibliothèque seulement. */
  versions: VersionDeBibliotheque[] | null;
  /**
   * Ce que le code ne respecte pas (codification) : un CONSEIL DE DIRECTION,
   * `null` pour qui ne les lit pas.
   */
  conseils: string[] | null;
};

export type Bibliotheque = {
  modeles: ModeleDeBibliotheque[];
  peutGerer: boolean;
  gabaritCode: string | null;
};

/** La bibliothèque : tout le monde la lit ; les modèles retirés et l'historique, seul qui la gère. */
export async function lireBibliotheque(contexte: Contexte, maintenant: Date = new Date()): Promise<ResultatService<Bibliotheque>> {
  const eteinte = refusFonctionEteinte("BIBLIOTHEQUE_DOCUMENTAIRE");
  if (eteinte) return eteinte;
  if (!contexte.utilisateurId) return echecIntrouvable("La bibliothèque se lit une fois connecté.");
  const peutGerer = aLaPermission(contexte, "GERER_MODELES_DOCUMENTS");
  const conseils = voitLesConseils(contexte);

  const [modeles, regles] = await Promise.all([
    db.modeleDocument.findMany({
      where: peutGerer ? {} : { retireLe: null },
      orderBy: [{ entite: "asc" }, { code: "asc" }, { creeLe: "asc" }],
      include: {
        societe: { select: { code: true, nom: true } },
        versions: { orderBy: { numero: "desc" }, select: { id: true, numero: true, indiceIso: true, nomFichier: true, creeLe: true } },
      },
    }),
    db.regleClassement.findMany({ select: { dateEffet: true, gabaritCode: true } }),
  ]);
  const gabaritCode = regleEnVigueur(regles, cleJour(maintenant))?.gabaritCode ?? null;

  const liste: ModeleDeBibliotheque[] = modeles
    // Un modèle sans aucune version n'a rien à montrer : c'est une case vide de l'écran des modèles.
    .filter((modele) => modele.versions.length > 0)
    .map((modele) => {
      const versions = modele.versions.map((v) => ({ id: v.id, numero: v.numero, indiceIso: v.indiceIso, nomFichier: v.nomFichier, deposeLe: v.creeLe }));
      const moteur = estModeleDeBibliotheque(modele.type) ? null : (typeModele(modele.type as never)?.libelle ?? modele.type);
      const problemes: string[] = [];
      if (!modele.code) problemes.push("Pas encore de code : à codifier.");
      else if (gabaritCode && !codeSuitLaCodification(modele.code, gabaritCode)) {
        problemes.push(`Le code « ${modele.code} » ne suit pas la codification ${gabaritCode}.`);
      }
      return {
        id: modele.id,
        moteur,
        code: modele.code,
        intitule: modele.intitule ?? moteur ?? modele.type,
        processusCode: modele.processusCode,
        natureCode: modele.natureCode,
        societe: modele.societe,
        retireLe: modele.retireLe,
        enVigueur: versions[0] ?? null,
        versions: peutGerer ? versions : null,
        conseils: conseils ? problemes : null,
      };
    });
  return reussite({ modeles: liste, peutGerer, gabaritCode });
}

const champCode = z
  .string()
  .trim()
  .transform((valeur) => valeur.toUpperCase())
  .pipe(z.string().regex(/^[A-Z0-9][A-Z0-9._-]{1,39}$/, "Un code s'écrit en majuscules, chiffres, « - », « _ » ou « . » (« FOR-GRH-05 »)."));
const texteFacultatif = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((valeur) => valeur || null);

const schemaFiche = z.object({
  code: z.union([z.literal(""), champCode]).optional().transform((valeur) => valeur || null),
  intitule: z.string().trim().min(1, "Donnez un intitulé.").max(160),
  processusCode: z.string().trim().min(1, "Choisissez le processus."),
  natureCode: z.string().trim().min(1, "Choisissez la nature."),
});

/** Le processus et la nature existent, sont actifs, et la nature est bien une nature de modèle. */
async function verifierClassement(processusCode: string, natureCode: string): Promise<string | null> {
  const [processus, nature] = await Promise.all([
    db.processusDocumentaire.findUnique({ where: { code: processusCode } }),
    db.typeDocumentaire.findUnique({ where: { code: natureCode } }),
  ]);
  if (!processus || !processus.actif) return "Ce processus n'existe pas, ou il est retiré.";
  if (!nature || !nature.actif || nature.nature !== "MODELE") return "Cette nature de modèle n'existe pas, ou elle est retirée.";
  return null;
}

const schemaCreation = schemaFiche.extend({
  entite: z.string().trim().min(1, "Choisissez la société."),
  code: champCode,
  indiceIso: texteFacultatif(20),
  commentaire: texteFacultatif(500),
});

/**
 * Ajoute un modèle de la SEULE bibliothèque (politique, procédure, formulaire
 * à imprimer), avec sa première version. Un .docx ou un PDF, passé par le
 * contrôle de contenu unique (règle 37). Le code est obligatoire : c'est par
 * lui qu'on le retrouve.
 */
export async function creerModeleBibliotheque(
  entree: unknown,
  fichier: FichierRecu,
  contexte: Contexte,
): Promise<ResultatService<ModeleDeBibliotheque>> {
  const eteinte = refusFonctionEteinte("BIBLIOTHEQUE_DOCUMENTAIRE");
  if (eteinte) return eteinte;
  const analyse = schemaCreation.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const refus = exigerPermission(contexte, "GERER_MODELES_DOCUMENTS");
  if (refus) return refus;
  const donnees = analyse.data;

  const societe = await db.societe.findUnique({ where: { code: donnees.entite }, select: { code: true, couvreLeGroupe: true } });
  if (!societe) return echecIntrouvable("Cette société n'existe pas.");
  if (societe.couvreLeGroupe) return echec("Un modèle appartient à une société, pas au Groupe.");
  const classement = await verifierClassement(donnees.processusCode, donnees.natureCode);
  if (classement) return echec(classement);
  if (await db.modeleDocument.findUnique({ where: { code_entite: { code: donnees.code, entite: societe.code } } })) {
    return echec(`Le code « ${donnees.code} » est déjà pris dans cette société : déposez une nouvelle version de ce modèle.`, {
      code: ["Code déjà pris."],
    });
  }
  const verifie = verifierFichierDocument(fichier);
  if (!verifie.succes) return verifie;
  if (!MIMES_BIBLIOTHEQUE[verifie.donnees.extension]) return echec("Un modèle de la bibliothèque est un document Word (.docx) ou un PDF.");

  const modele = await db.$transaction(async (transaction) => {
    const cree = await transaction.modeleDocument.create({
      data: {
        type: `${PREFIXE_BIBLIOTHEQUE}${donnees.code}`,
        entite: societe.code,
        code: donnees.code,
        intitule: donnees.intitule,
        processusCode: donnees.processusCode,
        natureCode: donnees.natureCode,
      },
    });
    const version = await transaction.modeleDocumentVersion.create({
      data: {
        modeleId: cree.id,
        numero: 1,
        nomFichier: verifie.donnees.nom.slice(0, 200),
        tailleOctets: verifie.donnees.tailleOctets,
        contenu: Buffer.from(verifie.donnees.contenu),
        commentaire: donnees.commentaire,
        indiceIso: donnees.indiceIso,
        deposeParId: contexte.utilisateurId,
      },
    });
    await journaliserCreation(transaction, "MODELE_DOCUMENT", cree.id, contexte);
    await journaliserModification(
      transaction,
      "MODELE_DOCUMENT",
      cree.id,
      {},
      { ...cree, version: version.numero, nomFichier: version.nomFichier, commentaire: version.commentaire, indiceIso: version.indiceIso },
      contexte,
    );
    return cree;
  });
  return lireUnModele(modele.id, contexte);
}

const schemaVersion = z.object({ indiceIso: texteFacultatif(20), commentaire: texteFacultatif(500) });

/** Une nouvelle version d'un modèle de la seule bibliothèque. Ceux d'un moteur passent par `deposerVersionModele`. */
export async function deposerVersionBibliotheque(
  modeleId: string,
  entree: unknown,
  fichier: FichierRecu,
  contexte: Contexte,
): Promise<ResultatService<ModeleDeBibliotheque>> {
  const eteinte = refusFonctionEteinte("BIBLIOTHEQUE_DOCUMENTAIRE");
  if (eteinte) return eteinte;
  const analyse = schemaVersion.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const refus = exigerPermission(contexte, "GERER_MODELES_DOCUMENTS");
  if (refus) return refus;

  const modele = await db.modeleDocument.findUnique({ where: { id: modeleId }, include: { versions: { orderBy: { numero: "desc" }, take: 1 } } });
  if (!modele) return echecIntrouvable("Ce modèle n'existe plus.");
  if (!estModeleDeBibliotheque(modele.type)) {
    return echec("Ce modèle est rempli par le CRM : sa nouvelle version se dépose dans Administration › Modèles de documents, qui en vérifie les champs.");
  }
  if (modele.retireLe) return echec("Ce modèle est retiré : rétablissez-le avant d'en déposer une version.");
  const verifie = verifierFichierDocument(fichier);
  if (!verifie.succes) return verifie;
  if (!MIMES_BIBLIOTHEQUE[verifie.donnees.extension]) return echec("Un modèle de la bibliothèque est un document Word (.docx) ou un PDF.");

  const precedente = modele.versions[0] ?? null;
  await db.$transaction(async (transaction) => {
    const version = await transaction.modeleDocumentVersion.create({
      data: {
        modeleId: modele.id,
        numero: (precedente?.numero ?? 0) + 1,
        nomFichier: verifie.donnees.nom.slice(0, 200),
        tailleOctets: verifie.donnees.tailleOctets,
        contenu: Buffer.from(verifie.donnees.contenu),
        commentaire: analyse.data.commentaire,
        indiceIso: analyse.data.indiceIso,
        deposeParId: contexte.utilisateurId,
      },
    });
    await journaliserModification(
      transaction,
      "MODELE_DOCUMENT",
      modele.id,
      precedente
        ? { version: precedente.numero, nomFichier: precedente.nomFichier, commentaire: precedente.commentaire, indiceIso: precedente.indiceIso }
        : {},
      { version: version.numero, nomFichier: version.nomFichier, commentaire: version.commentaire, indiceIso: version.indiceIso },
      contexte,
    );
  });
  return lireUnModele(modele.id, contexte);
}

/**
 * La fiche ISO d'un modèle, de l'une ou l'autre sorte : intitulé, processus,
 * nature, et le code TANT QU'IL EST VIDE — posé, il ne change plus.
 */
export async function modifierFicheModele(modeleId: string, entree: unknown, contexte: Contexte): Promise<ResultatService<ModeleDeBibliotheque>> {
  const eteinte = refusFonctionEteinte("BIBLIOTHEQUE_DOCUMENTAIRE");
  if (eteinte) return eteinte;
  const analyse = schemaFiche.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const refus = exigerPermission(contexte, "GERER_MODELES_DOCUMENTS");
  if (refus) return refus;
  const donnees = analyse.data;

  const modele = await db.modeleDocument.findUnique({ where: { id: modeleId } });
  if (!modele) return echecIntrouvable("Ce modèle n'existe plus.");
  if (modele.code && donnees.code && donnees.code !== modele.code) {
    return echec("Un code posé ne change plus : il figure sur les documents déjà produits.", { code: ["Code figé."] });
  }
  const code = modele.code ?? donnees.code;
  if (code && code !== modele.code) {
    const pris = await db.modeleDocument.findUnique({ where: { code_entite: { code, entite: modele.entite } } });
    if (pris) return echec(`Le code « ${code} » est déjà pris dans cette société.`, { code: ["Code déjà pris."] });
  }
  const classement = await verifierClassement(donnees.processusCode, donnees.natureCode);
  if (classement) return echec(classement);

  await db.$transaction(async (transaction) => {
    const modifie = await transaction.modeleDocument.update({
      where: { id: modele.id },
      data: { code, intitule: donnees.intitule, processusCode: donnees.processusCode, natureCode: donnees.natureCode },
    });
    await journaliserModification(transaction, "MODELE_DOCUMENT", modele.id, modele, modifie, contexte);
  });
  return lireUnModele(modele.id, contexte);
}

/**
 * Retire un modèle de la seule bibliothèque, ou le rétablit. Un modèle d'un
 * moteur ne se retire pas : sans lui, rien ne se générerait — on le remplace
 * par une nouvelle version.
 */
export async function changerRetraitModele(
  modeleId: string,
  retirer: boolean,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<ModeleDeBibliotheque>> {
  const eteinte = refusFonctionEteinte("BIBLIOTHEQUE_DOCUMENTAIRE");
  if (eteinte) return eteinte;
  const refus = exigerPermission(contexte, "GERER_MODELES_DOCUMENTS");
  if (refus) return refus;
  const modele = await db.modeleDocument.findUnique({ where: { id: modeleId } });
  if (!modele) return echecIntrouvable("Ce modèle n'existe plus.");
  if (!estModeleDeBibliotheque(modele.type)) {
    return echec("Un modèle rempli par le CRM ne se retire pas : sans lui, rien ne se générerait. Déposez-en une nouvelle version.");
  }
  if (Boolean(modele.retireLe) === retirer) return lireUnModele(modele.id, contexte);
  await db.$transaction(async (transaction) => {
    const modifie = await transaction.modeleDocument.update({ where: { id: modele.id }, data: { retireLe: retirer ? maintenant : null } });
    await journaliserModification(transaction, "MODELE_DOCUMENT", modele.id, modele, modifie, contexte);
  });
  return lireUnModele(modele.id, contexte);
}

async function lireUnModele(modeleId: string, contexte: Contexte): Promise<ResultatService<ModeleDeBibliotheque>> {
  const bibliotheque = await lireBibliotheque(contexte);
  if (!bibliotheque.succes) return bibliotheque;
  const modele = bibliotheque.donnees.modeles.find((m) => m.id === modeleId);
  return modele ? reussite(modele) : echecIntrouvable("Ce modèle n'existe plus.");
}

/**
 * Le fichier d'une version. Tout le monde télécharge la version EN VIGUEUR
 * d'un modèle non retiré ; l'historique et les modèles retirés, seul qui gère
 * la bibliothèque. Un refus est un « introuvable » (règle 10).
 */
export async function lireFichierBibliotheque(
  versionId: string,
  contexte: Contexte,
): Promise<ResultatService<{ nomFichier: string; typeMime: string; contenu: Uint8Array }>> {
  const eteinte = refusFonctionEteinte("BIBLIOTHEQUE_DOCUMENTAIRE");
  if (eteinte) return eteinte;
  if (!contexte.utilisateurId) return echecIntrouvable("Ce modèle n'existe plus.");
  const version = await db.modeleDocumentVersion.findUnique({
    where: { id: versionId },
    select: {
      nomFichier: true,
      contenu: true,
      numero: true,
      modele: { select: { retireLe: true, versions: { orderBy: { numero: "desc" }, take: 1, select: { numero: true } } } },
    },
  });
  if (!version) return echecIntrouvable("Ce modèle n'existe plus.");
  const enVigueur = !version.modele.retireLe && version.modele.versions[0]?.numero === version.numero;
  if (!enVigueur && !aLaPermission(contexte, "GERER_MODELES_DOCUMENTS")) return echecIntrouvable("Ce modèle n'existe plus.");
  return reussite({ nomFichier: version.nomFichier, typeMime: mimeDe(version.nomFichier), contenu: new Uint8Array(version.contenu) });
}
