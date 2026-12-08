/**
 * =============================================================================
 *  Recherche de profils : le CV et les commentaires (fonctions pures)
 * =============================================================================
 *  Lot « Recherche de profils par l'IA » (décisions de Louis du 08/12/2026).
 *  La recherche de profils d'un besoin (lot 19) lit aussi, pour TOUTE la base
 *  — candidats en process et en veille, consultants en intercontrat — le
 *  texte complet de leur CV et leurs commentaires : notes de la fiche,
 *  comptes rendus d'entretien, sujet et compte rendu de leurs échanges.
 *
 *  Deux usages, deux exigences :
 *    - LES RÈGLES (`motsTrouves`) lisent le CV ET les commentaires, et ne
 *      font que COMPTER des mots : rien n'en sort, la raison dit seulement
 *      « dont N lues dans le CV ou les commentaires ».
 *    - CLAUDE ne reçoit que le CV (`cvPourIa`) : sans nom, sans coordonnées,
 *      sans montant. JAMAIS LES COMMENTAIRES (décision de Louis du
 *      08/12/2026) : ils citent des collègues, des clients, des managers,
 *      sans « M. » ni « Mme », et aucun remplacement ne les retrouve à coup
 *      sûr. Ils restent dans le CRM.
 *
 *  Ni IA, ni réseau, ni base : ce fichier se teste seul.
 * =============================================================================
 */

import { normaliser } from "@/lib/utils";
import { pseudonymiserCv } from "@/lib/dossier-competences";

/** Ce que le CRM lit d'un profil, au-delà de ses compétences et de son poste. */
export type TextesLus = {
  /** Le texte du dernier CV lu, ou `null`. */
  cv: string | null;
  /** Les commentaires, du plus récent au plus ancien. */
  commentaires: string[];
};

/**
 * Combien de mots du besoin se trouvent sur la FICHE (compétences, poste), et
 * combien SEULEMENT dans le CV ou les commentaires. Un mot compte une fois :
 * sur la fiche s'il y est, sinon dans les textes lus.
 */
export function motsTrouves(
  mots: readonly string[],
  fiche: string,
  lus: TextesLus | null,
): { surLaFiche: number; dansLesTextes: number } {
  const texteFiche = normaliser(fiche);
  const texteLu = lus
    ? normaliser([lus.cv ?? "", ...lus.commentaires].join(" "))
    : "";
  let surLaFiche = 0;
  let dansLesTextes = 0;
  for (const mot of mots) {
    if (texteFiche.includes(mot)) surLaFiche += 1;
    else if (texteLu && contientLeMot(texteLu, mot)) dansLesTextes += 1;
  }
  return { surLaFiche, dansLesTextes };
}

/**
 * Dans un long texte, un mot court ne doit pas se trouver au milieu d'un
 * autre : « go » n'est pas dans « google ». Sur la fiche, on garde la
 * comparaison d'avant (lot 19), écrite par une personne pour ça.
 */
function contientLeMot(texte: string, mot: string): boolean {
  const motif = mot.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\p{L}\\p{N}])${motif}(?![\\p{L}\\p{N}])`, "u").test(
    texte,
  );
}

// -----------------------------------------------------------------------------
//  Ce qui part vers Claude : le CV seulement
// -----------------------------------------------------------------------------

/**
 * Le CV part COMPLET (décision de Louis du 08/12/2026) : ce plafond n'est
 * qu'un garde-fou contre un texte aberrant (un PDF qui répète ses pages),
 * environ quatre mille jetons — au-delà de tout CV réel lu jusqu'ici. Vingt
 * CV au plafond restent sous le coût annoncé par clic.
 */
export const CV_POUR_IA_MAX = 15_000;

/**
 * Un montant : « 55 k€ », « 52 000 € », « 600 euros », « 45K », et ce qui suit
 * un mot de rémunération (« TJM 550 », « salaire : 48 000 »). Une
 * rémunération ne part jamais, même écrite dans un CV.
 */
const MONTANT = /\d[\d\s.,]*\s*(?:k\s*€|k\s*eur(?:os?)?\b|keur\b|€|eur(?:os?)?\b|k\b)/giu;
const APRES_REMUNERATION =
  /\b(tjm|taux journalier|salaire|r[ée]mun[ée]ration|pr[ée]tentions?|package|fixe|variable|brut|net)(\s*(?:de|:|à|a|=|actuel|souhait[ée]e?s?)?\s*)\d[\d\s.,]*/giu;

export function sansMontants(texte: string): string {
  return texte.replace(APRES_REMUNERATION, "$1$2[montant]").replace(MONTANT, "[montant]");
}

/**
 * Le CV d'un profil, prêt à partir : pseudonymisé comme au lot 20 (trigramme,
 * ni email, ni numéro, ni profil en ligne, ni adresse), sans montant, tronqué.
 */
export function cvPourIa(texte: string | null, identite: { prenom: string; nom: string }, code: string): string | null {
  if (!texte?.trim()) return null;
  const propre = sansMontants(pseudonymiserCv(texte, identite, code))
    .replace(/\s+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!propre) return null;
  return propre.length > CV_POUR_IA_MAX ? `${propre.slice(0, CV_POUR_IA_MAX)}…` : propre;
}
