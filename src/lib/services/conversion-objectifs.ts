/**
 * =============================================================================
 *  Service — La conversion des objectifs du lot 10a
 * =============================================================================
 *  PLUS D'ÉCRAN DEPUIS LE 23/12/2026 (décision de Louis) : la conversion a
 *  été faite une fois sur chaque base, et son carton a quitté les Réglages
 *  généraux. Seul le JEU DE DÉMONSTRATION l'appelle encore (`prisma/seed.ts`,
 *  qui pose ses objectifs à l'ancienne puis les convertit), et ses tests.
 *  `scripts/sql/objectifs-a-convertir.sql` dit, en lecture seule, s'il
 *  restait quelque chose à convertir sur une base.
 *
 *  L'APERÇU ET LA CONVERSION CALCULENT LE MÊME PLAN (`planifierConversion`) :
 *  ce qui est montré est exactement ce qui sera écrit.
 *
 *  UNE SEULE FOIS, GARANTI PAR LA BASE : `objectifsConvertisLe` est posé par
 *  une mise à jour conditionnelle (`IS NULL`) dans la transaction même — deux
 *  clics simultanés ne convertissent qu'une fois (même mécanisme que la
 *  clôture d'un challenge, règle 20).
 *
 *  L'ANCIENNE TABLE N'EST PAS TOUCHÉE : elle reste lisible, en lecture seule,
 *  et l'aperçu se recalcule depuis elle même après la conversion. Chaque
 *  ligne écrite est journalisée, sous l'origine de qui a cliqué.
 *
 *  HORS DU CATALOGUE D'API : une conversion ne se défait pas, comme les
 *  gestes de départ d'un utilisateur (règle 31).
 * =============================================================================
 */

import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { signalerActivite } from "@/lib/signaux-activite";
import { cleJour, bornesPeriode, clePeriode, dateDeCle, periodeSuivante } from "@/lib/periodes";
import { planifierConversion, libelleAncien, type AncienObjectif, type PlanObjectif } from "@/lib/conversion-objectifs";
import { enNombre, egales, fraction, valeurSurPeriode, type ObjectifCalcul } from "@/lib/rythmes-objectifs";
import { formaterValeurIndicateur } from "@/lib/rythme";
import {
  ECHELLES_SAISIE_OBJECTIF,
  INDICATEURS_OBJECTIF,
  INDICATEURS_OBJECTIF_RETIRES,
  libelle,
  natureObjectif,
  uniteObjectif,
  type PeriodiciteObjectif,
} from "@/lib/referentiels";
import { nomComplet } from "@/lib/utils";
import { echec, echecDroit, reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { aLaPermission, exigerPermission } from "@/lib/services/droits";
import { journaliserCreation, journaliserModification } from "@/lib/services/journal";
import { lireCalendrier } from "@/lib/services/calendrier";

const ID_GENERAL = "GENERAL";

async function lirePlan(maintenant: Date) {
  const [anciens, saisis, cal] = await Promise.all([
    db.objectif.findMany({ where: ACTIF, orderBy: { debutPeriode: "asc" } }),
    // Ce qui a déjà été saisi dans le nouveau modèle, hors conversion : on
    // n'y touche pas.
    db.objectifAnnuel.findMany({
      where: { rythmes: { some: { origine: "SAISIE" } } },
      select: { utilisateurId: true, indicateur: true, annee: true },
    }),
    lireCalendrier(),
  ]);
  const plans = planifierConversion(
    anciens.map((ancien) => ({ ...ancien, periodicite: ancien.periodicite as PeriodiciteObjectif })),
    cleJour(maintenant),
    cal,
    new Set(saisis.map((objectif) => `${objectif.utilisateurId}|${objectif.indicateur}|${objectif.annee}`)),
  );
  return { plans, cal, anciens };
}

/** Les valeurs de l'après, pour l'aperçu : le mois en cours, le suivant, l'année. */
function valeursApres(plan: PlanObjectif, cal: Awaited<ReturnType<typeof lireCalendrier>>, maintenant: Date) {
  const objectifs: ObjectifCalcul[] = plan.annees.map(({ annee, versions }) => ({
    annee,
    nature: natureObjectif(plan.indicateur),
    versions,
  }));
  const unite = uniteObjectif(plan.indicateur);
  const lire = (debut: string, fin: string) => {
    const valeur = valeurSurPeriode(objectifs, debut, fin, cal);
    return valeur === null ? "—" : formaterValeurIndicateur(unite, enNombre(valeur));
  };
  const mois = clePeriode(maintenant, "MOIS");
  const moisSuivant = periodeSuivante(mois, "MOIS");
  const annee = clePeriode(maintenant, "ANNEE");
  const fin = (cle: string, p: PeriodiciteObjectif) => cleJour(bornesPeriode(cle, p).fin);
  // LE PASSÉ EST-IL IDENTIQUE ? Vérifié ici, pas promis : chaque cible
  // reprise est relue sur sa période dans le plan.
  const identique = plan.repris.every((ancien) => {
    const valeur = valeurSurPeriode(objectifs, ancien.debutPeriode, fin(ancien.debutPeriode, ancien.periodicite), cal);
    if (natureObjectif(plan.indicateur) === "STOCK") return valeur !== null;
    return valeur !== null && egales(valeur, fraction(ancien.cible));
  });
  return {
    moisCourant: lire(mois, fin(mois, "MOIS")),
    moisSuivant: lire(moisSuivant, fin(moisSuivant, "MOIS")),
    annee: lire(annee, fin(annee, "ANNEE")),
    identique: plan.anneesDejaSaisies.length > 0 ? null : identique,
  };
}

/** L'aperçu : avant / après, conflits et valeurs écartées. Une lecture. */
export async function lireApercuConversion(contexte: Contexte, maintenant = new Date()) {
  if (!aLaPermission(contexte, "REGLER_PILOTAGE")) {
    return echecDroit("Votre habilitation ne permet pas de convertir les objectifs.");
  }
  const [{ plans, cal }, parametres, personnes] = await Promise.all([
    lirePlan(maintenant),
    db.parametresPilotage.findUnique({ where: { id: ID_GENERAL }, select: { objectifsConvertisLe: true } }),
    db.utilisateur.findMany({ select: { id: true, prenom: true, nom: true } }),
  ]);
  const nomDe = new Map(personnes.map((personne) => [personne.id, nomComplet(personne.prenom, personne.nom)]));
  const unite = (indicateur: string) => uniteObjectif(indicateur);
  const valeur = (indicateur: string, cible: number) => formaterValeurIndicateur(unite(indicateur), cible);

  const lignes = plans
    .map((plan) => ({
      personne: nomDe.get(plan.utilisateurId) ?? "—",
      indicateur: plan.indicateur,
      libelleIndicateur: libelle([...INDICATEURS_OBJECTIF, ...INDICATEURS_OBJECTIF_RETIRES], plan.indicateur),
      avant: plan.repris.map((ancien) => `${libelleAncien(ancien)} : ${valeur(plan.indicateur, ancien.cible)}`),
      ecartes: plan.ecartes.map(
        (ecarte) => `${libelleAncien(ecarte.ancien)} : ${valeur(plan.indicateur, ecarte.ancien.cible)} — ${ecarte.raison}`,
      ),
      suite: plan.suite
        ? `${valeur(plan.indicateur, enNombre(plan.suite.saisie))} / ${libelle(ECHELLES_SAISIE_OBJECTIF, plan.suite.echelle)} à partir du ${dateDeCle(plan.suite.depuis).toLocaleDateString("fr-FR")}`
        : plan.repris.some((ancien) => cleJour(bornesPeriode(ancien.debutPeriode, ancien.periodicite).fin) >= `${maintenant.getFullYear()}-12-31`)
          ? "court déjà jusqu'au 31 décembre"
          : plan.repris.length > 0
            ? "pas de suite : objectif échu depuis plus d'une semaine"
            : null,
      anneesDejaSaisies: plan.anneesDejaSaisies,
      apres: valeursApres(plan, cal, maintenant),
    }))
    .sort((a, b) => a.personne.localeCompare(b.personne) || a.libelleIndicateur.localeCompare(b.libelleIndicateur));

  return reussite({
    convertisLe: parametres?.objectifsConvertisLe ?? null,
    lignes,
    conflits: lignes.reduce((total, ligne) => total + ligne.ecartes.length, 0),
  });
}

/**
 * Écrit le plan. Une seule transaction ; refusée si la conversion a déjà eu
 * lieu. Rend le bilan.
 */
export async function convertirObjectifs(
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<{ objectifs: number; versions: number; ecartes: number }>> {
  const refus = exigerPermission(contexte, "REGLER_PILOTAGE");
  if (refus) return refus;

  const { plans } = await lirePlan(maintenant);
  let objectifs = 0;
  let versions = 0;

  const fait = await db.$transaction(
    async (transaction) => {
      const actuel =
        (await transaction.parametresPilotage.findUnique({ where: { id: ID_GENERAL } })) ??
        (await transaction.parametresPilotage.create({ data: { id: ID_GENERAL } }));
      // IDEMPOTENT PAR LA BASE : seule la première transaction pose la date.
      const pose = await transaction.parametresPilotage.updateMany({
        where: { id: ID_GENERAL, objectifsConvertisLe: null },
        data: { objectifsConvertisLe: maintenant },
      });
      if (pose.count === 0) return false;
      await journaliserModification(
        transaction,
        "PARAMETRES_PILOTAGE",
        ID_GENERAL,
        actuel,
        { ...actuel, objectifsConvertisLe: maintenant },
        contexte,
      );

      for (const plan of plans) {
        for (const { annee, versions: aEcrire } of plan.annees) {
          const existant = await transaction.objectifAnnuel.findUnique({
            where: {
              utilisateurId_annee_indicateur: { utilisateurId: plan.utilisateurId, annee, indicateur: plan.indicateur },
            },
          });
          let objectifId = existant?.id;
          if (!objectifId) {
            const cree = await transaction.objectifAnnuel.create({
              data: { utilisateurId: plan.utilisateurId, annee, indicateur: plan.indicateur },
            });
            await journaliserCreation(transaction, "OBJECTIF_ANNUEL", cree.id, contexte);
            objectifId = cree.id;
            objectifs += 1;
          }
          for (const version of aEcrire) {
            const creee = await transaction.rythmeObjectif.create({
              data: {
                objectifId,
                appliqueDepuis: version.appliqueDepuis,
                rythmeNumerateur: version.rythme?.n ?? null,
                rythmeDenominateur: version.rythme?.d ?? null,
                saisieNumerateur: version.saisie?.n ?? null,
                saisieDenominateur: version.saisie?.d ?? null,
                echelleSaisie: version.echelleSaisie,
                prospectsSeulement: version.prospectsSeulement,
                origine: "CONVERSION",
                fixeParId: version.fixeParId,
              },
            });
            await journaliserCreation(transaction, "OBJECTIF_RYTHME", creee.id, contexte);
            versions += 1;
          }
        }
      }
      return true;
    },
    { timeout: 120_000 },
  );

  if (!fait) return echec("Les objectifs ont déjà été convertis : la conversion ne se fait qu'une fois.");
  signalerActivite();
  return reussite({
    objectifs,
    versions,
    ecartes: plans.reduce((total, plan) => total + plan.ecartes.length, 0),
  });
}

export type ApercuConversion = Extract<Awaited<ReturnType<typeof lireApercuConversion>>, { succes: true }>["donnees"];
export type { AncienObjectif };
