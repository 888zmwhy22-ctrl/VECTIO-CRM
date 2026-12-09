/**
 * =============================================================================
 *  Les exports réservés (lot 12)
 * =============================================================================
 *  Ce qui sort du CRM en fichier — une liste, une analyse — est réservé à
 *  `EXPORTER_DONNEES` et laisse une ligne au journal (Traces d'accès). Ce
 *  catalogue est la seule liste de ce qui peut s'exporter : la trace le
 *  nomme, l'écran des traces le relit.
 *
 *  N'Y FIGURENT PAS les documents d'une fiche (PTF, contrat, dossier de
 *  compétences) : ils se téléchargent par qui voit la fiche, sans permission
 *  de plus — ce sont des pièces, pas des extractions.
 * =============================================================================
 */

export const EXPORTS_RESERVES = [
  { valeur: "PROSPECTION", libelle: "Base de prospection" },
  { valeur: "COMPTES", libelle: "Liste des comptes" },
  { valeur: "CONTACTS", libelle: "Liste des contacts" },
  { valeur: "TABLEAU_ACTIVITE", libelle: "Tableau de bord" },
  { valeur: "TABLEAU_BUSINESS", libelle: "Tableau de bord — Business" },
  { valeur: "TABLEAU_RECRUTEMENT", libelle: "Tableau de bord — Recrutement" },
  { valeur: "TABLEAU_FINANCE", libelle: "Tableau de bord — Finance" },
  { valeur: "TABLEAU_VARIABLE", libelle: "Tableau de bord — Variable" },
  { valeur: "OBJECTIFS", libelle: "Pilotage — Objectifs" },
  { valeur: "POINT_HEBDO", libelle: "Pilotage — Point hebdo" },
  { valeur: "REVUE_DIRECTION", libelle: "Revue de direction" },
  { valeur: "INDICATEURS_QUALITE", libelle: "Indicateurs qualité (MGT-TAB-001)" },
] as const;

export type ExportReserve = (typeof EXPORTS_RESERVES)[number]["valeur"];

export const FORMATS_EXPORT = [
  { valeur: "EXCEL", libelle: "Excel" },
  { valeur: "PDF", libelle: "PDF" },
] as const;

export type FormatExport = (typeof FORMATS_EXPORT)[number]["valeur"];

export function estExportReserve(valeur: string): valeur is ExportReserve {
  return EXPORTS_RESERVES.some((entree) => entree.valeur === valeur);
}

export function libelleExport(valeur: string): string {
  return EXPORTS_RESERVES.find((entree) => entree.valeur === valeur)?.libelle ?? valeur;
}

/** Le nom d'un fichier exporté : sans espace ni accent, horodaté. */
export function nomFichierExport(base: string, extension: "xlsx" | "csv", maintenant: Date): string {
  // L'heure de Paris, celle que lit la personne — pas l'UTC de `toISOString`.
  const deux = (nombre: number) => String(nombre).padStart(2, "0");
  const horodatage = `${maintenant.getFullYear()}-${deux(maintenant.getMonth() + 1)}-${deux(maintenant.getDate())}-${deux(maintenant.getHours())}-${deux(maintenant.getMinutes())}`;
  return `vectio-${base}-${horodatage}.${extension}`;
}

/** Les paramètres d'une liste, sans sa pagination : l'export part entier. */
export function requeteSansPage(parametres: Record<string, string | string[] | undefined>): string {
  const requete = new URLSearchParams();
  for (const [cle, valeur] of Object.entries(parametres)) {
    if (cle === "page" || cle === "onglet" || valeur === undefined) continue;
    for (const une of Array.isArray(valeur) ? valeur : [valeur]) requete.append(cle, une);
  }
  return requete.toString();
}
