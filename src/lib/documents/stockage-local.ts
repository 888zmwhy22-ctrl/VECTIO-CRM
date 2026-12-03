/**
 * =============================================================================
 *  Stockage local des documents (développement)
 * =============================================================================
 *  Les fichiers sont rangés dans `.documents/<candidat>/<document><extension>`,
 *  à la racine du projet (exclu de Git : ce sont des données personnelles).
 *
 *  SÉCURITÉ : aucun chemin n'est jamais construit à partir d'un nom fourni par
 *  l'utilisateur. La clé ne contient que deux identifiants générés par
 *  l'application et une extension vérifiée, et elle est contrôlée à chaque
 *  lecture : une clé trafiquée en base (« ../../.env ») ne pourrait rien
 *  ouvrir hors du dossier.
 * =============================================================================
 */

import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { StockageDocuments } from "./stockage";

/**
 * Racine du stockage. Surchargeable par DOSSIER_DOCUMENTS : les tests écrivent
 * dans un dossier temporaire, jamais dans `.documents/`.
 */
export function racineDocuments(): string {
  return (
    process.env.DOSSIER_DOCUMENTS ??
    path.join(/*turbopackIgnore: true*/ process.cwd(), ".documents")
  );
}

/**
 * Forme exacte d'une clé : « identifiant/identifiant.extension », ou, depuis
 * le lot 11a, « MISTRAL/GRH/CV/2026/C-0142/identifiant.extension ». Un dossier
 * n'a que lettres, chiffres, « - » et « _ » : ni « . », donc jamais « .. ».
 */
const FORME_CLE = /^(?:[A-Za-z0-9_-]+\/){1,10}[a-z0-9]+\.[a-z0-9]{2,5}$/i;

/** Un morceau du chemin de classement, ramené à ce que la clé accepte. */
function dossierSur(morceau: string): string {
  const propre = morceau
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return propre === "" ? "sans-nom" : propre.slice(0, 60);
}
const FORME_IDENTIFIANT = /^[a-z0-9]+$/i;

/**
 * Cette clé désigne-t-elle un fichier du stockage local ? Une clé SharePoint
 * est un identifiant d'élément, sans « / » : les deux formes ne se confondent
 * pas, et c'est ce qui rend l'envoi du jour J reprenable là où il s'est arrêté.
 */
export function estCleLocale(cle: string): boolean {
  return FORME_CLE.test(cle);
}

// `turbopackIgnore` : sans ce commentaire, le build ne sait pas jusqu'où ces
// chemins calculés peuvent mener, et embarque TOUT le dossier du projet dans
// l'application déployée — dossier `.documents/` compris, avec ses CV.

function cheminSur(cle: string): string {
  if (!FORME_CLE.test(cle)) throw new Error("Clé de document invalide.");

  const racine = path.resolve(/*turbopackIgnore: true*/ racineDocuments());
  const chemin = path.resolve(racine, cle);
  // Double verrou : même une clé de forme correcte ne sort pas de la racine.
  if (!chemin.startsWith(racine + path.sep)) throw new Error("Clé de document invalide.");
  return chemin;
}

export function stockageLocal(): StockageDocuments {
  return {
    async deposer({ candidatId, documentId, extension, contenu, chemin: classement }) {
      if (!FORME_IDENTIFIANT.test(candidatId) || !FORME_IDENTIFIANT.test(documentId)) {
        throw new Error("Identifiant de document invalide.");
      }
      // Lot 11a : la même arborescence que SharePoint, pour que la recette la montre.
      const dossier = classement ? classement.split("/").filter(Boolean).map(dossierSur).join("/") : candidatId;
      const cle = `${dossier}/${documentId}${extension.toLowerCase()}`;
      const chemin = cheminSur(cle);
      await mkdir(path.dirname(chemin), { recursive: true });
      await writeFile(chemin, contenu);
      return cle;
    },

    async lire(cle) {
      return new Uint8Array(await readFile(/*turbopackIgnore: true*/ cheminSur(cle)));
    },

    async effacer(cle) {
      await rm(cheminSur(cle), { force: true });
    },

    async effacerDossier(candidatId) {
      if (!FORME_IDENTIFIANT.test(candidatId)) throw new Error("Identifiant invalide.");
      const dossier = path.join(
        /*turbopackIgnore: true*/ path.resolve(/*turbopackIgnore: true*/ racineDocuments()),
        candidatId,
      );
      await rm(/*turbopackIgnore: true*/ dossier, {
        recursive: true,
        force: true,
      });
    },
  };
}
