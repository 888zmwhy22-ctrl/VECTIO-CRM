/**
 * =============================================================================
 *  Le calcul des objectifs à toutes les échelles (lot « Objectifs : cohérence »)
 * =============================================================================
 *  UN OBJECTIF EST UN RYTHME PAR JOUR OUVRÉ. Saisir « 3 / semaine », « 8 /
 *  mois » ou « 96 / an » revient à fixer ce rythme ; ce qu'un objectif vaut
 *  sur une semaine, un mois, un trimestre ou l'année est ce rythme multiplié
 *  par les jours ouvrés de la période (`src/lib/calendrier.ts`). Les jours
 *  ouvrés s'additionnent : les semaines d'un mois retombent EXACTEMENT sur le
 *  mois, et les mois sur l'année — par construction, pas par arrondi.
 *
 *    · SEMAINE : S ÷ 5 — le rythme d'une semaine pleine ; une semaine avec un
 *      férié en reçoit les quatre cinquièmes ;
 *    · MOIS : 12 × M ÷ jours ouvrés de l'année — saisir 10/12 par mois
 *      revient exactement à saisir 10 par an ; un mois court (mai, 17 jours)
 *      vaut moins que « 8 », un mois long plus ;
 *    · TRIMESTRE : 4 × T ÷ jours ouvrés de l'année ;
 *    · ANNÉE : le TOTAL de l'année (décision E du 16/11/2026). En cours
 *      d'année, le rythme des jours restants s'ajuste pour l'atteindre
 *      exactement, compte tenu de ce que le passé vaut déjà.
 *
 *  UN STOCK (ETP en mission) ne se répartit pas : le rythme EST le niveau
 *  visé, le même à toutes les échelles, lu au dernier jour de la période.
 *
 *  AUCUN ARRONDI : tout se calcule en FRACTIONS d'entiers (`bigint`). Un
 *  objectif de 10 D+ par an vaut 10/252 par jour en 2026 ; en flottant, la
 *  somme des 52 semaines ne retomberait pas sur 10. L'arrondi n'arrive qu'à
 *  l'affichage.
 *
 *  UNE MODIFICATION NE RÉÉCRIT PAS LE PASSÉ : elle ajoute une VERSION qui
 *  s'applique à partir du lundi de la semaine en cours. Les semaines déjà
 *  passées gardent leur rythme — celui de la grille d'activité, des points
 *  hebdo figés, des challenges clos.
 *
 *  LA MODULATION FUTURE (congés, saisonnalité) se branchera sur les jours
 *  ouvrés, et nulle part ailleurs : un jour de congé compterait zéro, un
 *  jour de basse saison 0,8. Le rythme resterait une valeur par « jour
 *  pondéré », et toutes les sommes resteraient exactes.
 *
 *  PUR : aucune requête, aucune date lue en douce. Le calendrier et
 *  « aujourd'hui » arrivent en paramètres.
 * =============================================================================
 */

import { estIndicateurQualite } from "@/lib/referentiels";
import { cleDeNumero, decalerJours, numeroDeJour, type Calendrier } from "@/lib/calendrier";

// -----------------------------------------------------------------------------
//  Fractions exactes
// -----------------------------------------------------------------------------

/** Une fraction irréductible, dénominateur strictement positif. */
export type Fraction = { readonly n: bigint; readonly d: bigint };

// Pas de littéraux `0n` : la cible de compilation du projet les refuse.
const B0 = BigInt(0);
const B1 = BigInt(1);

function puissanceDeDix(exposant: number): bigint {
  let resultat = B1;
  for (let i = 0; i < exposant; i += 1) resultat *= BigInt(10);
  return resultat;
}

function pgcd(a: bigint, b: bigint): bigint {
  let x = a < B0 ? -a : a;
  let y = b < B0 ? -b : b;
  while (y !== B0) [x, y] = [y, x % y];
  return x === B0 ? B1 : x;
}

export function fraction(n: bigint | number, d: bigint | number = B1): Fraction {
  let num = BigInt(n);
  let den = BigInt(d);
  if (den === B0) throw new Error("Fraction de dénominateur nul.");
  if (den < B0) [num, den] = [-num, -den];
  const g = pgcd(num, den);
  return { n: num / g, d: den / g };
}

export const ZERO = fraction(0);

export const plus = (a: Fraction, b: Fraction) => fraction(a.n * b.d + b.n * a.d, a.d * b.d);
export const moins = (a: Fraction, b: Fraction) => fraction(a.n * b.d - b.n * a.d, a.d * b.d);
export const fois = (a: Fraction, b: Fraction) => fraction(a.n * b.n, a.d * b.d);
export const divise = (a: Fraction, b: Fraction) => fraction(a.n * b.d, a.d * b.n);
export const egales = (a: Fraction, b: Fraction) => a.n === b.n && a.d === b.d;
export const comparer = (a: Fraction, b: Fraction): number => {
  const ecart = a.n * b.d - b.n * a.d;
  return ecart < B0 ? -1 : ecart > B0 ? 1 : 0;
};
export const somme = (valeurs: readonly Fraction[]) => valeurs.reduce(plus, ZERO);

/** Pour l'affichage et les comparaisons au réalisé — jamais pour stocker. */
export function enNombre(f: Fraction): number {
  return Number(f.n) / Number(f.d);
}

/**
 * Un nombre décimal tapé par un humain — « 12 », « 0,2 », « 12.5 » — en
 * fraction EXACTE. `null` pour ce qui n'est pas lisible : on refuse plutôt que
 * de deviner (même principe que `lireMontantCentimes`, règle 27).
 */
export function lireDecimal(texte: string): Fraction | null {
  const nettoye = texte.replace(/[\s  ]/g, "").replace(",", ".");
  const morceaux = /^(\d+)(?:\.(\d{1,6}))?$/.exec(nettoye);
  if (!morceaux) return null;
  const decimales = morceaux[2] ?? "";
  return fraction(BigInt(morceaux[1] + decimales), puissanceDeDix(decimales.length));
}

// -----------------------------------------------------------------------------
//  Les versions d'un objectif annuel
// -----------------------------------------------------------------------------

export type EchelleRythme = "SEMAINE" | "MOIS" | "TRIMESTRE" | "ANNEE";

export type VersionRythme = {
  /** Premier jour d'application, « AAAA-MM-JJ », dans l'année de l'objectif. */
  appliqueDepuis: string;
  /** Flux : par jour ouvré. Stock : le niveau. `null` : objectif retiré. */
  rythme: Fraction | null;
  prospectsSeulement: boolean;
};

export type ObjectifCalcul<V extends VersionRythme = VersionRythme> = {
  annee: number;
  nature: "FLUX" | "STOCK";
  /** Triées par date d'application croissante. */
  versions: readonly V[];
};

export function bornesAnnee(annee: number): { debut: string; fin: string } {
  return { debut: `${annee}-01-01`, fin: `${annee}-12-31` };
}

/** La version qui s'applique ce jour-là, ou `null` (avant la première, hors de l'année). */
export function versionEnVigueur<V extends VersionRythme>(objectif: ObjectifCalcul<V>, jour: string): V | null {
  if (Number(jour.slice(0, 4)) !== objectif.annee) return null;
  let retenue: V | null = null;
  for (const version of objectif.versions) {
    if (version.appliqueDepuis <= jour) retenue = version;
    else break;
  }
  return retenue;
}

/**
 * Ce qu'un objectif de FLUX vaut sur une période, bornes comprises. `null`
 * si aucune version active ne la touche : pas d'objectif n'est pas un
 * objectif de zéro.
 */
export function valeurFlux(objectif: ObjectifCalcul, debut: string, fin: string, cal: Calendrier): Fraction | null {
  const annee = bornesAnnee(objectif.annee);
  const du = debut > annee.debut ? debut : annee.debut;
  const au = fin < annee.fin ? fin : annee.fin;
  if (du > au) return null;

  let total = ZERO;
  let trouve = false;
  objectif.versions.forEach((version, i) => {
    if (version.rythme === null) return;
    const suivante = objectif.versions[i + 1];
    const debutVersion = version.appliqueDepuis > du ? version.appliqueDepuis : du;
    const finVersion = suivante ? decalerJours(suivante.appliqueDepuis, -1) : annee.fin;
    const finSegment = finVersion < au ? finVersion : au;
    if (debutVersion > finSegment) return;
    trouve = true;
    total = plus(total, fois(version.rythme, fraction(cal.joursOuvres(debutVersion, finSegment))));
  });
  return trouve ? total : null;
}

/**
 * Ce que vaut un objectif — un ou plusieurs objectifs annuels de la même
 * personne et du même indicateur — sur une période qui peut traverser le
 * 1er janvier.
 *
 * FLUX : la somme, année par année. STOCK : le niveau au DERNIER jour de la
 * période, comme le réalisé (`lireEtpEnMission`).
 */
export function valeurSurPeriode(
  objectifs: readonly ObjectifCalcul[],
  debut: string,
  fin: string,
  cal: Calendrier,
): Fraction | null {
  if (objectifs.length === 0) return null;
  if (objectifs[0].nature === "STOCK") {
    const objectif = objectifs.find((o) => o.annee === Number(fin.slice(0, 4)));
    return objectif ? (versionEnVigueur(objectif, fin)?.rythme ?? null) : null;
  }
  let total: Fraction | null = null;
  for (const objectif of objectifs) {
    const valeur = valeurFlux(objectif, debut, fin, cal);
    if (valeur !== null) total = plus(total ?? ZERO, valeur);
  }
  return total;
}

/**
 * La version à AFFICHER pour une période (« saisi : 8 / mois ») : celle en
 * vigueur à son dernier jour, à défaut la dernière qui a commencé dedans.
 */
export function versionAffichee<V extends VersionRythme>(
  objectifs: readonly ObjectifCalcul<V>[],
  debut: string,
  fin: string,
): V | null {
  const objectif = objectifs.find((o) => o.annee === Number(fin.slice(0, 4)));
  const aLaFin = objectif ? versionEnVigueur(objectif, fin) : null;
  if (aLaFin && aLaFin.rythme !== null) return aLaFin;
  let retenue: V | null = null;
  for (const o of objectifs) {
    for (const version of o.versions) {
      if (version.appliqueDepuis >= debut && version.appliqueDepuis <= fin && version.rythme !== null) {
        retenue = version;
      }
    }
  }
  return retenue ?? aLaFin;
}

// -----------------------------------------------------------------------------
//  Une saisie → un rythme
// -----------------------------------------------------------------------------

/** Le lundi de la semaine qui contient ce jour. */
export function lundiDe(jour: string): string {
  const numero = numeroDeJour(jour);
  // 1er janvier 1970 = jeudi : (numero + 3) % 7 vaut 0 un lundi.
  return cleDeNumero(numero - (((numero + 3) % 7) + 7) % 7);
}

/**
 * À partir de quand une saisie faite AUJOURD'HUI s'applique, pour l'objectif
 * d'une année : le lundi de la semaine en cours (borné au 1er janvier) ; le
 * 1er janvier pour une année à venir. Une année passée ne se modifie plus.
 */
export function depuisPourSaisie(annee: number, aujourdhui: string): { depuis: string } | { refus: string } {
  const anneeCourante = Number(aujourdhui.slice(0, 4));
  if (annee < anneeCourante) {
    return { refus: `L'année ${annee} est close : ses objectifs ne se modifient plus.` };
  }
  if (annee > anneeCourante) return { depuis: `${annee}-01-01` };
  const lundi = lundiDe(aujourdhui);
  return { depuis: lundi < `${annee}-01-01` ? `${annee}-01-01` : lundi };
}

/**
 * Le rythme qui correspond à une saisie. `versionsAvant` : les versions de la
 * même année qui s'appliquent AVANT `depuis` — elles ne bougent pas, et une
 * saisie à l'année doit en tenir compte.
 */
export function rythmeDeSaisie(p: {
  valeur: Fraction;
  echelle: EchelleRythme;
  nature: "FLUX" | "STOCK";
  annee: number;
  depuis: string;
  versionsAvant: readonly VersionRythme[];
  cal: Calendrier;
}): { rythme: Fraction } | { refus: string } {
  if (p.nature === "STOCK") return { rythme: p.valeur };

  const { debut, fin } = bornesAnnee(p.annee);
  const joursAnnee = fraction(p.cal.joursOuvres(debut, fin));
  switch (p.echelle) {
    case "SEMAINE":
      return { rythme: divise(p.valeur, fraction(5)) };
    case "MOIS":
      return { rythme: divise(fois(p.valeur, fraction(12)), joursAnnee) };
    case "TRIMESTRE":
      return { rythme: divise(fois(p.valeur, fraction(4)), joursAnnee) };
    case "ANNEE": {
      const restants = p.cal.joursOuvres(p.depuis, fin);
      if (restants === 0) return { refus: `L'année ${p.annee} n'a plus de jour ouvré : son total ne peut plus changer.` };
      const passe =
        p.depuis > debut
          ? (valeurFlux(
              { annee: p.annee, nature: "FLUX", versions: p.versionsAvant },
              debut,
              decalerJours(p.depuis, -1),
              p.cal,
            ) ?? ZERO)
          : ZERO;
      if (comparer(passe, p.valeur) > 0) {
        return {
          refus: `Le début de l'année compte déjà ${formaterFraction(passe)} : l'objectif de l'année ne peut pas être inférieur.`,
        };
      }
      return { rythme: divise(moins(p.valeur, passe), fraction(restants)) };
    }
  }
}

/** Une fraction lisible dans un message (une décimale au plus). */
function formaterFraction(f: Fraction): string {
  return enNombre(f).toLocaleString("fr-FR", { maximumFractionDigits: 1 });
}

// -----------------------------------------------------------------------------
//  La cascade, à n'importe quelle échelle
// -----------------------------------------------------------------------------

export type ObjectifARepartir = {
  utilisateurId: string;
  indicateur: string;
  prospectsSeulement: boolean;
  cible: Fraction;
  /**
   * OBJECTIFS EN CASCADE (09/12/2026) : la part perso, saisie ou proposée,
   * d'une colonne de l'entonnoir. Absente, la part reste « cible − somme des
   * N-1 » (ETP, D+).
   */
  partPerso?: Fraction | null;
};

export type ObjectifReparti = {
  utilisateurId: string;
  indicateur: string;
  prospectsSeulement: boolean;
  /** L'objectif de son périmètre (ou personnel, sans n-1), dans l'unité de stockage. */
  cible: number;
  /** La somme attribuée à ses n-1 directs. */
  reparti: number;
  /**
   * Sa part : la part perso CHOISIE (ou proposée) pour une colonne de
   * l'entonnoir ; sinon cible − réparti. Sans N-1, la cible.
   */
  part: number;
  /** Vrai si part + réparti dépasse l'objectif — comparé EXACTEMENT. */
  depasse: boolean;
  /** Ce qui reste à répartir : cible − part − réparti, jamais moins de zéro. */
  nonReparti: number;
  /** N-1 directs dont l'objectif ne se compare pas (« prospects » contre total). */
  nonComparables: number;
  /**
   * 23/12/2026 : une colonne de l'entonnoir, une équipe, et AUCUNE part perso
   * — son périmètre n'est que la somme de ses N-1. Elle n'a pas d'objectif à
   * elle : `part` vaut 0 pour les calculs, mais un écran qui juge sa
   * production personnelle la montre SANS objectif, jamais face à zéro (un
   * zéro ferait « atteint » au moindre appel).
   */
  sansPartPerso: boolean;
};

/**
 * LA PART DE CHACUN, à l'échelle demandée : objectif − somme attribuée aux
 * n-1 DIRECTS sur le même indicateur. Tout étant linéaire en jours ouvrés,
 * la part d'un mois est exactement la somme des parts de ses semaines. Le
 * dépassement se juge en fractions : en flottant, une part de −1e-16
 * crierait à tort.
 */
export function repartirObjectifs(
  objectifs: readonly ObjectifARepartir[],
  n1Directs: ReadonlyMap<string, readonly string[]>,
): ObjectifReparti[] {
  return objectifs.map((objectif) => {
    // Q4 : un objectif qualité est un NIVEAU (une moyenne, un plafond) : il
    // vaut pour le périmètre entier et ne se retranche pas des n-1.
    if (estIndicateurQualite(objectif.indicateur)) {
      return {
        utilisateurId: objectif.utilisateurId,
        indicateur: objectif.indicateur,
        prospectsSeulement: objectif.prospectsSeulement,
        cible: enNombre(objectif.cible),
        reparti: 0,
        part: enNombre(objectif.cible),
        depasse: false,
        nonReparti: 0,
        nonComparables: 0,
        sansPartPerso: false,
      };
    }
    let reparti = ZERO;
    let nonComparables = 0;
    for (const n1 of n1Directs.get(objectif.utilisateurId) ?? []) {
      const attribue = objectifs.find((o) => o.utilisateurId === n1 && o.indicateur === objectif.indicateur);
      if (!attribue) continue;
      if (attribue.prospectsSeulement === objectif.prospectsSeulement) reparti = plus(reparti, attribue.cible);
      else nonComparables += 1;
    }
    const aDesN1 = (n1Directs.get(objectif.utilisateurId) ?? []).length > 0;
    const choisie = aDesN1 && objectif.partPerso ? objectif.partPerso : null;
    const part = !aDesN1 && objectif.partPerso ? objectif.cible : (choisie ?? moins(objectif.cible, reparti));
    const ecart = moins(objectif.cible, plus(part, reparti));
    return {
      utilisateurId: objectif.utilisateurId,
      indicateur: objectif.indicateur,
      prospectsSeulement: objectif.prospectsSeulement,
      cible: enNombre(objectif.cible),
      reparti: enNombre(reparti),
      part: enNombre(part),
      depasse: choisie ? comparer(ecart, ZERO) < 0 : comparer(part, ZERO) < 0,
      nonReparti: comparer(ecart, ZERO) > 0 ? enNombre(ecart) : 0,
      nonComparables,
      // `null` (et non absent) : une colonne de l'entonnoir sans part perso.
      sansPartPerso: aDesN1 && objectif.partPerso === null,
    };
  });
}
