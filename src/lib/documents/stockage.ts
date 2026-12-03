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
import {
  inventaireSharePoint,
  stockageSharePoint,
  type InventaireDocuments,
} from "./stockage-sharepoint";

export type DepotDocument = {
  candidatId: string;
  documentId: string;
  /** « .pdf », « .docx »… — déjà vérifiée par le service. */
  extension: string;
  /** Nom lisible du dossier du candidat (SharePoint) ; ignoré en local. */
  nomDossier: string;
  /**
   * Lot 11a : le chemin de CLASSEMENT reçu par le document
   * (« MISTRAL/GRH/CV/2026/C-0142 »), fait de codes et d'une référence, jamais
   * d'un nom (D4). Présent, il remplace le dossier du candidat, en local comme
   * dans SharePoint ; absent (interrupteur éteint, aucune règle), rien ne change.
   */
  chemin?: string | null;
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

/**
 * LOT 3b, POINT I8 DE L'AUDIT : en PRODUCTION, aucun document ne se dépose
 * sur le disque de l'application. Ce disque n'est dans aucune sauvegarde, et
 * une fausse manipulation y est irréversible ; SharePoint, lui, a sa corbeille
 * et ses versions. Tant que SharePoint n'est pas branché en production, le
 * dépôt est REFUSÉ — un vrai CV ne peut donc pas y atterrir par oubli.
 *
 * La recette et le poste gardent le disque local : on y essaie, on n'y garde
 * rien de réel. Le transfert du jour J (documents de la base restaurée) LIT
 * ce disque ; il n'y dépose rien, et n'est donc pas concerné.
 */
export function refusDepotSansSharePoint(
  env: Partial<Record<string, string | undefined>> = process.env,
): string | null {
  if (env.ENVIRONNEMENT !== "prod") return null;
  if (env.STOCKAGE_DOCUMENTS === "sharepoint") return null;
  return "Les documents ne sont pas encore branchés sur SharePoint : le dépôt est fermé en production tant qu'ils ne le sont pas.";
}

export function typeStockage(): TypeStockage {
  return process.env.STOCKAGE_DOCUMENTS === "sharepoint" ? "sharepoint" : "local";
}

export function stockageDocuments(): StockageDocuments {
  return typeStockage() === "sharepoint" ? stockageSharePoint() : stockageLocal();
}

/**
 * Les deux stockages de l'envoi du jour J (`EXPLOITATION.md`, section 3,
 * étape 8) : la base restaurée pointe vers des fichiers déposés sur le disque
 * de l'application, et ils partent vers SharePoint.
 *
 * `null` tant que SharePoint n'est pas branché (étape 7 bis) : il n'y a alors
 * nulle part où envoyer. La source reste le disque local MÊME UNE FOIS
 * SharePoint branché — c'est tout l'objet de l'envoi —, d'où `DOSSIER_DOCUMENTS`
 * conservé dans les deux configurations de `infra/main.bicep`.
 */
export type StockagesDuTransfert = {
  source: StockageDocuments;
  cible: StockageDocuments;
  inventaire: InventaireDocuments;
};

export function stockagesDuTransfert(): StockagesDuTransfert | null {
  if (typeStockage() !== "sharepoint") return null;
  return { source: stockageLocal(), cible: stockageSharePoint(), inventaire: inventaireSharePoint() };
}
