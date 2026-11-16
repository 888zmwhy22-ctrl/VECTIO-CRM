/**
 * =============================================================================
 *  La conversion des objectifs du lot 10a — le plan, sans base
 * =============================================================================
 *  Les objectifs du lot 10a étaient des cibles POSÉES SUR UNE PÉRIODE : 60
 *  cold calls la semaine du 12 octobre, 8 P+ en novembre, 6 ETP au 4e
 *  trimestre. Le nouveau modèle ne connaît que des RYTHMES datés, sur un
 *  objectif annuel. Ce fichier traduit les uns dans les autres.
 *
 *  LE PASSÉ EST REPRIS À L'IDENTIQUE : chaque cible devient une version dont
 *  le rythme redonne EXACTEMENT la cible sur sa période — 60 la semaine du
 *  11 novembre, même si elle n'a que quatre jours ouvrés. La grille et les
 *  points hebdo ne bougent pas.
 *
 *  LA SUITE DE L'ANNÉE prend le dernier objectif encore en vigueur comme
 *  rythme — un hebdo depuis la semaine en cours, un mensuel depuis le
 *  lendemain de son mois —, parce que dans le nouveau modèle, « saisir au
 *  mois l'applique à tous les mois » (décision du 16/11/2026). Un objectif
 *  échu depuis plus d'une semaine n'est pas prolongé.
 *
 *  LES CONFLITS (décision F) : quand une personne a un objectif hebdo ET un
 *  objectif d'une autre période sur le même indicateur, l'hebdo gagne ; la
 *  valeur écartée est NOMMÉE, jamais perdue en silence. Pour un stock (ETP),
 *  rien ne s'additionne : le niveau le plus précis vaut sur ses jours, le
 *  moins précis sur les autres.
 *
 *  PUR : l'aperçu et la conversion appellent la même fonction, donc ce que
 *  l'aperçu montre est exactement ce qui sera écrit.
 * =============================================================================
 */

import { cleDeNumero, decalerJours, numeroDeJour, type Calendrier } from "@/lib/calendrier";
import { bornesPeriode, cleJour, libellePeriode } from "@/lib/periodes";
import {
  INDICATEURS_OBJECTIF,
  INDICATEURS_OBJECTIF_RETIRES,
  libelle,
  natureObjectif,
  type PeriodiciteObjectif,
} from "@/lib/referentiels";
import {
  divise,
  fraction,
  lundiDe,
  rythmeDeSaisie,
  type EchelleRythme,
  type Fraction,
} from "@/lib/rythmes-objectifs";

export type AncienObjectif = {
  id: string;
  utilisateurId: string;
  indicateur: string;
  periodicite: PeriodiciteObjectif;
  debutPeriode: string;
  cible: number;
  prospectsSeulement: boolean;
  fixeParId: string | null;
};

export type VersionPlanifiee = {
  appliqueDepuis: string;
  rythme: Fraction | null;
  saisie: Fraction | null;
  echelleSaisie: string;
  prospectsSeulement: boolean;
  fixeParId: string | null;
};

export type PlanObjectif = {
  utilisateurId: string;
  indicateur: string;
  /** Les anciens objectifs repris (le passé), dans l'ordre. */
  repris: AncienObjectif[];
  /** Ceux qui ne le sont pas, et pourquoi — affichés, jamais perdus en silence. */
  ecartes: { ancien: AncienObjectif; raison: string }[];
  /** Le rythme de la suite de l'année, s'il y en a un. */
  suite: { depuis: string; saisie: Fraction; echelle: string } | null;
  /** Les versions à écrire, année par année. */
  annees: { annee: number; versions: VersionPlanifiee[] }[];
  /** Années laissées telles quelles : un objectif y a déjà été saisi dans le nouveau modèle. */
  anneesDejaSaisies: number[];
};

const PRECISION: Record<PeriodiciteObjectif, number> = { ANNEE: 0, TRIMESTRE: 1, MOIS: 2, SEMAINE: 3 };

function bornes(ancien: AncienObjectif): { du: string; au: string } {
  return { du: ancien.debutPeriode, au: cleJour(bornesPeriode(ancien.debutPeriode, ancien.periodicite).fin) };
}

/** « Semaine 42 (du 12 oct.) : 25 » — pour l'aperçu. */
export function libelleAncien(ancien: AncienObjectif): string {
  return libellePeriode(ancien.debutPeriode, ancien.periodicite);
}

type Segment = { du: string; au: string; ancien: AncienObjectif; rythme: Fraction };

/**
 * Le plan de conversion de tous les anciens objectifs ACTIFS. `dejaSaisis` :
 * « personne|indicateur|année » qui ont déjà un objectif dans le nouveau
 * modèle — on n'y touche pas.
 */
export function planifierConversion(
  anciens: readonly AncienObjectif[],
  aujourdhui: string,
  cal: Calendrier,
  dejaSaisis: ReadonlySet<string> = new Set(),
): PlanObjectif[] {
  const groupes = new Map<string, AncienObjectif[]>();
  for (const ancien of anciens) {
    const cle = `${ancien.utilisateurId}|${ancien.indicateur}`;
    groupes.set(cle, [...(groupes.get(cle) ?? []), ancien]);
  }

  const plans: PlanObjectif[] = [];
  for (const [cle, liste] of groupes) {
    const [utilisateurId, indicateur] = cle.split("|");
    const tries = [...liste].sort((a, b) => a.debutPeriode.localeCompare(b.debutPeriode));
    const plan: PlanObjectif = { utilisateurId, indicateur, repris: [], ecartes: [], suite: null, annees: [], anneesDejaSaisies: [] };
    plans.push(plan);

    if (!INDICATEURS_OBJECTIF.some((i) => i.valeur === indicateur)) {
      const raison = INDICATEURS_OBJECTIF_RETIRES.some((i) => i.valeur === indicateur)
        ? `${libelle(INDICATEURS_OBJECTIF_RETIRES, indicateur)} : cet indicateur ne porte plus d'objectif`
        : "indicateur inconnu";
      plan.ecartes.push(...tries.map((ancien) => ({ ancien, raison })));
      continue;
    }

    const nature = natureObjectif(indicateur);
    const segments: Segment[] = [];

    if (nature === "FLUX") {
      // L'HEBDO GAGNE (décision F) : une cible d'une autre période qui touche
      // une semaine fixée est écartée tout entière — un flux ne se découpe
      // pas sans changer ce qu'il disait.
      const semaines = tries.filter((ancien) => ancien.periodicite === "SEMAINE");
      for (const ancien of tries) {
        const { du, au } = bornes(ancien);
        if (ancien.periodicite !== "SEMAINE") {
          const touchee = semaines.find((semaine) => {
            const b = bornes(semaine);
            return b.du <= au && b.au >= du;
          });
          if (touchee) {
            plan.ecartes.push({
              ancien,
              raison: `conflit avec l'objectif hebdo (${libelleAncien(touchee)} : ${touchee.cible}) — l'hebdo gagne`,
            });
            continue;
          }
        }
        const jours = cal.joursOuvres(du, au);
        if (jours === 0) {
          plan.ecartes.push({ ancien, raison: "aucun jour ouvré dans la période" });
          continue;
        }
        // LE PASSÉ À L'IDENTIQUE : la cible ÷ les jours ouvrés de SA période.
        segments.push({ du, au, ancien, rythme: divise(fraction(ancien.cible), fraction(jours)) });
        plan.repris.push(ancien);
      }
    } else {
      // UN STOCK : le niveau le plus précis vaut sur ses jours.
      const proprietaire = new Map<number, AncienObjectif>();
      for (const ancien of [...tries].sort((a, b) => PRECISION[a.periodicite] - PRECISION[b.periodicite])) {
        const { du, au } = bornes(ancien);
        for (let jour = numeroDeJour(du); jour <= numeroDeJour(au); jour += 1) proprietaire.set(jour, ancien);
      }
      const jours = [...proprietaire.keys()].sort((a, b) => a - b);
      let courant: Segment | null = null;
      for (const jour of jours) {
        const ancien = proprietaire.get(jour)!;
        if (courant && courant.ancien === ancien && numeroDeJour(courant.au) === jour - 1) {
          courant.au = cleDeNumero(jour);
        } else {
          courant = { du: cleDeNumero(jour), au: cleDeNumero(jour), ancien, rythme: fraction(ancien.cible) };
          segments.push(courant);
        }
      }
      for (const ancien of tries) {
        if (segments.some((segment) => segment.ancien === ancien)) plan.repris.push(ancien);
        else plan.ecartes.push({ ancien, raison: "entièrement couvert par un niveau plus précis" });
      }
    }

    if (segments.length === 0) continue;
    segments.sort((a, b) => a.du.localeCompare(b.du));

    // LA SUITE DE L'ANNÉE : le dernier objectif, s'il est encore en vigueur.
    const anneeCourante = Number(aujourdhui.slice(0, 4));
    const lundi = lundiDe(aujourdhui);
    const dernier = segments[segments.length - 1];
    let suite: VersionPlanifiee | null = null;
    if (dernier.au >= decalerJours(lundi, -1)) {
      const lendemain = decalerJours(dernier.au, 1);
      const depuis = lendemain > lundi ? lendemain : lundi;
      if (Number(depuis.slice(0, 4)) === anneeCourante) {
        const saisie = fraction(dernier.ancien.cible);
        const calcul = rythmeDeSaisie({
          valeur: saisie,
          echelle: dernier.ancien.periodicite as EchelleRythme,
          nature,
          annee: anneeCourante,
          depuis,
          versionsAvant: [],
          cal,
        });
        if ("rythme" in calcul) {
          suite = {
            appliqueDepuis: depuis,
            rythme: calcul.rythme,
            saisie,
            echelleSaisie: dernier.ancien.periodicite,
            prospectsSeulement: dernier.ancien.prospectsSeulement,
            fixeParId: dernier.ancien.fixeParId,
          };
          plan.suite = { depuis, saisie, echelle: dernier.ancien.periodicite };
        }
      }
    }

    // LES VERSIONS, année par année : une au début de chaque segment, une
    // « retrait » au lendemain d'un segment que rien ne suit, puis la suite.
    const parAnnee = new Map<number, Map<string, VersionPlanifiee>>();
    const poser = (version: VersionPlanifiee) => {
      const annee = Number(version.appliqueDepuis.slice(0, 4));
      const versions = parAnnee.get(annee) ?? new Map<string, VersionPlanifiee>();
      versions.set(version.appliqueDepuis, version);
      parAnnee.set(annee, versions);
    };
    segments.forEach((segment, i) => {
      for (let annee = Number(segment.du.slice(0, 4)); annee <= Number(segment.au.slice(0, 4)); annee += 1) {
        const debut = segment.du > `${annee}-01-01` ? segment.du : `${annee}-01-01`;
        poser({
          appliqueDepuis: debut,
          rythme: segment.rythme,
          saisie: fraction(segment.ancien.cible),
          echelleSaisie: "PERIODE",
          prospectsSeulement: segment.ancien.prospectsSeulement,
          fixeParId: segment.ancien.fixeParId,
        });
      }
      const lendemain = decalerJours(segment.au, 1);
      const suivant = segments[i + 1];
      if ((!suivant || suivant.du !== lendemain) && lendemain.slice(0, 4) === segment.au.slice(0, 4)) {
        poser({
          appliqueDepuis: lendemain,
          rythme: null,
          saisie: null,
          echelleSaisie: "PERIODE",
          prospectsSeulement: segment.ancien.prospectsSeulement,
          fixeParId: segment.ancien.fixeParId,
        });
      }
    });
    if (suite) poser(suite);

    for (const [annee, versions] of [...parAnnee].sort((a, b) => a[0] - b[0])) {
      if (dejaSaisis.has(`${utilisateurId}|${indicateur}|${annee}`)) {
        plan.anneesDejaSaisies.push(annee);
        continue;
      }
      plan.annees.push({
        annee,
        versions: [...versions.values()].sort((a, b) => a.appliqueDepuis.localeCompare(b.appliqueDepuis)),
      });
    }
  }

  return plans;
}
