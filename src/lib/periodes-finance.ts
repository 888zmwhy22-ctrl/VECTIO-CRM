/**
 * =============================================================================
 *  Les périodes de l'espace Finance (Finance v2, décision de Louis du 07/12/2026)
 * =============================================================================
 *  Une VUE (jour, semaine, mois, trimestre, semestre, année), une PLAGE (le
 *  nombre de périodes montrées) et une date de FIN : la plage est faite des N
 *  périodes qui finissent par celle qui contient cette date. ← → déplacent la
 *  fin d'une plage entière.
 *
 *  Fonctions pures, sans base ni horloge : l'heure se transmet (piège connu).
 *  Les dates se construisent en heure LOCALE (`new Date(a, m, j)`) — jamais
 *  en millisecondes ajoutées, qu'un passage à l'heure d'été décalerait.
 *
 *  Ce fichier ne calcule aucun montant (règle 21) : il découpe le temps, et
 *  `pilotage.ts` demande les chiffres de chaque morceau.
 * =============================================================================
 */

export const VUES_FINANCE = ["JOUR", "SEMAINE", "MOIS", "TRIMESTRE", "SEMESTRE", "ANNEE"] as const;
export type VueFinance = (typeof VUES_FINANCE)[number];

export const LIBELLES_VUES: Record<VueFinance, string> = {
  JOUR: "Jour",
  SEMAINE: "Semaine",
  MOIS: "Mois",
  TRIMESTRE: "Trimestre",
  SEMESTRE: "Semestre",
  ANNEE: "Année",
};

/** Les plages proposées par vue ; la première de la liste n'est pas forcément le défaut. */
export const PLAGES: Record<VueFinance, readonly number[]> = {
  JOUR: [7, 14, 31],
  SEMAINE: [4, 13, 26],
  MOIS: [3, 6, 12, 24],
  TRIMESTRE: [4, 8],
  SEMESTRE: [2, 4],
  ANNEE: [3, 5],
};

export const PLAGE_PAR_DEFAUT: Record<VueFinance, number> = {
  JOUR: 14,
  SEMAINE: 13,
  MOIS: 12,
  TRIMESTRE: 4,
  SEMESTRE: 4,
  ANNEE: 3,
};

/**
 * Les vues dont les périodes sont faites de MOIS ENTIERS. Les charges, les
 * coûts réels (paie) et les CRA sont mensuels : en Jour et en Semaine, ce qui
 * en dépend ne se calcule pas — l'écran le dit en une ligne.
 */
export function vueEnMoisEntiers(vue: VueFinance): boolean {
  return vue !== "JOUR" && vue !== "SEMAINE";
}

const NOMS_MOIS_COURTS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const NOMS_PLAGE: Record<VueFinance, [string, string]> = {
  JOUR: ["jour", "jours"],
  SEMAINE: ["semaine", "semaines"],
  MOIS: ["mois", "mois"],
  TRIMESTRE: ["trimestre", "trimestres"],
  SEMESTRE: ["semestre", "semestres"],
  ANNEE: ["année", "années"],
};

export type PeriodeFinance = {
  /** Clé stable, lisible dans l'adresse et les contrôles (« 2026-03 », « 2026-T1 », « 2026-S10 »…). */
  cle: string;
  libelle: string;
  /** Premier instant de la période. */
  du: Date;
  /** Dernier instant de la période. */
  au: Date;
};

/** Le premier jour de la période qui contient `date`. */
function debutDePeriode(vue: VueFinance, date: Date): Date {
  const a = date.getFullYear();
  const m = date.getMonth();
  switch (vue) {
    case "JOUR":
      return new Date(a, m, date.getDate());
    case "SEMAINE": {
      // Lundi de la semaine (norme ISO) : dimanche = 0 devient 6.
      const ecart = (date.getDay() + 6) % 7;
      return new Date(a, m, date.getDate() - ecart);
    }
    case "MOIS":
      return new Date(a, m, 1);
    case "TRIMESTRE":
      return new Date(a, m - (m % 3), 1);
    case "SEMESTRE":
      return new Date(a, m < 6 ? 0 : 6, 1);
    case "ANNEE":
      return new Date(a, 0, 1);
  }
}

/** Le début de la période située `n` périodes après celle qui commence à `debut`. */
function decaler(vue: VueFinance, debut: Date, n: number): Date {
  const a = debut.getFullYear();
  const m = debut.getMonth();
  const j = debut.getDate();
  switch (vue) {
    case "JOUR":
      return new Date(a, m, j + n);
    case "SEMAINE":
      return new Date(a, m, j + 7 * n);
    case "MOIS":
      return new Date(a, m + n, 1);
    case "TRIMESTRE":
      return new Date(a, m + 3 * n, 1);
    case "SEMESTRE":
      return new Date(a, m + 6 * n, 1);
    case "ANNEE":
      return new Date(a + n, 0, 1);
  }
}

/** Le numéro ISO d'une semaine, et l'année à laquelle elle appartient. */
function semaineIso(lundi: Date): { annee: number; numero: number } {
  const jeudi = new Date(lundi.getFullYear(), lundi.getMonth(), lundi.getDate() + 3);
  const premierJanvier = new Date(jeudi.getFullYear(), 0, 1);
  const jours = Math.round(
    (Date.UTC(jeudi.getFullYear(), jeudi.getMonth(), jeudi.getDate()) -
      Date.UTC(premierJanvier.getFullYear(), 0, 1)) /
      86_400_000,
  );
  return { annee: jeudi.getFullYear(), numero: Math.floor(jours / 7) + 1 };
}

const deux = (n: number) => String(n).padStart(2, "0");

function decrire(vue: VueFinance, debut: Date): { cle: string; libelle: string } {
  const a = debut.getFullYear();
  const m = debut.getMonth();
  switch (vue) {
    case "JOUR":
      return { cle: `${a}-${deux(m + 1)}-${deux(debut.getDate())}`, libelle: `${debut.getDate()} ${NOMS_MOIS_COURTS[m]} ${a}` };
    case "SEMAINE": {
      const { annee, numero } = semaineIso(debut);
      return { cle: `${annee}-S${deux(numero)}`, libelle: `Sem. ${numero} · ${debut.getDate()} ${NOMS_MOIS_COURTS[m]} ${a}` };
    }
    case "MOIS":
      return { cle: `${a}-${deux(m + 1)}`, libelle: `${NOMS_MOIS_COURTS[m]} ${a}` };
    case "TRIMESTRE":
      return { cle: `${a}-T${m / 3 + 1}`, libelle: `T${m / 3 + 1} ${a}` };
    case "SEMESTRE":
      return { cle: `${a}-S${m < 6 ? 1 : 2}`, libelle: `${m < 6 ? "1er" : "2e"} sem. ${a}` };
    case "ANNEE":
      return { cle: `${a}`, libelle: `${a}` };
  }
}

/** Les `plage` périodes qui finissent par celle qui contient `fin`, de la plus ancienne à la plus récente. */
export function periodesFinance(vue: VueFinance, plage: number, fin: Date): PeriodeFinance[] {
  const derniere = debutDePeriode(vue, fin);
  return Array.from({ length: plage }, (_, i) => {
    const du = decaler(vue, derniere, i - plage + 1);
    const suivante = decaler(vue, du, 1);
    const au = new Date(suivante.getFullYear(), suivante.getMonth(), suivante.getDate(), 0, 0, 0, -1);
    return { ...decrire(vue, du), du, au };
  });
}

/** La date de fin de la plage voisine : ← (`sens` −1) ou → (+1), d'une plage entière. */
export function finDecalee(vue: VueFinance, plage: number, fin: Date, sens: -1 | 1): Date {
  return decaler(vue, debutDePeriode(vue, fin), sens * plage);
}

/** « 12 derniers mois » si la plage finit aujourd'hui, sinon « 12 mois ». */
export function libellePlage(vue: VueFinance, plage: number, finitAujourdhui: boolean): string {
  const [un, plusieurs] = NOMS_PLAGE[vue];
  if (plage === 1) return finitAujourdhui ? `${un === "année" ? "Cette" : "Ce"} ${un}` : `1 ${un}`;
  if (!finitAujourdhui) return `${plage} ${plusieurs}`;
  const feminin = vue === "SEMAINE" || vue === "ANNEE";
  return `${plage} ${feminin ? "dernières" : "derniers"} ${plusieurs}`;
}

/** La période qui contient `date` est-elle la même que celle qui contient `autre` ? */
export function memePeriode(vue: VueFinance, date: Date, autre: Date): boolean {
  return debutDePeriode(vue, date).getTime() === debutDePeriode(vue, autre).getTime();
}

/** Lit une vue venue de l'adresse ; `MOIS` sinon. */
export function lireVue(valeur: string | undefined): VueFinance {
  return (VUES_FINANCE as readonly string[]).includes(valeur ?? "") ? (valeur as VueFinance) : "MOIS";
}

/** Lit une plage venue de l'adresse : une des plages proposées pour la vue, sinon son défaut. */
export function lirePlage(vue: VueFinance, valeur: string | undefined): number {
  const n = Number(valeur);
  return PLAGES[vue].includes(n) ? n : PLAGE_PAR_DEFAUT[vue];
}

/** Lit une date « AAAA-MM-JJ » venue de l'adresse, en heure locale ; `null` sinon. */
export function lireDateFin(valeur: string | undefined): Date | null {
  const trouve = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valeur ?? "");
  if (!trouve) return null;
  const [a, m, j] = [Number(trouve[1]), Number(trouve[2]), Number(trouve[3])];
  if (a < 2000 || a > 2100) return null;
  const date = new Date(a, m - 1, j);
  return date.getMonth() === m - 1 && date.getDate() === j ? date : null;
}

/** Une date en « AAAA-MM-JJ », pour l'adresse. */
export function ecrireDateFin(date: Date): string {
  return `${date.getFullYear()}-${deux(date.getMonth() + 1)}-${deux(date.getDate())}`;
}

/**
 * Le sens d'un écart « à date − prévu », pour la couleur du tableau court
 * (Finance lisible, 08/12/2026). Plus est toujours mieux : CA, marge,
 * occupation, EBITDA, EBIT. Un écart sous la précision affichée — 50 € pour
 * un montant, qui s'affiche en dixièmes de k€ — est NUL : on ne colore pas en
 * rouge un « -0 k€ ». `null` : pas d'écart à lire.
 */
export function sensDeLEcart(ecart: number | null, montant: boolean): "positif" | "negatif" | "nul" | null {
  if (ecart === null) return null;
  if (montant && Math.abs(ecart) < 5_000) return "nul";
  return ecart > 0 ? "positif" : ecart < 0 ? "negatif" : "nul";
}
