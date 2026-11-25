/**
 * =============================================================================
 *  La famille de direction d'une personne : déclarée, sinon DÉDUITE (lot
 *  « Intelligence de compte »)
 * =============================================================================
 *  POURQUOI UNE DÉDUCTION : les contacts existants n'ont pas de famille de
 *  direction — le champ est né avec ce lot. Sans elle, la première carte de
 *  chaque compte n'aurait été que des « trous », alors que le poste dit déjà
 *  « Directeur des systèmes d'information » ou « Chief Data Officer ». Une
 *  carte qui crie tout le temps ne se lit plus (règle 20).
 *
 *  LA DÉDUCTION NE S'ÉCRIT JAMAIS : elle se calcule à l'affichage, et la
 *  famille DÉCLARÉE l'emporte toujours. L'écran dit qu'elle est déduite ; un
 *  clic la confirme ou la corrige. Une seule fonction, lue par la carte, ses
 *  trous et le score (règle 21).
 *
 *  Fonctions PURES, testées sans base.
 * =============================================================================
 */

import { normaliser } from "@/lib/utils";
import type { FamilleDirection } from "@/lib/referentiels";

/**
 * Les motifs, DANS L'ORDRE où on les essaie : le premier qui reconnaît le
 * texte l'emporte. Mot pour mot (`\b`), sur un texte sans accents ni
 * majuscules. La direction générale passe en dernier : « directeur des
 * systèmes d'information groupe » est un DSI, pas un DG.
 */
const MOTIFS: readonly [FamilleDirection, RegExp][] = [
  ["DSI", /\b(dsi|dosi|cio|cto|rssi|ciso|it|systemes? d ?information|informatique|infrastructures?|infra|devops|cloud|cybersecurite|securite informatique)\b/],
  ["DATA_DIGITAL", /\b(data|donnees|digital|digitale|numerique|cdo|ia|intelligence artificielle|analytics|bi)\b/],
  ["ACHATS", /\b(achats?|acheteur|acheteuse|procurement|purchasing|referencement fournisseurs?)\b/],
  ["RH", /\b(rh|drh|ressources humaines|talents?|recrutement|people|hr)\b/],
  ["FINANCE", /\b(finance|finances|financier|financiere|daf|cfo|comptabilite|controle de gestion)\b/],
  ["DIRECTION_GENERALE", /\b(ceo|pdg|dg|dga|coo|president|presidente|directeur general|directrice generale|direction generale)\b/],
];

/** La famille qu'un texte (poste ou service) laisse reconnaître, ou rien. */
function familleDuTexte(texte: string | null | undefined): FamilleDirection | null {
  if (!texte) return null;
  // L'apostrophe et la ponctuation séparent des mots : « d'information ».
  const propre = normaliser(texte).replace(/[^a-z0-9]+/g, " ");
  for (const [famille, motif] of MOTIFS) {
    if (motif.test(propre)) return famille;
  }
  return null;
}

/**
 * La famille DÉDUITE d'une personne : de son poste d'abord, qui dit ce
 * qu'elle FAIT ; de son service ensuite, qui dit où elle est rangée — un DSI
 * rattaché à la direction générale est un DSI.
 */
export function familleDeduite(personne: { intitulePoste: string | null; departement: string | null }): FamilleDirection | null {
  return familleDuTexte(personne.intitulePoste) ?? familleDuTexte(personne.departement);
}

/** La famille qui COMPTE : la déclarée, sinon la déduite — et laquelle des deux. */
export function familleEffective(personne: {
  familleDirection: string | null;
  intitulePoste: string | null;
  departement: string | null;
}): { famille: string | null; deduite: boolean } {
  if (personne.familleDirection) return { famille: personne.familleDirection, deduite: false };
  const deduite = familleDeduite(personne);
  return { famille: deduite, deduite: deduite !== null };
}

/**
 * « DSI en place » (score de compte, décision du 25/11/2026) : une fonction
 * DSI, RSSI, CTO ou directeur informatique — c'est-à-dire, ici, une personne
 * dont la famille (déclarée ou déduite) est la DSI.
 */
export function estALaDsi(personne: {
  familleDirection: string | null;
  intitulePoste: string | null;
  departement: string | null;
}): boolean {
  return familleEffective(personne).famille === "DSI";
}
