/**
 * =============================================================================
 *  Stockage des documents — l'interface unique
 * =============================================================================
 *  CV, dossiers de compétences, contrats, titres de séjour : les fichiers ne
 *  vont JAMAIS dans la base de données (docs/VISION.md, section 6). Ils vivent
 *  dans un stockage de documents, et la base ne garde qu'un identifiant opaque.
 *
 *    - en développement : un dossier local, `.documents/` ;
 *    - en ligne (lot 3b) : SharePoint, via Microsoft Graph, un dossier par
 *      candidat.
 *
 *  CE FICHIER EST LE SEUL QUI SAIT LEQUEL EST UTILISÉ (principe 10). Le reste
 *  du code appelle `stockageDocuments()` et ne connaît que l'interface
 *  ci-dessous. Le jour de la mise en ligne, on change la variable
 *  STOCKAGE_DOCUMENTS, pas le code.
 * =============================================================================
 */

import { stockageLocal } from "./stockage-local";
import { stockageSharePoint } from "./stockage-sharepoint";

export type DepotDocument = {
  candidatId: string;
  documentId: string;
  /** « .pdf », « .docx »… — déjà vérifiée par le service. */
  extension: string;
  /** Nom lisible du dossier du candidat (SharePoint) ; ignoré en local. */
  nomDossier: string;
  /** Nom lisible du fichier (SharePoint) ; ignoré en local. */
  nomFichier: string;
  typeMime: string;
  contenu: Uint8Array;
};

export interface StockageDocuments {
  /** Range le fichier ; renvoie l'identifiant opaque à garder en base. */
  deposer(depot: DepotDocument): Promise<string>;
  /** Contenu du fichier désigné par son identifiant. */
  lire(cle: string): Promise<Uint8Array>;
  /** Efface un fichier. Seule l'anonymisation d'un candidat l'appelle. */
  effacer(cle: string): Promise<void>;
  /**
   * Efface le dossier entier d'un candidat. Son NOM contient l'identité de la
   * personne : l'anonymisation doit le faire disparaître avec les fichiers.
   */
  effacerDossier(candidatId: string, nomDossier: string): Promise<void>;
}

export type TypeStockage = "local" | "sharepoint";

export function typeStockage(): TypeStockage {
  return process.env.STOCKAGE_DOCUMENTS === "sharepoint" ? "sharepoint" : "local";
}

export function stockageDocuments(): StockageDocuments {
  return typeStockage() === "sharepoint" ? stockageSharePoint() : stockageLocal();
}
