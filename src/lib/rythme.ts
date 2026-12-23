/**
 * =============================================================================
 *  Le rythme : avancement d'un objectif, couleur d'une case (lot 10b)
 * =============================================================================
 *  Ce que « Ma journée » et le tableau de bord DISENT d'un chiffre — « Dans
 *  les clous », une case verte — se décide ici, dans des
 *  fonctions PURES : aucune requête, aucune date lue en douce. Elles se
 *  testent sans base, et deux écrans qui jugeraient chacun « en retard » à
 *  leur façon finiraient par se contredire (même raisonnement que la
 *  règle 21 pour les chiffres).
 *
 *  LE TEMPS SE COMPTE EN JOURS OUVRÉS : du lundi au vendredi, fériés
 *  français retirés (`src/lib/calendrier.ts`) — les mêmes jours que ceux sur
 *  lesquels les objectifs se répartissent. Un lundi matin, une semaine n'est
 *  pas « à 3/7 », elle commence ; et la semaine du 11 novembre fait quatre
 *  jours, pour son rythme comme pour son objectif.
 *
 *  AUCUNE MÉMOIRE : tout se recalcule à l'affichage (règle 20). La jauge de
 *  charge (« Focus besoins », « Agenda à remplir ») et ses trois seuils sont
 *  retirés le 23/12/2026 : plus aucun écran ne les montrait.
 * =============================================================================
 */

import { calendrier, type Calendrier } from "@/lib/calendrier";
import { cleJour } from "@/lib/periodes";
import { joursEntre } from "@/lib/missions";

// -----------------------------------------------------------------------------
//  Jours ouvrés
// -----------------------------------------------------------------------------

/** Les jours ouvrés entre deux dates, bornes comprises (calendrier par défaut si absent). */
export function joursOuvresEntre(debut: Date, fin: Date, cal: Calendrier = calendrier()): number {
  return cal.joursOuvres(cleJour(debut), cleJour(fin));
}

/**
 * La part ÉCOULÉE d'une période, entre 0 et 1, en jours ouvrés — aujourd'hui
 * compris : le soir venu, la journée est faite, et le matin on la doit déjà.
 * Une période passée vaut 1, une période à venir 0.
 */
export function prorataEcoule(debut: Date, fin: Date, maintenant: Date, cal: Calendrier = calendrier()): number {
  if (maintenant > fin) return 1;
  if (maintenant < debut) return 0;
  const total = joursOuvresEntre(debut, fin, cal);
  if (total === 0) return 1;
  return Math.min(1, joursOuvresEntre(debut, maintenant, cal) / total);
}

// -----------------------------------------------------------------------------
//  Le petit mot d'une jauge
// -----------------------------------------------------------------------------

export type CodeMotDEtat = "ATTEINT" | "EN_AVANCE" | "DANS_LES_CLOUS" | "A_RATTRAPER" | "NON_ATTEINT";

export type MotDEtat = {
  code: CodeMotDEtat;
  libelle: string;
  /** Le ton du badge, pris dans la palette du thème actif. */
  ton: "succes" | "attention" | "danger";
};

const MOTS: Record<CodeMotDEtat, MotDEtat> = {
  ATTEINT: { code: "ATTEINT", libelle: "Objectif atteint, bravo", ton: "succes" },
  EN_AVANCE: { code: "EN_AVANCE", libelle: "En avance sur le rythme", ton: "succes" },
  DANS_LES_CLOUS: { code: "DANS_LES_CLOUS", libelle: "Dans les clous", ton: "succes" },
  A_RATTRAPER: { code: "A_RATTRAPER", libelle: "À rattraper", ton: "attention" },
  NON_ATTEINT: { code: "NON_ATTEINT", libelle: "Non atteint", ton: "danger" },
};

/** Au-delà de ce rapport au rythme attendu, on est « en avance ». */
export const SEUIL_AVANCE = 1.1;
/** En deçà, on est « à rattraper ». */
export const SEUIL_RATTRAPAGE = 0.9;

/**
 * Le petit mot sous une jauge. LE POSITIF EST DIT AUTANT QUE LE RETARD :
 * trois mots sur quatre sont des encouragements, et c'est voulu (lot 10b).
 *
 * On compare au RYTHME, pas à la cible : à mi-mois, 40 % de l'objectif est
 * un retard, 60 % une avance. Une période close ne se rattrape plus — elle
 * est atteinte ou non.
 */
export function motDEtat(realise: number, cible: number, prorata: number): MotDEtat {
  if (cible <= 0 || realise >= cible) return MOTS.ATTEINT;
  if (prorata >= 1) return MOTS.NON_ATTEINT;
  const attendu = cible * prorata;
  // Le premier jour, rien n'est encore « dû » : on n'accable personne à 9 h.
  if (attendu <= 0) return MOTS.DANS_LES_CLOUS;
  const rapport = realise / attendu;
  if (rapport >= SEUIL_AVANCE) return MOTS.EN_AVANCE;
  if (rapport >= SEUIL_RATTRAPAGE) return MOTS.DANS_LES_CLOUS;
  return MOTS.A_RATTRAPER;
}

// -----------------------------------------------------------------------------
//  La couleur d'une case de la grille
// -----------------------------------------------------------------------------

/**
 * LE DÉGRADÉ D'UNE CASE (23/12/2026, décision de Louis) : cinq bandes du
 * rouge au vert selon la part de l'objectif tenue — plus de saut brutal entre
 * « en voie » et « en retard ». Les bandes, de la plus basse à la plus haute :
 */
export const BANDES_CASE = ["TRES_EN_RETARD", "EN_RETARD", "A_MI_CHEMIN", "PRESQUE", "ATTEINT"] as const;
export type BandeCase = (typeof BANDES_CASE)[number];
export type EtatCase = BandeCase | "NEUTRE" | "PLANIFIE";

/**
 * Les seuils, en part de ce qui était attendu : sous 25 % rouge, puis orange
 * jusqu'à 50 %, ambre jusqu'à 75 %, vert clair jusqu'à 100 %, vert au-delà.
 */
export const SEUILS_BANDES: readonly { bande: BandeCase; depuis: number }[] = [
  { bande: "ATTEINT", depuis: 1 },
  { bande: "PRESQUE", depuis: 0.75 },
  { bande: "A_MI_CHEMIN", depuis: 0.5 },
  { bande: "EN_RETARD", depuis: 0.25 },
  { bande: "TRES_EN_RETARD", depuis: 0 },
];

/**
 * LA COULEUR D'UNE CASE — le seul endroit où elle se décide (règle 21) : la
 * grille d'activité et le point hebdo l'appellent. Réalisé ÷ objectif, au
 * prorata du temps écoulé pour la semaine en cours. Sans objectif, la case
 * reste neutre — elle montre un nombre, elle ne juge pas. Le premier jour,
 * rien n'est encore dû : on n'accable personne à 9 h (vert clair, ou vert
 * si quelque chose est déjà fait).
 */
export function etatCase(valeur: number, objectif: number | null, prorata: number): EtatCase {
  if (objectif === null) return "NEUTRE";
  if (objectif <= 0) return valeur > 0 ? "ATTEINT" : "NEUTRE";
  if (valeur >= objectif) return "ATTEINT";
  const attendu = objectif * Math.max(0, Math.min(1, prorata));
  if (attendu <= 0) return valeur > 0 ? "ATTEINT" : "PRESQUE";
  const part = valeur / attendu;
  return SEUILS_BANDES.find((seuil) => part >= seuil.depuis)!.bande;
}

/**
 * Le taux de transformation « planifié → effectué » : les rendez-vous qui ont
 * eu lieu, rapportés à tous ceux qui tombaient dans la période (annulés et
 * non honorés compris). `null` sans rendez-vous planifié : 0 sur 0 n'est pas
 * un taux de 0 %. La semaine en cours compte aussi les rendez-vous encore à
 * venir : son taux monte jusqu'au vendredi.
 */
export function tauxDeTransformation(effectues: number, planifies: number): number | null {
  if (planifies <= 0) return null;
  return Math.min(1, effectues / planifies);
}

// -----------------------------------------------------------------------------
//  Lire une valeur d'objectif
// -----------------------------------------------------------------------------

/**
 * Une valeur dans l'unité de son indicateur (règle 27 : centimes et
 * centièmes ne se divisent qu'à l'affichage). `compact` donne « 68 k€ » pour
 * le centre d'une jauge, où « 68 000 € » ne tient pas.
 */
export function formaterValeurIndicateur(
  unite: "NOMBRE" | "CENTIMES" | "CENTIEMES",
  valeur: number,
  compact = false,
): string {
  // UNE DÉCIMALE POUR LES PETITES VALEURS (lot « Objectifs : cohérence ») :
  // 0,2 D+ par semaine se lit, « 0 » mentirait. Au-delà de cent, l'unité
  // suffit — 47,6 cold calls ne dit rien de plus que 48.
  if (unite === "NOMBRE") {
    return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: Math.abs(valeur) < 100 ? 1 : 0 }).format(valeur);
  }
  const enUnites = valeur / 100;
  if (unite === "CENTIEMES") return enUnites.toLocaleString("fr-FR", { maximumFractionDigits: 2 });
  if (compact && Math.abs(enUnites) >= 1000) {
    return `${(enUnites / 1000).toLocaleString("fr-FR", { maximumFractionDigits: Math.abs(enUnites) >= 100_000 ? 0 : 1 })} k€`;
  }
  return `${new Intl.NumberFormat("fr-FR").format(Math.round(enUnites))} €`;
}

// -----------------------------------------------------------------------------
//  Un besoin à réveiller (lot 10d)
// -----------------------------------------------------------------------------

/**
 * Au-delà de ce nombre de jours CIVILS sans action, un besoin du pipeline
 * est « à réveiller ». Civils et non ouvrés : un client qu'on n'a pas relancé
 * depuis le jeudi précédent l'a remarqué, week-end compris.
 */
export const JOURS_SANS_ACTION = 5;

export type AlerteBesoin = {
  code: "SANS_ACTION" | "SANS_PROCHAINE_ACTION";
  libelle: string;
};

/**
 * Ce que la carte d'un besoin crie, et donc ce que retient le filtre
 * « Seulement les besoins à réveiller » : les deux disent la même chose.
 *
 * Seuls les besoins ENCORE DANS LE PIPELINE (ouvert, shooté, RT, R+) sont
 * jugés : un besoin démarré ou clos n'a plus d'action à attendre.
 *
 * `derniereAction` est la plus récente des traces du besoin — un échange, un
 * positionnement qui bouge, sa création —, jamais sa date de modification :
 * le recalcul automatique du statut la fait avancer sans que personne n'ait
 * rien fait.
 */
export function alertesDuBesoin(
  besoin: { statut: string; derniereAction: Date; prochaineAction: Date | null },
  maintenant: Date,
): AlerteBesoin[] {
  if (!["OUVERT", "SHOOTE", "RT", "R_PLUS"].includes(besoin.statut)) return [];
  const alertes: AlerteBesoin[] = [];
  const jours = joursEntre(besoin.derniereAction, maintenant);
  if (jours >= JOURS_SANS_ACTION) {
    alertes.push({ code: "SANS_ACTION", libelle: `Sans action depuis ${jours} j` });
  }
  if (!besoin.prochaineAction) {
    alertes.push({ code: "SANS_PROCHAINE_ACTION", libelle: "Pas de prochaine action" });
  }
  return alertes;
}
