/**
 * =============================================================================
 *  Un CRA saisi et un CRA de Payfit pour le même mois : un seul compte
 * =============================================================================
 *  `enregistrerCra` refuse de SAISIR un CRA quand Payfit en a déjà remonté un
 *  pour ce consultant et ce mois. Le sens inverse n'était pas gardé (audit
 *  « Business first », 07/12/2026) : une synchronisation Payfit arrivée APRÈS
 *  une saisie — et rapprochée de son consultant — ajoutait ses jours à ceux
 *  de la saisie. Le mois comptait deux fois.
 *
 *  On ne retire rien en base (règle 26 : un miroir se resynchronise, il ne se
 *  range pas) : chaque LECTURE de CRA passe ses lignes ici. La saisie garde la
 *  main — elle porte sa mission et ses HNO, que Payfit ne connaît pas — et la
 *  ligne de Payfit reste visible, en lecture seule, sur l'écran de saisie.
 * =============================================================================
 */

import { SOURCE_SAISIE } from "@/lib/referentiels";

type LigneCra = { candidatId: string | null; mois: string; sourceExterne: string };

/** Les lignes de CRA, sans celles d'un outil qu'une saisie du même consultant et du même mois éclipse. */
export function sansCraEnDouble<T extends LigneCra>(lignes: readonly T[]): T[] {
  const saisis = new Set(
    lignes.filter((l) => l.sourceExterne === SOURCE_SAISIE && l.candidatId).map((l) => `${l.candidatId}:${l.mois}`),
  );
  if (saisis.size === 0) return [...lignes];
  return lignes.filter((l) => l.sourceExterne === SOURCE_SAISIE || !saisis.has(`${l.candidatId}:${l.mois}`));
}
