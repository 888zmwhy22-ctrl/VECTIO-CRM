/**
 * =============================================================================
 *  La moulinette TJM — calcul pur (lot « Moulinette TJM »)
 * =============================================================================
 *  Le fichier Excel de Louis, en quatre blocs : un salarié (coût, tarif de
 *  référence, marge d'un prix de vente), un freelance (les mêmes), une
 *  augmentation de TJM, et l'inverse — d'un coût journalier au salaire.
 *
 *  LE COÛT N'EST PAS RECALCULÉ ICI : il vient de `coutJournalierSalarie`
 *  (`src/lib/cout-employeur.ts`), celui de la fiche mission, des tableaux de
 *  bord et du variable (règle 44). Deux formules finiraient par diverger d'un
 *  arrondi, et la moulinette annoncerait une marge que la mission démentirait.
 *  L'inverse est écrit ici, comme l'exact contraire de ce calcul : un test
 *  vérifie l'aller-retour.
 *
 *  DIFFÉRENCES VOULUES AVEC L'EXCEL (décision de Louis) :
 *    · le nombre de mois de salaire est un paramètre (12 par défaut) ;
 *    · formation, prime d'expérience et frais de mission ENTRENT dans le coût ;
 *    · l'inverse retombe exactement sur le salaire de départ ;
 *    · tout vient des Paramètres financiers, rien n'est écrit en dur.
 *
 *  LA MARGE SE LIT SUR LE PRIX DE VENTE : (prix − coût) ÷ prix. Un objectif
 *  de 40 % donne donc un tarif = coût ÷ 0,6, pas coût × 1,4.
 *
 *  Entiers seulement (règle 27) : centimes, centièmes de pour cent et
 *  centièmes de mois. Un seul arrondi par résultat, au plus proche, la demie
 *  s'éloignant de zéro — une marge négative s'arrondit comme une positive.
 * =============================================================================
 */

import { coutJournalierSalarie, fraisAnnuels, fraisParJour, type CoutJournalier, type FraisSupplementaires, type ParametresCout } from "@/lib/cout-employeur";

const DIX_MILLE = BigInt(10_000);

/** Division entière arrondie au plus proche, la demie loin de zéro. */
function arrondi(numerateur: bigint, denominateur: bigint): bigint {
  const negatif = numerateur < BigInt(0) !== denominateur < BigInt(0);
  const n = numerateur < BigInt(0) ? -numerateur : numerateur;
  const d = denominateur < BigInt(0) ? -denominateur : denominateur;
  const quotient = (n * BigInt(2) + d) / (d * BigInt(2));
  return negatif ? -quotient : quotient;
}

/** Ce que la moulinette lit des Paramètres financiers, en plus du coût. */
export type ParametresMoulinette = ParametresCout & {
  moisDeSalaireCentiemes: number;
  objectifMargeSalarieCentiemes: number;
  objectifMargeFreelanceCentiemes: number;
};

/** D'où vient le chiffre de départ : l'écran le nomme toujours. */
export type OrigineBase = "SALAIRE" | "PROPOSITION" | "PRETENTION" | "TJM_PROPOSE" | "TJM_PRETENTION";

export type BaseMoulinette = {
  paiement: "SALAIRE" | "TJM" | null;
  /** Le montant de départ : brut annuel (salarié) ou TJM (freelance), en centimes. */
  base: { origine: OrigineBase; centimes: number } | null;
  /** Vrai quand un salaire existe mais n'est pas visible ici (règle 19). */
  salaireReserve: boolean;
  parametres: ParametresMoulinette | null;
};

/** Un objectif de marge : un pourcentage du prix de vente, ou un montant par jour. */
export type ObjectifMarge = { mode: "POURCENT"; centiemes: number } | { mode: "EUROS"; centimes: number };

/** Un salaire MENSUEL devient un brut ANNUEL par le nombre de mois de salaire. */
export function brutAnnuelDepuisMensuel(mensuelCentimes: number, moisDeSalaireCentiemes: number): number {
  return Number(arrondi(BigInt(mensuelCentimes) * BigInt(moisDeSalaireCentiemes), BigInt(100)));
}

/** Et l'inverse, pour afficher l'équivalent mensuel d'un brut annuel. */
export function mensuelDepuisBrutAnnuel(brutAnnuelCentimes: number, moisDeSalaireCentiemes: number): number | null {
  if (moisDeSalaireCentiemes <= 0) return null;
  return Number(arrondi(BigInt(brutAnnuelCentimes) * BigInt(100), BigInt(moisDeSalaireCentiemes)));
}

/** Le coût journalier d'un SALARIÉ : le calcul de la règle 44, frais de la moulinette compris. */
export function coutSalarie(
  brutAnnuelCentimes: number | null,
  parametres: ParametresCout | null,
  frais: FraisSupplementaires = {},
): CoutJournalier {
  return coutJournalierSalarie(brutAnnuelCentimes, parametres, frais);
}

/**
 * Le coût journalier d'un FREELANCE ou d'un porté : son TJM d'achat, plus les
 * frais de mission par jour s'il y en a. Ni charges, ni structure : c'est une
 * facture, pas un salaire.
 */
export function coutFreelance(tjmAchatCentimes: number | null, fraisMissionCentimesParJour = 0): CoutJournalier {
  if (tjmAchatCentimes === null) return { connu: false, raison: "TJM_INCONNU" };
  return { connu: true, origine: "TJM_ACHAT", centimes: tjmAchatCentimes + fraisMissionCentimesParJour };
}

/**
 * Le TARIF DE RÉFÉRENCE : le prix de vente qui tient l'objectif.
 *   · en pour cent du prix de vente : coût ÷ (1 − objectif) ;
 *   · en euros par jour : coût + objectif.
 * `null` pour un objectif de 100 % ou plus : aucun prix ne le tient.
 */
export function tarifDeReference(coutCentimes: number, objectif: ObjectifMarge): number | null {
  if (objectif.mode === "EUROS") return coutCentimes + objectif.centimes;
  if (objectif.centiemes >= 10_000) return null;
  return Number(arrondi(BigInt(coutCentimes) * DIX_MILLE, DIX_MILLE - BigInt(objectif.centiemes)));
}

export type MargeBrute = {
  /** Prix de vente − coût, par jour, en centimes. Négative si l'on vend à perte. */
  centimes: number;
  /** En centièmes de % du PRIX DE VENTE ; `null` pour un prix nul. */
  pourcentCentiemes: number | null;
};

/** La marge brute d'un prix de vente, par jour. */
export function margeBrute(prixVenteCentimes: number, coutCentimes: number): MargeBrute {
  const centimes = prixVenteCentimes - coutCentimes;
  if (prixVenteCentimes === 0) return { centimes, pourcentCentiemes: null };
  return { centimes, pourcentCentiemes: Number(arrondi(BigInt(centimes) * DIX_MILLE, BigInt(prixVenteCentimes))) };
}

/** Une augmentation de TJM en pour cent : le nouveau TJM et l'écart. */
export function augmenter(tjmCentimes: number, pourcentCentiemes: number): { nouveauCentimes: number; ecartCentimes: number } {
  const nouveauCentimes = Number(arrondi(BigInt(tjmCentimes) * (DIX_MILLE + BigInt(pourcentCentiemes)), DIX_MILLE));
  return { nouveauCentimes, ecartCentimes: nouveauCentimes - tjmCentimes };
}

/** La variation d'un TJM à un autre, en centièmes de % de l'ancien ; `null` depuis zéro. */
export function variation(ancienCentimes: number, nouveauCentimes: number): number | null {
  if (ancienCentimes === 0) return null;
  return Number(arrondi(BigInt(nouveauCentimes - ancienCentimes) * DIX_MILLE, BigInt(ancienCentimes)));
}

/**
 * L'INVERSE : quel brut annuel donne ce coût journalier ? L'exact contraire de
 * `coutJournalierSalarie` — on retire les frais par jour, on remultiplie par
 * les jours facturables, on retire les frais annuels, puis on divise par les
 * coefficients de charges et de structure. `null` quand les frais seuls
 * dépassent déjà le coût visé, ou sans paramètres.
 */
export function salaireDepuisCoutJournalier(
  coutJournalierCentimes: number,
  parametres: ParametresCout | null,
  frais: FraisSupplementaires = {},
): number | null {
  if (!parametres) return null;
  const jours = parametres.joursOuvresParAn - parametres.joursCongesParAn;
  if (jours <= 0) return null;
  const parJour = coutJournalierCentimes - fraisParJour(parametres) - (frais.fraisMissionCentimesParJour ?? 0);
  const annuel = BigInt(parJour) * BigInt(jours) - BigInt(fraisAnnuels(parametres, frais));
  if (annuel <= BigInt(0)) return null;
  const coefficients = (DIX_MILLE + BigInt(parametres.tauxChargesCentiemes)) * (DIX_MILLE + BigInt(parametres.tauxStructureCentiemes));
  return Number(arrondi(annuel * DIX_MILLE * DIX_MILLE, coefficients));
}

/**
 * Le coefficient appliqué au brut, pour l'écran : « taux de charge 1,5 » au
 * sens de l'Excel de Louis. Charges 50 % et structure 20 % du coût chargé
 * donnent 1,5 × 1,2 = 1,8 — le « 1,5 + 0,3 » de l'Excel, écrit autrement.
 */
export function coefficientGlobal(parametres: ParametresCout): number {
  return ((10_000 + parametres.tauxChargesCentiemes) * (10_000 + parametres.tauxStructureCentiemes)) / 1e8;
}

/** L'objectif proposé par défaut, selon que la personne est payée au salaire ou au TJM. */
export function objectifParDefaut(parametres: ParametresMoulinette, paiement: "SALAIRE" | "TJM"): ObjectifMarge {
  return {
    mode: "POURCENT",
    centiemes: paiement === "SALAIRE" ? parametres.objectifMargeSalarieCentiemes : parametres.objectifMargeFreelanceCentiemes,
  };
}
