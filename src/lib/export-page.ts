/**
 * =============================================================================
 *  L'export d'une page d'analyse telle qu'elle est affichée (lot 12)
 * =============================================================================
 *  Tableaux de bord, variable, objectifs, point hebdo : leurs chiffres se
 *  calculent en plusieurs appels, avec des filtres lus par chaque onglet. Les
 *  recalculer pour un fichier ferait une SECONDE définition de chaque chiffre
 *  (règle 21). L'export relit donc la page : ses tableaux, et les chiffres que
 *  portent les tuiles et les jauges (`data-export-chiffre`).
 *
 *  CE QUI EST MASQUÉ À L'ÉCRAN L'EST DANS LE FICHIER, par construction : un
 *  salaire ou une marge réelle que la page n'affiche pas (règle 19) n'existe
 *  pas dans ce qu'on relit. Ce que la personne envoie, elle le voyait déjà ;
 *  le service vérifie le droit d'en faire un fichier, et l'écrit au journal.
 *
 *  Ici, rien que des fonctions pures : lire un nombre affiché, ranger la
 *  capture en feuilles.
 * =============================================================================
 */

import type { CelluleExport, TableauExport, UniteColonne } from "@/lib/export-excel";

export type ChiffreCapture = { libelle: string; valeur: string; unite: string; precision: string };
export type TableauCapture = { titre: string; lignes: string[][] };
export type CapturePage = { titre: string; chiffres: ChiffreCapture[]; tableaux: TableauCapture[] };

/** Les bornes d'une capture : au-delà, ce n'est plus une page qu'on exporte. */
export const BORNES_CAPTURE = { tableaux: 60, lignes: 20_000, colonnes: 40, texte: 2_000, chiffres: 200 } as const;

/**
 * Un nombre tel qu'il s'affiche en français — « 12 710 € », « 30,5 % »,
 * « −4 », « 1,9 j » — ou `null` si le texte n'est pas QUE un nombre. On ne
 * recolle jamais des chiffres pris dans une phrase (règle 27).
 */
export function lireNombreAffiche(texte: string): { valeur: number; unite: UniteColonne } | null {
  const propre = texte.replace(/[  ]/g, " ").trim();
  const correspondance = /^([+\-−]?)\s*(\d{1,3}(?: \d{3})+|\d+)(?:,(\d+))?\s*(€(?:\/j)?|%|j|pts?|points?)?$/.exec(propre);
  if (!correspondance) return null;
  const [, signe, entier, decimales, suffixe] = correspondance;
  const nombre = Number(`${entier.replace(/ /g, "")}${decimales ? `.${decimales}` : ""}`);
  if (!Number.isFinite(nombre)) return null;
  const valeur = signe === "-" || signe === "−" ? -nombre : nombre;
  const unite: UniteColonne = suffixe?.startsWith("€") ? "EUROS" : suffixe === "%" ? "POURCENT" : "NOMBRE";
  return { valeur, unite };
}

function cellule(texte: string): CelluleExport {
  const nombre = lireNombreAffiche(texte);
  return nombre ? nombre.valeur : texte.trim() || null;
}

/** Une ligne vide ou faite seulement de blancs n'apporte rien au fichier. */
const ligneUtile = (ligne: string[]) => ligne.some((texte) => texte.trim() !== "");

/** La capture rangée en feuilles : les chiffres clés d'abord, puis un tableau par feuille. */
export function feuillesDeLaCapture(capture: CapturePage, precisions: string[]): TableauExport[] {
  const feuilles: TableauExport[] = [];

  if (capture.chiffres.length > 0) {
    feuilles.push({
      feuille: "Chiffres clés",
      titre: capture.titre,
      precisions,
      colonnes: [{ libelle: "Indicateur", largeur: 36 }, { libelle: "Valeur" }, { libelle: "Unité", largeur: 10 }, { libelle: "Précision", largeur: 50 }],
      lignes: capture.chiffres.map((chiffre) => {
        const nombre = lireNombreAffiche(chiffre.valeur);
        return [chiffre.libelle, nombre ? nombre.valeur : chiffre.valeur.trim() || null, chiffre.unite.trim() || null, chiffre.precision.trim() || null];
      }),
      notes: ["Une valeur vide est INCONNUE à l'écran — ce n'est pas zéro."],
    });
  }

  capture.tableaux.forEach((tableau, index) => {
    const lignes = tableau.lignes.filter(ligneUtile);
    if (lignes.length === 0) return;
    const [entete, ...corps] = lignes;
    const largeur = Math.max(...lignes.map((ligne) => ligne.length));
    feuilles.push({
      feuille: tableau.titre || `Tableau ${index + 1}`,
      titre: `${capture.titre} — ${tableau.titre || `tableau ${index + 1}`}`,
      precisions,
      colonnes: Array.from({ length: largeur }, (_, colonne) => ({ libelle: entete[colonne]?.trim() ?? "" })),
      lignes: corps.map((ligne) => Array.from({ length: largeur }, (_, colonne) => cellule(ligne[colonne] ?? ""))),
    });
  });

  return feuilles;
}

/** Le nombre de lignes de données d'une capture : ce que la trace annonce. */
export function lignesDeLaCapture(capture: CapturePage): number {
  return capture.chiffres.length + capture.tableaux.reduce((total, tableau) => total + Math.max(0, tableau.lignes.filter(ligneUtile).length - 1), 0);
}
