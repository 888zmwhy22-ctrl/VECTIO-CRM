/**
 * =============================================================================
 *  Les périodes écrites dans un CV ou un export LinkedIn (lot « Pré-remplissage »)
 * =============================================================================
 *  FONCTIONS PURES. Un mois se rend au format du CRM, « AAAA-MM » (le même que
 *  les expériences : une date à minuit de Paris serait la veille en UTC).
 *
 *  On lit ce que les gens écrivent vraiment : « septembre 2026 », « April
 *  2025 », « 03/2021 », « 2019 », et pour la fin « Present », « aujourd'hui »,
 *  « ce jour », « en cours ». Ce qu'on ne sait pas lire rend `null` : une
 *  période inventée serait pire qu'une période vide, qui se voit.
 * =============================================================================
 */

import { normaliser } from "@/lib/utils";

/** Mois en français et en anglais, sans accents, et leurs abréviations courantes. */
const MOIS: Record<string, number> = {
  janvier: 1, janv: 1, jan: 1, january: 1,
  fevrier: 2, fevr: 2, fev: 2, feb: 2, february: 2,
  mars: 3, mar: 3, march: 3,
  avril: 4, avr: 4, apr: 4, april: 4,
  mai: 5, may: 5,
  juin: 6, jun: 6, june: 6,
  juillet: 7, juil: 7, jul: 7, july: 7,
  aout: 8, aug: 8, august: 8,
  septembre: 9, sept: 9, sep: 9, september: 9,
  octobre: 10, oct: 10, october: 10,
  novembre: 11, nov: 11, november: 11,
  decembre: 12, dec: 12, december: 12,
};

const NOMS_DE_MOIS = Object.keys(MOIS).sort((a, b) => b.length - a.length).join("|");

/** Ce qui dit « encore en poste ». */
const EN_COURS = "presente?|aujourd'hui|aujourd’hui|ce jour|en cours|now|current|actuel(?:lement)?";

/** Un point de la période : « septembre 2026 », « 03/2021 », « 2019 ». */
const POINT = `(?:(?:${NOMS_DE_MOIS})\\.?\\s+\\d{4}|\\d{1,2}\\s*/\\s*\\d{4}|\\d{4})`;

/** Une période complète : « avril 2025 - juillet 2026 », « 2019 – Present ». */
export const MOTIF_PERIODE = new RegExp(
  `(?:depuis\\s+|since\\s+)?(${POINT})(?:(?:\\s*[-–—]\\s*|\\s+(?:a|au|to)\\s+)(${POINT}|${EN_COURS}))?`,
  "u",
);

export type Mois = { annee: number; mois: number };

/** « AAAA-MM ». */
export function versTexteMois(valeur: Mois): string {
  return `${valeur.annee}-${String(valeur.mois).padStart(2, "0")}`;
}

/** Un rang de mois, pour comparer et soustraire sans objet Date (fuseau). */
export function rangMois(valeur: Mois): number {
  return valeur.annee * 12 + (valeur.mois - 1);
}

export function moisDuRang(rang: number): Mois {
  return { annee: Math.floor(rang / 12), mois: (rang % 12) + 1 };
}

/** Le mois civil, lu à l'heure locale (l'application tourne à Paris). */
export function moisDe(date: Date): Mois {
  return { annee: date.getFullYear(), mois: date.getMonth() + 1 };
}

/**
 * Un point de période en mois. Une année seule vaut janvier pour un début et
 * décembre pour une fin : c'est ce qui donne la durée la plus honnête quand on
 * ne sait pas mieux.
 */
export function lirePoint(texte: string, role: "debut" | "fin"): Mois | null {
  const t = normaliser(texte).replace(/\.$/, "");
  const nomme = new RegExp(`^(${NOMS_DE_MOIS})\\.?\\s+(\\d{4})$`, "u").exec(t);
  if (nomme) return valide({ annee: Number(nomme[2]), mois: MOIS[nomme[1]] });
  const chiffre = /^(\d{1,2})\s*\/\s*(\d{4})$/.exec(t);
  if (chiffre) return valide({ annee: Number(chiffre[2]), mois: Number(chiffre[1]) });
  const annee = /^(\d{4})$/.exec(t);
  if (annee) return valide({ annee: Number(annee[1]), mois: role === "debut" ? 1 : 12 });
  return null;
}

function valide(valeur: Mois): Mois | null {
  if (valeur.mois < 1 || valeur.mois > 12) return null;
  if (valeur.annee < 1950 || valeur.annee > 2100) return null;
  return valeur;
}

function estEnCours(texte: string): boolean {
  return new RegExp(`^(?:${EN_COURS})$`, "u").test(normaliser(texte));
}

export type PeriodeLue = {
  debut: Mois | null;
  /** `null` : en cours (ou fin inconnue, voir `enCours`). */
  fin: Mois | null;
  enCours: boolean;
  /** La période telle qu'elle est écrite, pour la retirer de la ligne. */
  ecrit: string;
};

/**
 * La première période d'une ligne, ou `null`. Une année seule (« 2019 ») sans
 * fin n'est PAS une période : une ligne qui cite une année n'est pas pour
 * autant une expérience. « Depuis 2019 » en est une.
 */
export function lirePeriode(ligne: string): PeriodeLue | null {
  const trouve = MOTIF_PERIODE.exec(normaliser(ligne));
  if (!trouve) return null;
  const [ecrit, debutTexte, finTexte] = trouve;
  const depuis = /^(?:depuis|since)\s/.test(ecrit);
  if (!finTexte && !depuis) return null;

  const debut = lirePoint(debutTexte, "debut");
  if (!debut) return null;
  if (!finTexte) return { debut, fin: null, enCours: true, ecrit };
  if (estEnCours(finTexte)) return { debut, fin: null, enCours: true, ecrit };
  const fin = lirePoint(finTexte, "fin");
  if (!fin || rangMois(fin) < rangMois(debut)) return null;
  return { debut, fin, enCours: false, ecrit };
}

/**
 * Une durée LinkedIn, seule sur sa ligne : « 2 ans 8 mois », « 1 year »,
 * « 10 months ». En mois, ou `null` si la ligne dit autre chose.
 */
export function lireDuree(ligne: string): number | null {
  const t = normaliser(ligne).replace(/[()]/g, "").trim();
  const trouve = /^(?:(\d{1,2})\s*(?:ans?|years?|yrs?))?\s*(?:(\d{1,2})\s*(?:mois|months?|mos?))?$/.exec(t);
  if (!trouve || (!trouve[1] && !trouve[2])) return null;
  return Number(trouve[1] ?? 0) * 12 + Number(trouve[2] ?? 0);
}

/** Années pleines entre un mois et aujourd'hui. */
export function anneesDepuis(debut: Mois, maintenant: Date): number {
  return Math.floor((rangMois(moisDe(maintenant)) - rangMois(debut) + 1) / 12);
}
