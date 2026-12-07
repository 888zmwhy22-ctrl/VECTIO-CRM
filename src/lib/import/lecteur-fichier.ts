/**
 * =============================================================================
 *  Lecture des fichiers Excel et CSV
 * =============================================================================
 *  Ce module ne connaît rien au CRM : il transforme un fichier en tableau de
 *  chaînes de caractères, et c'est tout. Cette séparation permet de le tester
 *  isolément et de le réutiliser pour d'autres imports plus tard (consultants,
 *  offres d'emploi…).
 *
 *  ⚠️ Ce fichier ne s'exécute QUE côté serveur : ExcelJS lit le disque.
 * =============================================================================
 */

import { refusDeContenu } from "@/lib/contenu-fichier";
import path from "node:path";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import ExcelJS from "exceljs";

/** Dossier de stockage temporaire des fichiers déposés. */
// `turbopackIgnore` : sans lui, le build recopie ce dossier — et les fichiers
// en attente qu'il contient sur le poste — dans l'application déployée.
const DOSSIER_IMPORTS = path.join(/*turbopackIgnore: true*/ process.cwd(), ".donnees-import");

/** Taille maximale acceptée (15 Mo) — largement au-dessus d'un export Evaboot. */
export const TAILLE_MAX_OCTETS = 15 * 1024 * 1024;

export const EXTENSIONS_ACCEPTEES = [".xlsx", ".xlsm", ".csv"] as const;

export type FeuilleLue = {
  enTetes: string[];
  /** Les lignes de données, hors ligne d'en-tête. */
  lignes: string[][];
  /**
   * La couleur de fond de chaque cellule (ARGB, « FF00B0F0 »), parallèle à
   * `lignes` ; `null` sans fond uni ou pour une couleur de THÈME, qu'on ne
   * sait pas traduire sans le thème du classeur. Un panel de prospection
   * classe ses lignes par couleur (correctif « import des panels »). Toujours
   * vide pour un CSV.
   */
  fonds: (string | null)[][];
};

/** Couleur de fond unie d'une cellule, en ARGB, ou null. */
function fondCellule(cellule: ExcelJS.Cell): string | null {
  const fond = cellule.fill;
  if (!fond || fond.type !== "pattern" || fond.pattern !== "solid") return null;
  const argb = fond.fgColor?.argb;
  return typeof argb === "string" && /^[0-9A-Fa-f]{8}$/.test(argb) ? argb.toUpperCase() : null;
}

/**
 * Le JOUR qu'une cellule de date désigne, en « AAAA-MM-JJ ».
 *
 * EXCELJS NE FABRIQUE PAS SES DATES DE LA MÊME FAÇON SELON LE FORMAT, et c'est
 * tout le piège : un `.xlsx` donne MINUIT UTC (conversion du numéro de série
 * d'Excel), un CSV donne MINUIT LOCAL (analyse de la chaîne). Un
 * `toISOString()` convenait au premier et faisait PERDRE UN JOUR au second,
 * partout à l'est de Greenwich — donc en France : « 2026-10-22 » déposé
 * revenait « 2026-10-21 », en base comme à l'écran.
 *
 * On ne choisit donc pas une convention d'avance : on retient celle des deux
 * lectures qui tombe sur minuit, c'est-à-dire celle que le producteur du
 * fichier avait en tête. Une cellule qui porte une HEURE (ni l'une ni l'autre
 * à minuit) se lit en local, puisque c'est l'heure qu'un humain y a écrite.
 *
 * Ce défaut n'était visible NULLE PART ailleurs qu'en déposant un fichier et
 * en relisant la date à l'écran : les tests fabriquaient leurs dates avec le
 * même décalage des deux côtés, et se vérifiaient donc eux-mêmes.
 */
function jourDe(valeur: Date): string {
  const minuitUtc = valeur.getUTCHours() === 0 && valeur.getUTCMinutes() === 0;

  const annee = minuitUtc ? valeur.getUTCFullYear() : valeur.getFullYear();
  const mois = (minuitUtc ? valeur.getUTCMonth() : valeur.getMonth()) + 1;
  const jour = minuitUtc ? valeur.getUTCDate() : valeur.getDate();

  return `${annee}-${String(mois).padStart(2, "0")}-${String(jour).padStart(2, "0")}`;
}

/**
 * ExcelJS ne renvoie pas toujours une chaîne : une cellule peut contenir une
 * date, un nombre, une formule, un lien hypertexte ou du texte enrichi. Cette
 * fonction ramène tous ces cas à du texte simple et propre.
 */
function valeurCellule(valeur: ExcelJS.CellValue): string {
  if (valeur === null || valeur === undefined) return "";

  if (typeof valeur === "string") return valeur.trim();
  if (typeof valeur === "number" || typeof valeur === "boolean") return String(valeur);
  if (valeur instanceof Date) return jourDe(valeur);

  if (typeof valeur === "object") {
    // Lien hypertexte : on garde le texte affiché, plus parlant que l'URL.
    if ("text" in valeur && typeof valeur.text === "string") return valeur.text.trim();
    // Formule : on veut le résultat calculé, pas la formule elle-même.
    if ("result" in valeur && valeur.result !== undefined) {
      return valeurCellule(valeur.result as ExcelJS.CellValue);
    }
    // Texte enrichi : on concatène les fragments en perdant la mise en forme.
    if ("richText" in valeur && Array.isArray(valeur.richText)) {
      return valeur.richText.map((fragment) => fragment.text).join("").trim();
    }
  }

  return String(valeur).trim();
}

/** Enregistre le fichier déposé sur le disque et renvoie son chemin. */
export async function enregistrerFichierDepose(
  identifiant: string,
  nomOriginal: string,
  contenu: ArrayBuffer,
): Promise<string> {
  await mkdir(DOSSIER_IMPORTS, { recursive: true });

  // On reconstruit le nom à partir de l'identifiant interne, JAMAIS du nom
  // fourni par l'utilisateur : un nom de fichier contenant « ../ » permettrait
  // sinon d'écrire n'importe où sur le disque.
  const extension = path.extname(nomOriginal).toLowerCase();
  const chemin = path.join(DOSSIER_IMPORTS, `${identifiant}${extension}`);

  await writeFile(chemin, Buffer.from(contenu));
  return chemin;
}

/** Supprime le fichier temporaire. Sans effet s'il a déjà disparu. */
export async function supprimerFichierDepose(chemin: string): Promise<void> {
  try {
    await unlink(chemin);
  } catch {
    // Absence de fichier = objectif déjà atteint, rien à signaler.
  }
}

/** Reconstruit le chemin d'un fichier à partir de l'identifiant et du nom d'origine. */
export function cheminFichierImport(identifiant: string, nomOriginal: string): string {
  return path.join(DOSSIER_IMPORTS, `${identifiant}${path.extname(nomOriginal).toLowerCase()}`);
}

/**
 * Lit la première feuille d'un fichier et en extrait les en-têtes et les lignes.
 *
 * @param limiteLignes  Pour l'aperçu, on ne lit que les premières lignes ;
 *                      omettre ce paramètre lit le fichier entier.
 */
export async function lireFichier(
  chemin: string,
  limiteLignes?: number,
): Promise<FeuilleLue> {
  const extension = path.extname(chemin).toLowerCase();
  const classeur = new ExcelJS.Workbook();

  if (extension === ".csv") {
    // Un CSV se lit en TEXTE. Par défaut, ExcelJS convertit toute cellule
    // qui ressemble à un nombre : « 0611223344 » devenait 611 223 344 et
    // « 01000 » (code postal) 1000. Le moteur d'import sait déjà lire un
    // nombre, une date ou un montant écrits en texte ; l'inverse est perdu.
    await classeur.csv.readFile(chemin, { map: (cellule: string) => (cellule === "" ? null : cellule) });
  } else {
    await classeur.xlsx.readFile(chemin);
  }

  const feuille = classeur.worksheets[0];
  if (!feuille) {
    throw new Error("Le fichier ne contient aucune feuille de calcul.");
  }

  // ExcelJS numérote les colonnes à partir de 1 (et non 0) : `row.values` est
  // un tableau dont la case 0 est toujours vide. D'où le `.slice(1)`.
  const lignesBrutes: string[][] = [];
  const fondsBruts: (string | null)[][] = [];
  let nombreColonnes = 0;

  feuille.eachRow({ includeEmpty: false }, (ligne) => {
    if (limiteLignes !== undefined && lignesBrutes.length > limiteLignes) return;

    const valeurs = Array.isArray(ligne.values) ? ligne.values.slice(1) : [];
    const cellules = valeurs.map((valeur) => valeurCellule(valeur as ExcelJS.CellValue));
    nombreColonnes = Math.max(nombreColonnes, cellules.length);
    lignesBrutes.push(cellules);
    fondsBruts.push(cellules.map((_, index) => fondCellule(ligne.getCell(index + 1))));
  });

  if (lignesBrutes.length === 0) {
    throw new Error("Le fichier est vide.");
  }

  // Toutes les lignes sont normalisées à la même largeur : sans cela, une ligne
  // dont les dernières cellules sont vides serait plus courte et décalerait
  // l'affichage de l'aperçu.
  const normaliserLargeur = (ligne: string[]) =>
    Array.from({ length: nombreColonnes }, (_, index) => ligne[index] ?? "");

  const [enTetesBruts, ...lignesDonnees] = lignesBrutes;
  const fondsDonnees = fondsBruts.slice(1);

  return {
    enTetes: normaliserLargeur(enTetesBruts).map((enTete, index) =>
      // Une colonne sans intitulé reçoit un nom de repli, pour rester
      // sélectionnable dans l'écran de correspondance.
      enTete.trim() === "" ? `Colonne ${index + 1}` : enTete.trim(),
    ),
    lignes: lignesDonnees.map(normaliserLargeur),
    fonds: fondsDonnees.map((fonds) =>
      Array.from({ length: nombreColonnes }, (_, index) => fonds[index] ?? null),
    ),
  };
}

/** Contrôle qu'un fichier déposé est acceptable, avant tout traitement. */
export function verifierFichier(
  nomFichier: string,
  tailleOctets: number,
  /**
   * Audit I4 : le contenu, quand l'appelant l'a. Un fichier d'import n'est lu
   * que par le SERVEUR, jamais ouvert par quelqu'un : ses macros sont
   * permises (les panels sont parfois des .xlsm), pas un programme caché.
   */
  contenu?: Uint8Array | ArrayBuffer,
): { valide: true } | { valide: false; message: string } {
  const extension = path.extname(nomFichier).toLowerCase();

  if (!EXTENSIONS_ACCEPTEES.includes(extension as (typeof EXTENSIONS_ACCEPTEES)[number])) {
    return {
      valide: false,
      message: `Format non pris en charge (${extension || "inconnu"}). Formats acceptés : ${EXTENSIONS_ACCEPTEES.join(", ")}.`,
    };
  }

  if (tailleOctets === 0) {
    return { valide: false, message: "Le fichier est vide." };
  }

  if (tailleOctets > TAILLE_MAX_OCTETS) {
    return {
      valide: false,
      message: `Fichier trop volumineux (${Math.round(tailleOctets / 1024 / 1024)} Mo). Maximum : 15 Mo.`,
    };
  }

  if (contenu) {
    const octets = contenu instanceof Uint8Array ? contenu : new Uint8Array(contenu);
    if (extension !== ".csv" && !(octets[0] === 0x50 && octets[1] === 0x4b)) {
      return { valide: false, message: `Ce fichier n'est pas un vrai « ${extension} » : son contenu ne correspond pas à son extension.` };
    }
    const refus = refusDeContenu(extension, octets, { macrosPermises: true });
    if (refus) return { valide: false, message: refus };
  }

  return { valide: true };
}
