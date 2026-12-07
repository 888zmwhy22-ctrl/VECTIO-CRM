/**
 * =============================================================================
 *  Ce que coûte un appel à Claude (lot 20) — fonctions pures
 * =============================================================================
 *  LE TARIF EST ÉCRIT ICI, PAS LU CHEZ ANTHROPIC : le CRM n'interroge aucune
 *  API de facturation. Il est en CENTIMES DE DOLLAR PAR MILLION DE JETONS, ce
 *  qui garde des entiers (règle 27) jusqu'au prix d'une lecture de cache
 *  (0,10 $ = 10). Un million de jetons à N centimes coûte N centimes, donc
 *  un jeton coûte N/100 millionième de dollar : le coût se calcule en
 *  millionièmes, arrondis au-dessus — on surestime d'un millionième plutôt
 *  que de laisser filer le plafond.
 *
 *  UN MODÈLE SANS TARIF NE S'APPELLE PAS : son coût serait inconnu, donc le
 *  plafond ne tiendrait plus. Le service refuse et dit d'ajouter le tarif
 *  ici. Changer de modèle (`IA_MODELE`) est donc aussi un commit.
 *
 *  Tarifs publics d'Anthropic au 07/12/2026.
 * =============================================================================
 */

export type Tarif = {
  entree: number;
  sortie: number;
  lectureCache: number;
  ecritureCache: number;
};

/** En centimes de dollar par million de jetons. */
export const TARIFS_IA: Readonly<Record<string, Tarif>> = {
  // Décision de Louis du 07/12/2026 : le modèle du CRM.
  "claude-sonnet-5-5": { entree: 200, sortie: 1000, lectureCache: 10, ecritureCache: 250 },
  "claude-haiku-5-5": { entree: 10, sortie: 50, lectureCache: 1, ecritureCache: 13 },
};

export function tarifDu(modele: string): Tarif | null {
  return TARIFS_IA[modele] ?? null;
}

export type Consommation = {
  jetonsEntree: number;
  jetonsSortie: number;
  jetonsLectureCache?: number | null;
  jetonsEcritureCache?: number | null;
};

/** Le coût d'un appel, en millionièmes de dollar, ou `null` sans tarif. */
export function coutEnMicrodollars(modele: string, consommation: Consommation): number | null {
  const tarif = tarifDu(modele);
  if (!tarif) return null;
  const centiemes =
    consommation.jetonsEntree * tarif.entree +
    consommation.jetonsSortie * tarif.sortie +
    (consommation.jetonsLectureCache ?? 0) * tarif.lectureCache +
    (consommation.jetonsEcritureCache ?? 0) * tarif.ecritureCache;
  return Math.ceil(centiemes / 100);
}

export type EtatPlafond = "NORMAL" | "ALERTE" | "ATTEINT";

/**
 * Où en est le mois. ATTEINT dès que la somme touche le plafond : l'appel
 * suivant ne part pas. ALERTE dès qu'elle touche le montant d'alerte (80 $
 * pour 100 $, décision de Louis du 07/12/2026). Un plafond à zéro ferme
 * tout, ce qui est voulu — c'est la façon la plus simple de couper Claude
 * sans livraison.
 */
export function etatDuPlafond(consommeMicrodollars: number, plafondDollars: number, alerteDollars: number): EtatPlafond {
  if (consommeMicrodollars >= plafondDollars * 1_000_000) return "ATTEINT";
  if (consommeMicrodollars >= alerteDollars * 1_000_000) return "ALERTE";
  return "NORMAL";
}

/** « 12,34 $ » : arrondi au centime supérieur, pour ne jamais sous-annoncer. */
export function dollarsEnClair(microdollars: number): string {
  const centimes = Math.ceil(microdollars / 10_000);
  return `${(centimes / 100).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $`;
}
