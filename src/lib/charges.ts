/**
 * LES CHARGES DÉTAILLÉES — le calcul, sans base (lot « Charges détaillées »).
 *
 * Une société a des POSTES (loyer, voitures, honoraires…), chacun d'un type :
 * EXPLOITATION (descend l'EBITDA) ou AMORTISSEMENT (ne descend que l'EBIT).
 * Chaque poste a un montant par mois.
 *
 * Trois règles, écrites ici UNE fois parce que l'écran des charges et l'espace
 * Finance doivent dire la même chose (règle 21) :
 *
 *  - UN MOIS EST SAISI dès qu'un poste actif y porte un montant (zéro compris).
 *    Une ligne vide ne compte pas : effacer tous les montants d'un mois le
 *    rend de nouveau « à proposer ».
 *  - UN MOIS NON SAISI REPREND LE DERNIER MOIS SAISI, poste par poste
 *    (décision de Louis) — sans les postes retirés depuis. C'est une
 *    PROPOSITION : rien n'est écrit tant que personne n'a confirmé ou saisi.
 *  - UN POSTE RETIRÉ (`retireDepuis`) ne compte plus à partir de ce mois ; les
 *    mois d'avant le gardent, montants compris. On ne supprime rien (règle 8).
 */

import { decalerMois, type Mois } from "@/lib/finance/valeurs";
import type { ChargesDuMois } from "@/lib/finance";
import type { TypePosteCharge } from "@/lib/referentiels";

export type PostePourCalcul = {
  id: string;
  type: TypePosteCharge | string;
  /** Premier mois où le poste ne compte plus ; `null` = toujours actif. */
  retireDepuis: Mois | null;
};

export type MontantPourCalcul = {
  posteId: string;
  mois: Mois;
  montantCentimes: number | null;
};

/** Le poste compte-t-il pour ce mois ? */
export function posteActif(poste: Pick<PostePourCalcul, "retireDepuis">, mois: Mois): boolean {
  return poste.retireDepuis === null || mois < poste.retireDepuis;
}

/** Les montants, rangés par mois puis par poste. */
function indexer(montants: readonly MontantPourCalcul[]): Map<Mois, Map<string, number | null>> {
  const index = new Map<Mois, Map<string, number | null>>();
  for (const ligne of montants) {
    const duMois = index.get(ligne.mois) ?? new Map<string, number | null>();
    duMois.set(ligne.posteId, ligne.montantCentimes);
    index.set(ligne.mois, duMois);
  }
  return index;
}

function moisSaisi(postes: readonly PostePourCalcul[], duMois: Map<string, number | null> | undefined, mois: Mois): boolean {
  if (!duMois) return false;
  return postes.some((poste) => posteActif(poste, mois) && (duMois.get(poste.id) ?? null) !== null);
}

export type MontantsDuMois = {
  /** Le montant de chaque poste ACTIF ce mois-là ; `null` = rien. */
  valeurs: Map<string, number | null>;
  /** Le mois n'est pas saisi : les valeurs sont celles de `proposeDepuis`, à confirmer. */
  propose: boolean;
  /** Le mois saisi dont la proposition est tirée. */
  proposeDepuis: Mois | null;
};

/**
 * Les montants d'un mois : saisis, sinon proposés depuis le dernier mois
 * saisi avant lui, sinon rien.
 */
export function montantsDuMois(
  postes: readonly PostePourCalcul[],
  montants: readonly MontantPourCalcul[],
  mois: Mois,
): MontantsDuMois {
  return montantsDuMoisIndexes(postes, indexer(montants), mois);
}

function montantsDuMoisIndexes(
  postes: readonly PostePourCalcul[],
  index: Map<Mois, Map<string, number | null>>,
  mois: Mois,
): MontantsDuMois {
  const actifs = postes.filter((poste) => posteActif(poste, mois));
  const lire = (source: Map<string, number | null> | undefined) =>
    new Map(actifs.map((poste) => [poste.id, source?.get(poste.id) ?? null] as const));
  if (moisSaisi(postes, index.get(mois), mois)) {
    return { valeurs: lire(index.get(mois)), propose: false, proposeDepuis: null };
  }
  const precedent = [...index.keys()]
    .filter((m) => m < mois)
    .sort()
    .reverse()
    .find((m) => moisSaisi(postes, index.get(m), m));
  if (!precedent) return { valeurs: lire(undefined), propose: false, proposeDepuis: null };
  return { valeurs: lire(index.get(precedent)), propose: true, proposeDepuis: precedent };
}

export type TotauxCharges = {
  exploitationCentimes: number;
  amortissementsCentimes: number;
  totalCentimes: number;
};

/** Les trois totaux d'un mois : par type, et ensemble. Une ligne vide ne compte pas. */
export function totauxDesCharges(postes: readonly PostePourCalcul[], valeurs: ReadonlyMap<string, number | null>): TotauxCharges {
  let exploitationCentimes = 0;
  let amortissementsCentimes = 0;
  for (const poste of postes) {
    const montant = valeurs.get(poste.id) ?? null;
    if (montant === null) continue;
    if (poste.type === "AMORTISSEMENT") amortissementsCentimes += montant;
    else exploitationCentimes += montant;
  }
  return { exploitationCentimes, amortissementsCentimes, totalCentimes: exploitationCentimes + amortissementsCentimes };
}

/**
 * Les charges de chaque mois, du premier mois saisi à `jusquAu` : la base de
 * l'EBITDA et de l'EBIT de l'espace Finance (`chargesAuProrata`). Un mois
 * proposé porte `proposees` — l'espace Finance le dit « estimé ». Avant le
 * premier mois saisi, rien : les charges y sont INCONNUES, jamais zéro.
 */
export function chargesParMois(
  postes: readonly PostePourCalcul[],
  montants: readonly MontantPourCalcul[],
  jusquAu: Mois,
): Map<Mois, ChargesDuMois> {
  const index = indexer(montants);
  const saisis = [...index.keys()].filter((mois) => mois <= jusquAu && moisSaisi(postes, index.get(mois), mois)).sort();
  const resultat = new Map<Mois, ChargesDuMois>();
  if (saisis.length === 0) return resultat;
  for (let mois = saisis[0]; mois <= jusquAu; mois = decalerMois(mois, 1)) {
    const lu = montantsDuMoisIndexes(postes, index, mois);
    const totaux = totauxDesCharges(postes, lu.valeurs);
    resultat.set(mois, {
      chargesExploitationCentimes: totaux.exploitationCentimes,
      amortissementsCentimes: totaux.amortissementsCentimes,
      ...(lu.propose ? { proposees: true } : {}),
    });
  }
  return resultat;
}
