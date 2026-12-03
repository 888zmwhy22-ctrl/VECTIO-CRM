/**
 * =============================================================================
 *  Un classeur Excel à partir de tableaux déjà calculés (lot 12)
 * =============================================================================
 *  Ce fichier ne lit RIEN : il met en forme ce qu'un service a rendu. Les
 *  chiffres viennent du service qui fait l'écran (règle 21) ; ici, on ne fait
 *  que les poser en cellules.
 *
 *  LES NOMBRES RESTENT DES NOMBRES : un tableur doit pouvoir les additionner.
 *  Un montant arrive en CENTIMES (règle 27) et part en euros dans une cellule
 *  numérique — la seule division, faite ici, à l'affichage.
 *
 *  UN TEXTE QUI COMMENCE PAR « = », « + », « - » OU « @ » est préfixé d'une
 *  apostrophe : Excel l'exécuterait comme une formule. Un nom de contact
 *  saisi « =HYPERLINK(…) » ne doit pas devenir un lien piégé dans le fichier.
 * =============================================================================
 */

import ExcelJS from "exceljs";

export type UniteColonne = "TEXTE" | "NOMBRE" | "CENTIMES" | "EUROS" | "POURCENT" | "DATE";

export type ColonneExport = { libelle: string; unite?: UniteColonne; largeur?: number };

export type CelluleExport = string | number | Date | null;

export type TableauExport = {
  /** Le nom de la feuille (31 caractères au plus pour Excel). */
  feuille: string;
  /** Ce que montre le fichier, en tête : retrouvé dans un dossier trois mois plus tard, il doit le dire. */
  titre: string;
  precisions?: string[];
  colonnes: ColonneExport[];
  lignes: CelluleExport[][];
  /** Une ligne de total, en gras, si elle a un sens. */
  total?: CelluleExport[] | null;
  /** Ce qui ne se voit pas dans les lignes, dit en bas (masques, exclusions). */
  notes?: string[];
};

const FORMATS: Record<UniteColonne, string | undefined> = {
  TEXTE: undefined,
  NOMBRE: "# ##0",
  CENTIMES: '# ##0.00 "€"',
  EUROS: '# ##0 "€"',
  POURCENT: '0.0 "%"',
  DATE: "dd/mm/yyyy",
};

/** Désamorce une formule : `=`, `+`, `-`, `@` en tête d'un texte. */
export function texteSur(valeur: string): string {
  return /^[=+\-@\t\r]/.test(valeur) ? `'${valeur}` : valeur;
}

function valeurCellule(valeur: CelluleExport, unite: UniteColonne | undefined): CelluleExport {
  if (valeur === null) return null;
  if (typeof valeur === "string") return texteSur(valeur);
  if (typeof valeur === "number" && unite === "CENTIMES") return valeur / 100;
  return valeur;
}

/** Le contenu binaire du classeur, une feuille par tableau. */
export async function classeurExcel(tableaux: readonly TableauExport[]): Promise<ArrayBuffer> {
  const classeur = new ExcelJS.Workbook();
  classeur.creator = "VECTIO CRM";
  const nomsPris = new Set<string>();

  for (const tableau of tableaux) {
    let nom = tableau.feuille.replace(/[\\/?*[\]:]/g, " ").slice(0, 31) || "Feuille";
    for (let rang = 2; nomsPris.has(nom); rang += 1) nom = `${nom.slice(0, 27)} (${rang})`;
    nomsPris.add(nom);
    const feuille = classeur.addWorksheet(nom);

    feuille.addRow([texteSur(tableau.titre)]).font = { bold: true, size: 13 };
    for (const precision of tableau.precisions ?? []) feuille.addRow([texteSur(precision)]);
    feuille.addRow([]);

    feuille.addRow(tableau.colonnes.map((colonne) => colonne.libelle)).font = { bold: true };
    const ecrire = (cellules: CelluleExport[]) => {
      const ligne = feuille.addRow(cellules.map((valeur, index) => valeurCellule(valeur, tableau.colonnes[index]?.unite)));
      tableau.colonnes.forEach((colonne, index) => {
        const format = FORMATS[colonne.unite ?? "TEXTE"];
        if (format) ligne.getCell(index + 1).numFmt = format;
      });
      return ligne;
    };
    for (const cellules of tableau.lignes) ecrire(cellules);
    if (tableau.total) ecrire(tableau.total).font = { bold: true };

    if (tableau.notes?.length) {
      feuille.addRow([]);
      for (const note of tableau.notes) feuille.addRow([texteSur(note)]);
    }

    tableau.colonnes.forEach((colonne, index) => {
      feuille.getColumn(index + 1).width = colonne.largeur ?? (index === 0 ? 30 : 18);
    });
  }

  return (await classeur.xlsx.writeBuffer()) as ArrayBuffer;
}
