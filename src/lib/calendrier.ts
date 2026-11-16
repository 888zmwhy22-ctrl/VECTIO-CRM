/**
 * =============================================================================
 *  Le calendrier des jours ouvrés : week-ends et jours fériés français
 * =============================================================================
 *  C'est sur lui que se répartissent les objectifs (lot « Objectifs :
 *  cohérence semaine, mois, année ») : un objectif est un RYTHME par jour
 *  ouvré, et la valeur d'une période vaut ce rythme multiplié par ses jours
 *  ouvrés. Deux écrans qui compteraient les jours ouvrés chacun à sa façon
 *  feraient diverger la semaine du mois — d'où un seul fichier.
 *
 *  LES FÉRIÉS SE CALCULENT, ILS NE SE SAISISSENT PAS. Les huit fêtes à date
 *  fixe s'écrivent une fois ; les trois fêtes mobiles (lundi de Pâques,
 *  Ascension, lundi de Pentecôte) se déduisent de Pâques, par l'algorithme
 *  grégorien dit « de Butcher ». Aucune liste à tenir à jour : c'était
 *  l'objection qui avait fait écarter les fériés jusqu'ici (`finance.ts`,
 *  `rythme.ts`), et elle ne tient plus.
 *
 *  LE LUNDI DE PENTECÔTE EST LE SEUL FÉRIÉ QUI SE RÈGLE : beaucoup
 *  d'entreprises en font leur journée de solidarité, donc un jour travaillé.
 *  Il est compté férié par défaut, et le réglage vit dans l'Administration.
 *  Le calendrier le reçoit en paramètre plutôt que de le lire en base : il
 *  reste PUR, et se teste sans base. Pas de fériés d'Alsace-Moselle
 *  (décision du 16/11/2026).
 *
 *  TOUT SE FAIT SUR DES TEXTES « AAAA-MM-JJ » et en jours entiers, jamais en
 *  heures : à l'heure d'été une journée fait 25 heures (piège connu), et une
 *  date à minuit de Paris est la veille en UTC. Les calculs internes passent
 *  par un NUMÉRO DE JOUR (jours depuis le 1er janvier 1970, en UTC), qui ne
 *  connaît ni fuseau ni heure d'été.
 * =============================================================================
 */

/** Ce que le calendrier a besoin de savoir des réglages. */
export type ReglagesCalendrier = {
  /**
   * Le lundi de Pentecôte de CETTE année est-il férié ? Par année, parce
   * qu'un changement de réglage ne doit pas réécrire les objectifs d'une
   * Pentecôte déjà passée. Absent : férié (le défaut).
   */
  lundiPentecoteFerie?: (annee: number) => boolean;
};

const MS_PAR_JOUR = 86_400_000;

/** Le numéro de jour d'un texte « AAAA-MM-JJ ». */
export function numeroDeJour(cle: string): number {
  const [annee, mois, jour] = cle.split("-").map(Number);
  return Date.UTC(annee, mois - 1, jour) / MS_PAR_JOUR;
}

/** Le texte « AAAA-MM-JJ » d'un numéro de jour. */
export function cleDeNumero(numero: number): string {
  return new Date(numero * MS_PAR_JOUR).toISOString().slice(0, 10);
}

/** Avance (ou recule) d'un nombre de jours civils. */
export function decalerJours(cle: string, jours: number): string {
  return cleDeNumero(numeroDeJour(cle) + jours);
}

/** 0 = dimanche … 6 = samedi, comme `Date.getDay()`. */
function jourDeLaSemaine(numero: number): number {
  // Le 1er janvier 1970 (numéro 0) était un jeudi.
  return (((numero + 4) % 7) + 7) % 7;
}

/**
 * Le dimanche de Pâques d'une année du calendrier grégorien (algorithme de
 * Meeus / Jones / Butcher). Exact pour toutes les années grégoriennes.
 */
export function dimancheDePaques(annee: number): string {
  const a = annee % 19;
  const b = Math.floor(annee / 100);
  const c = annee % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mois = Math.floor((h + l - 7 * m + 114) / 31);
  const jour = ((h + l - 7 * m + 114) % 31) + 1;
  return `${annee}-${String(mois).padStart(2, "0")}-${String(jour).padStart(2, "0")}`;
}

/** Un jour férié : sa date et son nom, pour l'afficher. */
export type JourFerie = { cle: string; libelle: string };

/**
 * Les jours fériés d'une année, dans l'ordre, week-ends compris (le 15 août
 * peut tomber un samedi : il reste férié, il ne retire simplement aucun jour
 * ouvré).
 */
export function joursFeries(annee: number, reglages: ReglagesCalendrier = {}): JourFerie[] {
  const paques = dimancheDePaques(annee);
  const date = (mois: number, jour: number) =>
    `${annee}-${String(mois).padStart(2, "0")}-${String(jour).padStart(2, "0")}`;

  const feries: JourFerie[] = [
    { cle: date(1, 1), libelle: "Jour de l'an" },
    { cle: decalerJours(paques, 1), libelle: "Lundi de Pâques" },
    { cle: date(5, 1), libelle: "Fête du Travail" },
    { cle: date(5, 8), libelle: "Victoire 1945" },
    { cle: decalerJours(paques, 39), libelle: "Ascension" },
    { cle: date(7, 14), libelle: "Fête nationale" },
    { cle: date(8, 15), libelle: "Assomption" },
    { cle: date(11, 1), libelle: "Toussaint" },
    { cle: date(11, 11), libelle: "Armistice 1918" },
    { cle: date(12, 25), libelle: "Noël" },
  ];
  if (reglages.lundiPentecoteFerie?.(annee) ?? true) {
    feries.push({ cle: decalerJours(paques, 50), libelle: "Lundi de Pentecôte" });
  }
  return feries.sort((x, y) => x.cle.localeCompare(y.cle));
}

/**
 * Le calendrier d'un jeu de réglages : il garde en mémoire les fériés de
 * chaque année déjà vue, parce qu'une répartition annuelle interroge le même
 * calendrier des centaines de fois.
 */
export function calendrier(reglages: ReglagesCalendrier = {}) {
  const parAnnee = new Map<number, Set<string>>();
  const feriesDe = (annee: number): Set<string> => {
    let feries = parAnnee.get(annee);
    if (!feries) {
      feries = new Set(joursFeries(annee, reglages).map((ferie) => ferie.cle));
      parAnnee.set(annee, feries);
    }
    return feries;
  };

  /** Vrai pour un jour du lundi au vendredi qui n'est pas férié. */
  const estOuvre = (cle: string): boolean => {
    const semaine = jourDeLaSemaine(numeroDeJour(cle));
    if (semaine === 0 || semaine === 6) return false;
    return !feriesDe(Number(cle.slice(0, 4))).has(cle);
  };

  /**
   * Les jours ouvrés entre deux dates, BORNES COMPRISES. Zéro si la fin
   * précède le début. On itère jour par jour : une formule fermée se
   * tromperait d'un jour à chaque borne, et une année n'en compte que 366.
   */
  const joursOuvres = (debut: string, fin: string): number => {
    let compte = 0;
    const dernier = numeroDeJour(fin);
    for (let numero = numeroDeJour(debut); numero <= dernier; numero += 1) {
      if (estOuvre(cleDeNumero(numero))) compte += 1;
    }
    return compte;
  };

  return { estOuvre, joursOuvres, feriesDe: (annee: number) => joursFeries(annee, reglages) };
}

export type Calendrier = ReturnType<typeof calendrier>;
