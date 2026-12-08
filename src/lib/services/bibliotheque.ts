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
import { cleJour, dateDeCle } from "@/lib/periodes";
import { ACTIF } from "@/lib/archivage";
import { contientTexte, nomComplet } from "@/lib/utils";
import {
  CONDITIONS_STATUT,
  CONTRATS_TRAVAIL,
  estDocumentRh,
  ETAPES_MODELE,
  STATUTS_CADRE,
  STATUTS_DOCUMENT,
  valeursAutorisees,
  type EtapeModele,
  type StatutDocument,
} from "@/lib/referentiels";
import { echeanceConservation, PREFIXES_REFERENCE, referenceCandidat, referenceDeFiche, type EcheanceConservation } from "@/lib/plan-classement";
import { perimetreDe } from "@/lib/services/perimetre";
import type { Perimetre } from "@/lib/perimetre";
import { COMPTE_PARENT, MISSION_PARENTE, MISSIONS_QUI_OCCUPENT } from "@/lib/services/visibilite";
import { PARENTS_DU_DOCUMENT, refusEcritureSurDocument, voitLeDocument, type DocumentAJuger } from "@/lib/services/visibilite-documents";
import type { Prisma } from "@/generated/prisma/client";
import { refusFonctionEteinte } from "@/lib/interrupteurs";
import { voitLesConseils } from "@/lib/conseils-direction";
import { codeSuitLaCodification, regleEnVigueur } from "@/lib/plan-classement";
import { typeModele } from "@/lib/documents-mission";
import { lireChamps, ModeleIllisible } from "@/lib/documents/docx";
import { champsDeLEtape, champsInconnusPourEtape } from "@/lib/contrats";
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
  /** Lot 11b : où le modèle est proposé (`ETAPES_MODELE`), et pour qui ; `null` = peu importe. */
  etape: string | null;
  conditionStatut: string | null;
  conditionCadre: string | null;
  conditionContrat: string | null;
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
  /** Les libellés du plan de classement : des noms, lisibles par tous. */
  processus: { code: string; libelle: string; actif: boolean }[];
  natures: { code: string; libelle: string; actif: boolean }[];
};

/** La bibliothèque : tout le monde la lit ; les modèles retirés et l'historique, seul qui la gère. */
export async function lireBibliotheque(contexte: Contexte, maintenant: Date = new Date()): Promise<ResultatService<Bibliotheque>> {
  const eteinte = refusFonctionEteinte("BIBLIOTHEQUE_DOCUMENTAIRE");
  if (eteinte) return eteinte;
  if (!contexte.utilisateurId) return echecIntrouvable("La bibliothèque se lit une fois connecté.");
  const peutGerer = aLaPermission(contexte, "GERER_MODELES_DOCUMENTS");
  const conseils = voitLesConseils(contexte);

  const [modeles, regles, processus, natures] = await Promise.all([
    db.modeleDocument.findMany({
      where: peutGerer ? { supprimeLe: null } : { retireLe: null, supprimeLe: null },
      orderBy: [{ entite: "asc" }, { code: "asc" }, { creeLe: "asc" }],
      include: {
        societe: { select: { code: true, nom: true } },
        versions: { orderBy: { numero: "desc" }, select: { id: true, numero: true, indiceIso: true, nomFichier: true, creeLe: true } },
      },
    }),
    db.regleClassement.findMany({ select: { dateEffet: true, gabaritCode: true } }),
    db.processusDocumentaire.findMany({ orderBy: [{ ordre: "asc" }, { code: "asc" }], select: { code: true, libelle: true, actif: true } }),
    db.typeDocumentaire.findMany({
      where: { nature: "MODELE" },
      orderBy: [{ ordre: "asc" }, { code: "asc" }],
      select: { code: true, libelle: true, actif: true },
    }),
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
        etape: modele.etape,
        conditionStatut: modele.conditionStatut,
        conditionCadre: modele.conditionCadre,
        conditionContrat: modele.conditionContrat,
        societe: modele.societe,
        retireLe: modele.retireLe,
        enVigueur: versions[0] ?? null,
        versions: peutGerer ? versions : null,
        conseils: conseils ? problemes : null,
      };
    });
  return reussite({ modeles: liste, peutGerer, gabaritCode, processus, natures });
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

/** Une valeur d'une liste fermée, ou « peu importe » (vide). */
const choixFacultatif = (valeurs: readonly string[], message: string) =>
  z
    .union([z.literal(""), z.null(), z.string().refine((valeur) => valeurs.includes(valeur), message)])
    .optional()
    .transform((valeur) => valeur || null);

const schemaFiche = z.object({
  code: z.union([z.literal(""), champCode]).optional().transform((valeur) => valeur || null),
  intitule: z.string().trim().min(1, "Donnez un intitulé.").max(160),
  processusCode: z.string().trim().min(1, "Choisissez le processus."),
  natureCode: z.string().trim().min(1, "Choisissez la nature."),
  // Lot 11b : où le modèle est proposé, et pour qui.
  etape: choixFacultatif(valeursAutorisees(ETAPES_MODELE), "Cette étape n'existe pas."),
  conditionStatut: choixFacultatif(valeursAutorisees(CONDITIONS_STATUT), "Ce statut n'existe pas."),
  conditionCadre: choixFacultatif(valeursAutorisees(STATUTS_CADRE), "Choisissez cadre ou non cadre."),
  conditionContrat: choixFacultatif(valeursAutorisees(CONTRATS_TRAVAIL), "Choisissez CDI ou CDD."),
});

/**
 * Lot 11b : un modèle PROPOSÉ à une étape est rempli par le CRM. Il doit donc
 * être un .docx dont chaque `{champ}` est connu des fiches de cette étape —
 * sinon le dépôt est REFUSÉ, avec la liste de ceux qui existent (plan, étape 1).
 */
function refusChampsPourEtape(etape: string | null, nomFichier: string, contenu: Uint8Array): string | null {
  if (!etape) return null;
  if (path.extname(nomFichier).toLowerCase() !== ".docx") {
    return "Un modèle proposé à une étape est rempli par le CRM : déposez un document Word (.docx).";
  }
  let champs: string[];
  try {
    champs = lireChamps(contenu);
  } catch (erreur) {
    if (erreur instanceof ModeleIllisible) return erreur.message;
    throw erreur;
  }
  const inconnus = champsInconnusPourEtape(champs, etape as EtapeModele);
  if (inconnus.length === 0) return null;
  const permis = champsDeLEtape(etape as EtapeModele).map((champ) => `{${champ.nom}}`);
  return `Champ${inconnus.length > 1 ? "s" : ""} inconnu${inconnus.length > 1 ? "s" : ""} pour cette étape : ${inconnus
    .map((nom) => `{${nom}}`)
    .join(", ")}. Champs possibles : ${permis.join(", ")}.`;
}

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
  const refusChamps = refusChampsPourEtape(donnees.etape, verifie.donnees.nom, verifie.donnees.contenu);
  if (refusChamps) return echec(refusChamps);

  const modele = await db.$transaction(async (transaction) => {
    const cree = await transaction.modeleDocument.create({
      data: {
        type: `${PREFIXE_BIBLIOTHEQUE}${donnees.code}`,
        entite: societe.code,
        code: donnees.code,
        intitule: donnees.intitule,
        processusCode: donnees.processusCode,
        natureCode: donnees.natureCode,
        etape: donnees.etape,
        conditionStatut: donnees.conditionStatut,
        conditionCadre: donnees.conditionCadre,
        conditionContrat: donnees.conditionContrat,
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
  const refusChamps = refusChampsPourEtape(modele.etape, verifie.donnees.nom, verifie.donnees.contenu);
  if (refusChamps) return echec(refusChamps);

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
  // Lot 11b : seul un modèle de la bibliothèque se propose à une étape ; ceux
  // d'un moteur (PTF, ordre de mission…) ont déjà leur moment.
  const proposition = estModeleDeBibliotheque(modele.type)
    ? {
        etape: donnees.etape,
        conditionStatut: donnees.conditionStatut,
        conditionCadre: donnees.conditionCadre,
        conditionContrat: donnees.conditionContrat,
      }
    : {};
  if (proposition.etape && proposition.etape !== modele.etape) {
    const enVigueur = await db.modeleDocumentVersion.findFirst({
      where: { modeleId: modele.id },
      orderBy: { numero: "desc" },
      select: { nomFichier: true, contenu: true },
    });
    const refusChamps = enVigueur ? refusChampsPourEtape(proposition.etape, enVigueur.nomFichier, new Uint8Array(enVigueur.contenu)) : null;
    if (refusChamps) return echec(refusChamps);
  }

  await db.$transaction(async (transaction) => {
    const modifie = await transaction.modeleDocument.update({
      where: { id: modele.id },
      data: { code, intitule: donnees.intitule, processusCode: donnees.processusCode, natureCode: donnees.natureCode, ...proposition },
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

// -----------------------------------------------------------------------------
//  La recherche des documents rangés sur les fiches (étape 3 du plan)
// -----------------------------------------------------------------------------

/** Au-delà, la recherche le DIT plutôt que de couper en silence : on affine. */
export const PLAFOND_RECHERCHE = 200;
/** Ce qu'on relit au plus avant de trier ce qu'on voit (le cloisonnement se juge en mémoire). */
const LECTURE_MAXIMALE = 2000;

const schemaRecherche = z.object({
  texte: texteFacultatif(80),
  processus: texteFacultatif(30),
  type: texteFacultatif(40),
  societe: texteFacultatif(30),
  statut: z.union([z.literal(""), z.enum(STATUTS_DOCUMENT.map((s) => s.valeur) as [StatutDocument, ...StatutDocument[]])]).optional().transform((v) => v || null),
  du: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Une date s'écrit AAAA-MM-JJ.")]).optional().transform((v) => v || null),
  au: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Une date s'écrit AAAA-MM-JJ.")]).optional().transform((v) => v || null),
});

export type FiltresRecherche = z.input<typeof schemaRecherche>;

export type DocumentTrouve = {
  id: string;
  type: string;
  nomFichier: string;
  deposeLe: Date;
  entite: string | null;
  processusCode: string | null;
  cheminClassement: string | null;
  statut: string | null;
  /**
   * « C-0142 · Prénom NOM » : la fiche, pour qui la voit — donc pour tous
   * ceux qui lisent ce résultat. Lot 11b : un candidat, sinon un compte
   * (« E-0012 »), un collaborateur (« U-0007 ») ou une mission (« M-0031 »).
   */
  fiche: { id: string; reference: string; nom: string; lien: string | null };
  /** Le modèle qui l'a produit : « PTF-COM-01 v3 », ou `null` pour une pièce déposée. */
  modele: string | null;
  conservation: EcheanceConservation;
};

export type ResultatRecherche = {
  documents: DocumentTrouve[];
  /** Vrai quand il y en avait plus que le plafond : l'écran dit d'affiner. */
  tronque: boolean;
};

/**
 * Les documents que l'on VOIT, filtrés. On n'y trouve que ce qu'on ouvrirait
 * depuis sa fiche : `refusSurDocument` (la même règle que la fiche parente,
 * règle 17), et le dossier RH pour les pièces RH (règle 42). Un document
 * qu'on ne voit pas n'apparaît pas — il n'est pas même compté.
 *
 * L'échéance de conservation se CALCULE ici, à l'affichage, d'après la durée
 * réglée sur le type (« à fixer » sans durée, D5) ; rien ne s'efface (règle 16).
 */
export async function rechercherDocuments(
  entree: unknown,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<ResultatRecherche>> {
  const eteinte = refusFonctionEteinte("BIBLIOTHEQUE_DOCUMENTAIRE");
  if (eteinte) return eteinte;
  if (!contexte.utilisateurId) return echecIntrouvable("La recherche se fait une fois connecté.");
  const analyse = schemaRecherche.safeParse(entree ?? {});
  if (!analyse.success) return echecValidation(analyse.error);
  const filtres = analyse.data;

  const texte = filtres.texte;
  // Une RÉFÉRENCE de fiche (« C-0142 », « M-0031 », « E-0012 », « U-0007 »,
  // « B-0041 ») cherche les documents de cette fiche.
  const reference = texte ? /^([cmebu])-?0*(\d{1,7})$/i.exec(texte.replace(/\s+/g, "")) : null;
  const where: Prisma.DocumentWhereInput = {
    ...ACTIF,
    supprimeLe: null,
    fichierEffaceLe: null,
    ...(filtres.processus ? { processusCode: filtres.processus } : {}),
    ...(filtres.type ? { type: filtres.type } : {}),
    ...(filtres.societe ? { entite: filtres.societe } : {}),
    ...(filtres.statut ? { statut: filtres.statut } : {}),
    ...(filtres.du || filtres.au
      ? {
          creeLe: {
            ...(filtres.du ? { gte: dateDeCle(filtres.du) } : {}),
            // « au » est inclus : on s'arrête au lendemain, minuit.
            ...(filtres.au ? { lt: new Date(dateDeCle(filtres.au).getTime() + 24 * 3600 * 1000) } : {}),
          },
        }
      : {}),
    ...(reference
      ? filtreParReference(reference[1].toUpperCase(), Number(reference[2]))
      : texte
        ? {
            OR: [
              { nomFichier: contientTexte(texte) },
              { cheminClassement: contientTexte(texte) },
              { modeleVersion: { modele: { code: contientTexte(texte) } } },
            ],
          }
        : {}),
  };

  const [lus, perimetre, typesDocumentaires] = await Promise.all([
    db.document.findMany({
      where,
      orderBy: [{ creeLe: "desc" }, { id: "asc" }],
      take: LECTURE_MAXIMALE,
      include: {
        mission: { select: { ...MISSION_PARENTE.select, numero: true, finReelleLe: true } },
        compte: { select: { ...COMPTE_PARENT.select, numero: true, nom: true } },
        utilisateur: { select: { id: true, numero: true, prenom: true, nom: true } },
        candidat: {
          select: { id: true, numero: true, prenom: true, nom: true, statut: true, proprietaireId: true, missions: MISSIONS_QUI_OCCUPENT },
        },
        modeleVersion: { select: { numero: true, modele: { select: { code: true } } } },
      },
    }),
    perimetreDe(contexte),
    db.typeDocumentaire.findMany({ select: { code: true, dureeConservationMois: true, departConservation: true } }),
  ]);

  const visibles = await garderLesVisibles(lus, contexte, perimetre, PLAFOND_RECHERCHE + 1);

  const aujourdhui = cleJour(maintenant);
  const conservations = new Map(typesDocumentaires.map((t) => [t.code, t]));
  const documents = visibles.slice(0, PLAFOND_RECHERCHE).map((document) => ({
    id: document.id,
    type: document.type,
    nomFichier: document.nomFichier,
    deposeLe: document.creeLe,
    entite: document.entite,
    processusCode: document.processusCode,
    cheminClassement: document.cheminClassement,
    statut: document.statut,
    fiche: ficheDuDocument(document),
    modele: document.modeleVersion
      ? `${document.modeleVersion.modele.code ?? "modèle"} v${document.modeleVersion.numero}`
      : null,
    conservation: echeanceConservation(
      conservations.get(document.type) ?? null,
      {
        depose: cleJour(document.creeLe),
        signe: document.signeLe ? cleJour(document.signeLe) : null,
        finMission: document.mission?.finReelleLe ? cleJour(document.mission.finReelleLe) : null,
        // Le départ d'un salarié n'est pas encore une date du CRM : l'échéance attend.
        departSalarie: null,
      },
      aujourdhui,
    ),
  }));
  return reussite({ documents, tronque: visibles.length > PLAFOND_RECHERCHE || lus.length === LECTURE_MAXIMALE });
}

/**
 * Les documents qu'on ouvrirait depuis leur fiche, dans l'ordre reçu : LA
 * règle de la recherche et du dossier ISO, écrite une fois. Une pièce RH se
 * juge en plus par le dossier RH (règle 42), une fois par personne.
 */
async function garderLesVisibles<D extends DocumentAJuger>(
  documents: readonly D[],
  contexte: Contexte,
  perimetre: Perimetre,
  limite: number,
): Promise<D[]> {
  // La pyramide ne se lit qu'une fois par personne : un dossier RH de vingt
  // pièces ne fait pas vingt lectures.
  const parPersonne = new Map<string, boolean>();
  const visibles: D[] = [];
  for (const document of documents) {
    const personne = document.candidatId ?? document.utilisateurId ?? "";
    const parLaPyramide = estDocumentRh(document.type) || (!document.missionId && !document.compte && !document.candidat);
    let voit: boolean;
    if (parLaPyramide && parPersonne.has(personne)) voit = parPersonne.get(personne)!;
    else {
      voit = await voitLeDocument(contexte, perimetre, document);
      if (parLaPyramide) parPersonne.set(personne, voit);
    }
    if (!voit) continue;
    visibles.push(document);
    if (visibles.length >= limite) break;
  }
  return visibles;
}

/** La clause d'une référence de fiche tapée dans la recherche (lot 11b). */
function filtreParReference(prefixe: string, numero: number): Prisma.DocumentWhereInput {
  switch (prefixe) {
    case "M":
      return { mission: { is: { numero } } };
    case "E":
      return { compte: { is: { numero } } };
    case "U":
      return { utilisateur: { is: { numero } } };
    case "B":
      return { besoin: { is: { numero } } };
    default:
      return { candidat: { is: { numero } } };
  }
}

/** La fiche qui nomme un document dans la recherche : son candidat, sinon son compte, son collaborateur, sa mission. */
function ficheDuDocument(document: {
  candidat: { id: string; numero: number; prenom: string; nom: string } | null;
  compte: { id: string; numero: number; nom: string } | null;
  utilisateur: { id: string; numero: number; prenom: string; nom: string } | null;
  mission: { id: string; numero: number } | null;
}): DocumentTrouve["fiche"] {
  if (document.candidat) {
    return {
      id: document.candidat.id,
      reference: referenceCandidat(document.candidat.numero),
      nom: nomComplet(document.candidat.prenom, document.candidat.nom),
      lien: `/candidats/${document.candidat.id}`,
    };
  }
  if (document.compte) {
    return {
      id: document.compte.id,
      reference: referenceDeFiche(PREFIXES_REFERENCE.compte, document.compte.numero),
      nom: document.compte.nom,
      lien: `/comptes/${document.compte.id}`,
    };
  }
  if (document.utilisateur) {
    return {
      id: document.utilisateur.id,
      reference: referenceDeFiche(PREFIXES_REFERENCE.collaborateur, document.utilisateur.numero),
      nom: nomComplet(document.utilisateur.prenom, document.utilisateur.nom),
      lien: null,
    };
  }
  const mission = document.mission!;
  return {
    id: mission.id,
    reference: referenceDeFiche(PREFIXES_REFERENCE.mission, mission.numero),
    nom: referenceDeFiche(PREFIXES_REFERENCE.mission, mission.numero),
    lien: `/missions/${mission.id}`,
  };
}

/**
 * Le dossier ISO 9001, section 7.5 : les modèles en vigueur, et le décompte
 * des documents déposés sur la période par processus et statut — comptés sur
 * ce que l'on VOIT, comme toutes les sections du dossier. `null` quand la
 * fonction est éteinte : la section le dit.
 */
export async function lireInformationDocumentee(
  du: Date,
  au: Date,
  contexte: Contexte,
): Promise<{ modeles: ModeleDeBibliotheque[]; decompte: { processusCode: string | null; statut: string | null; nombre: number }[] } | null> {
  if (refusFonctionEteinte("BIBLIOTHEQUE_DOCUMENTAIRE")) return null;
  const [bibliotheque, lus, perimetre] = await Promise.all([
    lireBibliotheque(contexte),
    db.document.findMany({
      where: { ...ACTIF, fichierEffaceLe: null, creeLe: { gte: du, lte: au } },
      orderBy: [{ creeLe: "asc" }, { id: "asc" }],
      select: {
        type: true,
        candidatId: true,
        utilisateurId: true,
        missionId: true,
        processusCode: true,
        statut: true,
        ...PARENTS_DU_DOCUMENT,
      },
    }),
    perimetreDe(contexte),
  ]);
  const visibles = await garderLesVisibles(lus, contexte, perimetre, Number.POSITIVE_INFINITY);
  const decompte = new Map<string, { processusCode: string | null; statut: string | null; nombre: number }>();
  for (const document of visibles) {
    const cle = `${document.processusCode ?? ""}|${document.statut ?? ""}`;
    const ligne = decompte.get(cle) ?? { processusCode: document.processusCode, statut: document.statut, nombre: 0 };
    ligne.nombre += 1;
    decompte.set(cle, ligne);
  }
  return {
    modeles: bibliotheque.succes ? bibliotheque.donnees.modeles.filter((m) => !m.retireLe) : [],
    decompte: [...decompte.values()].sort(
      (a, b) => (a.processusCode ?? "~").localeCompare(b.processusCode ?? "~") || (a.statut ?? "~").localeCompare(b.statut ?? "~"),
    ),
  };
}

/**
 * Le statut d'un document GÉNÉRÉ : brouillon ↔ envoyé. « Signé » ne se pose
 * pas d'un geste : la pièce signée est celle qu'on dépose (règle 47). Droit
 * de modifier la fiche parente, comme pour l'archiver.
 */
export async function changerStatutDocument(
  documentId: string,
  statut: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ id: string; statut: StatutDocument }>> {
  const eteinte = refusFonctionEteinte("BIBLIOTHEQUE_DOCUMENTAIRE");
  if (eteinte) return eteinte;
  const analyse = z.enum(["BROUILLON", "ENVOYE"]).safeParse(statut);
  if (!analyse.success) return echec("Un document généré est « brouillon » ou « envoyé » ; la pièce signée se dépose.");

  const [document, perimetre] = await Promise.all([
    db.document.findUnique({
      where: { id: documentId },
      include: PARENTS_DU_DOCUMENT,
    }),
    perimetreDe(contexte),
  ]);
  if (!document || document.archiveLe || !(await voitLeDocument(contexte, perimetre, document))) {
    return echecIntrouvable("Ce document n'existe plus.");
  }
  if (!document.modeleVersionId || !document.statut) return echec("Seul un document généré par le CRM change de statut.");
  const refus = await refusEcritureSurDocument(contexte, document);
  if (refus) return refus;
  if (document.statut === analyse.data) return reussite({ id: document.id, statut: analyse.data });

  await db.$transaction(async (transaction) => {
    const avant = await transaction.document.findUniqueOrThrow({ where: { id: document.id } });
    const apres = await transaction.document.update({ where: { id: document.id }, data: { statut: analyse.data } });
    await journaliserModification(transaction, "DOCUMENT", document.id, avant, apres, contexte);
  });
  return reussite({ id: document.id, statut: analyse.data });
}
