/**
 * =============================================================================
 *  Service — lire les CV déjà déposés (lot « Recherche de profils par l'IA »)
 * =============================================================================
 *  Un CV déposé depuis ce lot porte son texte lu (`Document.texteCv`, écrit
 *  par `rangerFichierCandidat`). Ceux d'avant ne le portent pas : la
 *  recherche de profils ne les lit donc pas encore. Ce service les lit, PAR
 *  LOTS, à la demande d'une personne — un bouton d'Administration › IA.
 *
 *  POURQUOI UN BOUTON ET PAS UNE REPRISE AUTOMATIQUE : rien ne se réveille
 *  tout seul (règle 20), et une migration ne lit pas des fichiers rangés dans
 *  SharePoint. Le geste est idempotent — un CV déjà lu n'est pas relu — et
 *  se relance tant qu'il en reste.
 *
 *  UNE DONNÉE TECHNIQUE : le texte est dérivé du fichier, il ne se saisit pas
 *  et ne se journalise pas (comme `sourceExterneId`, règle 25). Il est vidé
 *  avec le fichier à l'anonymisation (`rgpd-candidats.ts`).
 * =============================================================================
 */

import path from "node:path";
import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { stockageDocuments } from "@/lib/documents/stockage";
import { texteDuCv } from "@/lib/services/documents";
import { exigerPermission } from "@/lib/services/droits";
import {
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";

/** Un lot : assez pour avancer, assez peu pour qu'un clic réponde vite. */
export const CV_PAR_LOT = 100;

/** Les CV encore à lire : déposés, non archivés, fichier présent, jamais lus. */
const CV_A_LIRE = {
  type: "CV",
  ...ACTIF,
  fichierEffaceLe: null,
  texteCv: null,
  candidatId: { not: null },
} as const;

export async function compterCvALire(): Promise<number> {
  return db.document.count({ where: CV_A_LIRE });
}

export type BilanLectureCv = {
  lus: number;
  /** Lus, mais sans texte à en tirer : un CV scanné, un format inconnu. */
  sansTexte: number;
  /** Absents du stockage : NOMMÉS par leur nombre, et laissés à relire. */
  introuvables: number;
  restants: number;
};

/**
 * Lit les `CV_PAR_LOT` CV suivants. Permission `ACTIVER_CLAUDE` (COSMIC
 * FOUNDER) : c'est la page où elle s'exerce, et ce geste prépare ce que
 * Claude recevra. Rien en « voir comme » (`exigerPermission`).
 */
export async function lireLesCvDejaDeposes(
  contexte: Contexte,
): Promise<ResultatService<BilanLectureCv>> {
  const refus = exigerPermission(contexte, "ACTIVER_CLAUDE");
  if (refus) return refus;

  const documents = await db.document.findMany({
    where: CV_A_LIRE,
    orderBy: { creeLe: "desc" },
    take: CV_PAR_LOT,
    select: { id: true, cleStockage: true, nomFichier: true },
  });

  const stockage = stockageDocuments();
  let lus = 0;
  let sansTexte = 0;
  let introuvables = 0;
  for (const document of documents) {
    let contenu: Uint8Array;
    try {
      contenu = await stockage.lire(document.cleStockage);
    } catch (erreur) {
      // Une panne de stockage ne doit pas marquer le CV « lu, vide » pour
      // toujours : il reste à lire, et le bilan le dit.
      console.error("CV illisible dans le stockage", document.id, erreur);
      introuvables += 1;
      continue;
    }
    // « .pdf », comme `verifierFichierDocument` l'écrit au dépôt.
    const extension = path.extname(document.nomFichier).toLowerCase();
    const texte = await texteDuCv({ contenu, extension });
    // Conditionnel : un dépôt concurrent qui aurait déjà écrit le texte gagne.
    await db.document.updateMany({
      where: { id: document.id, texteCv: null },
      data: { texteCv: texte },
    });
    lus += 1;
    if (!texte) sansTexte += 1;
  }

  return reussite({
    lus,
    sansTexte,
    introuvables,
    restants: await compterCvALire(),
  });
}
