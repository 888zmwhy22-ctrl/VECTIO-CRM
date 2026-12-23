/**
 * =============================================================================
 *  Service — Objectifs en cascade : l'écran (décision de Louis du 09/12/2026)
 * =============================================================================
 *  EN HAUT, UN BANDEAU PAR SOCIÉTÉ : l'entonnoir Calls → RDV → Besoins → CV
 *  envoyés → RT → R+, avec l'objectif de la société (saisi par les Founders,
 *  sinon proposé depuis le R+ par les taux), ce qui a été fait, et les taux
 *  sur les flèches (Founders, par société).
 *
 *  EN DESSOUS, « MON PÉRIMÈTRE » : l'objectif de mon périmètre, ma part
 *  perso, une ligne par N-1 et le total réparti. Le calcul vit dans
 *  `src/lib/objectifs-cascade.ts` (pur) et `services/objectifs.ts`
 *  (`lireObjectifsSurPeriodes`, que lisent aussi le tableau de bord, Ma
 *  journée et le variable) : cet écran n'en refait aucun.
 *
 *  QUI ÉCRIT QUOI : le périmètre d'un N-1, son N+1 (`refusFixation`) ; la
 *  part perso, la personne elle-même (`fixerPartPerso`) — chacun répartit
 *  entre sa part et ses N-1 sans changer son propre total ; l'objectif et
 *  les taux de TOUTES les sociétés, et tout cela à TOUS les niveaux, les
 *  Founders (`fixeATousLesNiveaux`, décision de Louis du 10/12/2026). Rien
 *  ne bloque une répartition incomplète ou trop large : l'écran le dit.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { n1SansHorsPilotage, responsableSansHorsPilotage } from "@/lib/hors-pilotage";
import { PORTEE_GROUPE } from "@/lib/entite";
import {
  COLONNES_CASCADE,
  ETAPES_BANDEAU,
  estColonneCascade,
  etatRepartition,
  phraseRepartition,
  tauxDepuisValeurs,
  tetesDeLaSociete,
  tonAvancement,
  transitionEntrante,
  TRANSITIONS_ENTONNOIR,
  type ColonneCascade,
  type EtatRepartition,
  type TransitionEntonnoir,
  type ValeurCascade,
} from "@/lib/objectifs-cascade";
import type { Prisma } from "@/generated/prisma/client";
import { semainesDuMois, moisDeLaSemaine } from "@/lib/objectifs-hebdo";
import {
  anneeDeLaPeriode,
  cleSaisie,
  resoudreObjectifSociete,
  type PeriodeSociete,
} from "@/lib/objectifs-societe-periodes";
import { moisDeLAnnee, moisDuJour, moisEntiersDe, rangDuMois, type Mois } from "@/lib/objectifs-mensuels";
import { bornesPeriode, clePeriode, cleJour, estDebutDePeriode, libellePeriode, periodePrecedente } from "@/lib/periodes";
import { ECHELLES_OBJECTIFS_AFFICHEES, libelle, type PeriodiciteObjectif } from "@/lib/referentiels";
import { enNombre } from "@/lib/rythmes-objectifs";
import { signalerActivite } from "@/lib/signaux-activite";
import { nomComplet } from "@/lib/utils";
import { schemaObjectifSociete, schemaPeriodeObjectifs, schemaTauxEntonnoir } from "@/lib/validations";
import {
  echec,
  echecDroit,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { exigerPermission, voitLaDirection } from "@/lib/services/droits";
import { journaliserCreation, journaliserModification } from "@/lib/services/journal";
import { fixeATousLesNiveaux, lireObjectifsSurPeriode, lireRealise, refusFixation } from "@/lib/services/objectifs";
import { compterEntonnoirSociete, lireTauxDesSocietes } from "@/lib/services/taux-entonnoir";
import { z } from "zod";

/** Le libellé court d'une colonne, tel que l'écran l'affiche. */
export const LIBELLES_COLONNES: Record<ColonneCascade, string> = {
  R_PLUS: "R+",
  RT: "RT",
  CV_ENVOYE: "CV envoyés",
  BESOIN: "Besoins",
  RDV: "RDV",
  P_PLUS: "P+",
  COLD_CALL: "Calls",
};

/**
 * Ce que l'écran dit de l'échelle des chiffres : « Objectifs mensuels »,
 * « Objectifs trimestriels — la somme des 3 mois (oct. – déc. 2026) »… Le mot
 * vient du référentiel (règle 14).
 */
/** « d'octobre », « de janvier » : l'élision devant une voyelle. */
const depuis = (mot: string) => (/^[aeiouyéè]/i.test(mot) ? `d'${mot}` : `de ${mot}`);

function echelleAffichee(periodicite: PeriodiciteObjectif, debut: string, fin: string) {
  const mois = moisEntiersDe(debut, fin) ?? [];
  const titre = libelle(ECHELLES_OBJECTIFS_AFFICHEES, periodicite);
  const somme =
    periodicite === "TRIMESTRE" || periodicite === "ANNEE"
      ? `la somme des ${mois.length} mois, ${depuis(libellePeriode(debut, "MOIS").toLowerCase())} à ${libellePeriode(`${fin.slice(0, 7)}-01`, "MOIS").toLowerCase()}`
      : null;
  return { periodicite, titre, somme };
}

// -----------------------------------------------------------------------------
//  Écritures : l'objectif et les taux d'une société
// -----------------------------------------------------------------------------

/** Les Founders, et seulement eux, fixent l'objectif et les taux d'une société. */
function refusSociete(contexte: Contexte) {
  const refus = exigerPermission(contexte, "FIXER_OBJECTIFS");
  if (refus) return refus;
  return fixeATousLesNiveaux(contexte) ? null : echecDroit("Seuls les Founders fixent l'objectif et les taux d'une société.");
}

async function lireSocieteDeLEntonnoir(code: string) {
  const societe = await db.societe.findUnique({ where: { code }, select: { code: true, nom: true, couvreLeGroupe: true } });
  if (!societe) return echecIntrouvable("Cette société n'existe pas.");
  if (societe.couvreLeGroupe) return echec("Le Groupe n'a pas d'objectif à lui : il est la somme de ses sociétés.");
  return null;
}

/**
 * FIXE L'OBJECTIF D'UNE SOCIÉTÉ sur une étape de l'entonnoir, pour la période
 * de la vue — semaine, mois, trimestre ou année (décision de Louis du
 * 10/12/2026) ; en vue Mois, aussi ce mois et les suivants jusqu'en
 * décembre. Vide = de nouveau déduit. Une période passée ne change plus.
 * Journalisé, avec la période.
 *
 * TAUX À DOUBLE SENS (23/12/2026) : une valeur tapée RECALCULE le taux qui y
 * entre — `valeur(amont) ÷ valeur(tapée)`, au pour mille (`tauxDepuisValeurs`) —
 * dans la même transaction, journalisé ; la valeur amont ne bouge pas, les
 * étapes aval proposées se re-déduisent d'elles-mêmes à la lecture. Le taux
 * est celui de la SOCIÉTÉ : il vaut pour toutes ses périodes, comme un taux
 * tapé sur la flèche.
 */
export async function fixerObjectifSociete(
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<{ ecrits: number; tauxRecalcule: number | null }>> {
  const analyse = schemaObjectifSociete.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const refus = refusSociete(contexte);
  if (refus) return refus;
  const { societe, debutPeriode, indicateur } = analyse.data;
  const periodicite = analyse.data.periodicite ?? "MOIS";
  const refusSoc = await lireSocieteDeLEntonnoir(societe);
  if (refusSoc) return refusSoc;
  if (!estDebutDePeriode(debutPeriode, periodicite)) return echec("La période demandée ne commence pas au bon jour.");
  let valeur: bigint | null = null;
  if (analyse.data.cible !== null) {
    if (!/^\d{1,9}$/.test(analyse.data.cible)) {
      return echec("Un objectif est un nombre entier : par exemple 8.", { cible: ["Nombre entier attendu."] });
    }
    valeur = BigInt(analyse.data.cible);
  }
  // Le taux entrant, calculé AVANT d'écrire : la valeur amont ne dépend pas de
  // celle qu'on tape (l'entonnoir se déduit du R+ vers les calls).
  const derive = valeur === null ? null : await tauxDerive(societe, { periodicite, debut: debutPeriode }, indicateur, valeur, maintenant);
  if (periodicite !== "MOIS") {
    return fixerObjectifSocietePeriode({ societe, periodicite, debutPeriode, indicateur, valeur, derive }, contexte, maintenant);
  }

  const premier = moisDuJour(debutPeriode);
  const vises = analyse.data.jusquALaFinDeLAnnee
    ? moisDeLAnnee(premier.annee).filter((m) => m.mois >= premier.mois)
    : [premier];
  const courant = moisDuJour(cleJour(maintenant));
  const ouverts = vises.filter((m) => rangDuMois(m) >= rangDuMois(courant));
  if (ouverts.length === 0) return echec("Ce mois est passé : son objectif ne change plus.");

  const existants = await db.objectifSociete.findMany({
    where: { societeCode: societe, annee: premier.annee, indicateur, mois: { in: ouverts.map((m) => m.mois) } },
  });
  const aEcrire = ouverts.filter((m) => {
    const ligne = existants.find((l) => l.mois === m.mois);
    return ligne ? ligne.valeur !== valeur : valeur !== null;
  });
  if (aEcrire.length === 0) return reussite({ ecrits: 0, tauxRecalcule: null });

  await db.$transaction(async (transaction) => {
    if (derive) await ecrireTaux(transaction, societe, derive.transition, derive.pourMille, contexte);
    for (const m of aEcrire) {
      const ligne = existants.find((l) => l.mois === m.mois);
      const donnees = { valeur, fixeParId: contexte.utilisateurId };
      if (ligne) {
        const apres = await transaction.objectifSociete.update({ where: { id: ligne.id }, data: donnees });
        await journaliserModification(transaction, "OBJECTIF_SOCIETE", ligne.id, ligne, apres, contexte);
      } else {
        const creee = await transaction.objectifSociete.create({
          data: { societeCode: societe, annee: m.annee, mois: m.mois, indicateur, ...donnees },
        });
        await journaliserCreation(transaction, "OBJECTIF_SOCIETE", creee.id, contexte);
        // La période et la valeur au journal même, pas seulement « créé ».
        await journaliserModification(
          transaction,
          "OBJECTIF_SOCIETE",
          creee.id,
          { ...creee, societeCode: null, annee: null, mois: null, indicateur: null, valeur: null },
          creee,
          contexte,
        );
      }
    }
  });
  signalerActivite();
  return reussite({ ecrits: aEcrire.length, tauxRecalcule: derive?.pourMille ?? null });
}

/**
 * Le taux qui ENTRE dans une étape dont on tape la valeur : `amont ÷ tapée`,
 * l'amont lu comme l'écran le montre pour la période. `null` pour le R+ (rien
 * n'y entre) ou quand l'amont est vide ou nul.
 */
async function tauxDerive(
  societe: string,
  periode: PeriodeSociete,
  indicateur: ColonneCascade,
  valeur: bigint,
  maintenant: Date,
): Promise<{ transition: TransitionEntonnoir; pourMille: number } | null> {
  const transition = transitionEntrante(indicateur);
  if (!transition) return null;
  const { objectifs } = await lireObjectifSociete(societe, periode, { maintenant });
  const amont = objectifs[transition.vers]?.valeur;
  if (amont === undefined) return null;
  const pourMille = tauxDepuisValeurs(amont, valeur);
  return pourMille === null ? null : { transition: transition.valeur, pourMille };
}

/** Écrit (ou retire) un taux de société, journalisé. Rien si la valeur est déjà celle-là. */
async function ecrireTaux(
  transaction: Prisma.TransactionClient,
  societe: string,
  transition: TransitionEntonnoir,
  pourMille: number | null,
  contexte: Contexte,
): Promise<boolean> {
  const existant = await transaction.tauxEntonnoir.findUnique({ where: { societeCode_transition: { societeCode: societe, transition } } });
  if (existant?.pourMille === pourMille || (!existant && pourMille === null)) return false;
  const donnees = { pourMille, fixeParId: contexte.utilisateurId };
  if (existant) {
    const apres = await transaction.tauxEntonnoir.update({ where: { id: existant.id }, data: donnees });
    await journaliserModification(transaction, "TAUX_ENTONNOIR", existant.id, existant, apres, contexte);
  } else {
    const cree = await transaction.tauxEntonnoir.create({ data: { societeCode: societe, transition, ...donnees } });
    await journaliserCreation(transaction, "TAUX_ENTONNOIR", cree.id, contexte);
  }
  return true;
}

/** Une période passée : une semaine finie, un trimestre ou une année dont le dernier mois est passé. */
function periodePassee(periodicite: PeriodiciteObjectif, debutPeriode: string, maintenant: Date): boolean {
  const finPeriode = cleJour(bornesPeriode(debutPeriode, periodicite).fin);
  const aujourdHui = cleJour(maintenant);
  return periodicite === "SEMAINE"
    ? finPeriode < aujourdHui
    : rangDuMois(moisDuJour(finPeriode)) < rangDuMois(moisDuJour(aujourdHui));
}

/** La saisie d'une semaine, d'un trimestre ou d'une année : une ligne, journalisée. */
async function fixerObjectifSocietePeriode(
  p: {
    societe: string;
    periodicite: PeriodiciteObjectif;
    debutPeriode: string;
    indicateur: ColonneCascade;
    valeur: bigint | null;
    derive: { transition: TransitionEntonnoir; pourMille: number } | null;
  },
  contexte: Contexte,
  maintenant: Date,
): Promise<ResultatService<{ ecrits: number; tauxRecalcule: number | null }>> {
  if (periodePassee(p.periodicite, p.debutPeriode, maintenant)) {
    return echec(`Cette période est passée (${libellePeriode(p.debutPeriode, p.periodicite)}) : son objectif ne change plus.`);
  }
  const cle = { societeCode: p.societe, periodicite: p.periodicite, debutPeriode: p.debutPeriode, indicateur: p.indicateur };
  const existant = await db.objectifSocietePeriode.findUnique({ where: { societeCode_periodicite_debutPeriode_indicateur: cle } });
  if (existant ? existant.valeur === p.valeur : p.valeur === null) return reussite({ ecrits: 0, tauxRecalcule: null });
  await db.$transaction(async (transaction) => {
    if (p.derive) await ecrireTaux(transaction, p.societe, p.derive.transition, p.derive.pourMille, contexte);
    const donnees = { valeur: p.valeur, fixeParId: contexte.utilisateurId };
    if (existant) {
      const apres = await transaction.objectifSocietePeriode.update({ where: { id: existant.id }, data: donnees });
      await journaliserModification(transaction, "OBJECTIF_SOCIETE_PERIODE", existant.id, existant, apres, contexte);
    } else {
      const creee = await transaction.objectifSocietePeriode.create({ data: { ...cle, ...donnees } });
      await journaliserCreation(transaction, "OBJECTIF_SOCIETE_PERIODE", creee.id, contexte);
      // La période et la valeur au journal même, pas seulement « créé ».
      await journaliserModification(
        transaction,
        "OBJECTIF_SOCIETE_PERIODE",
        creee.id,
        { ...creee, societeCode: null, periodicite: null, debutPeriode: null, indicateur: null, valeur: null },
        creee,
        contexte,
      );
    }
  });
  signalerActivite();
  return reussite({ ecrits: 1, tauxRecalcule: p.derive?.pourMille ?? null });
}

/**
 * FIXE UN TAUX DE L'ENTONNOIR d'une société, tapé en pourcentage (« 30 »,
 * « 2,5 »). Vide = de nouveau le taux réel des six derniers mois, sinon le
 * défaut. Les objectifs PROPOSÉS suivent aussitôt. Journalisé.
 *
 * TAUX À DOUBLE SENS (23/12/2026) : avec la période affichée, un taux tapé
 * fait foi sur la valeur AVAL de cette période — si elle était tapée, sa
 * saisie se retire (la ligne reste, valeur vide, journalisée) et elle se
 * déduit de nouveau : `amont ÷ taux`, arrondi au-dessus. Une valeur tapée EN
 * AMONT ne bouge jamais, et une période passée garde ses valeurs.
 */
export async function fixerTauxEntonnoir(
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<{ pourMille: number | null; valeurRetiree: boolean }>> {
  const analyse = schemaTauxEntonnoir.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const refus = refusSociete(contexte);
  if (refus) return refus;
  const { societe, transition, pourcentage } = analyse.data;
  const refusSoc = await lireSocieteDeLEntonnoir(societe);
  if (refusSoc) return refusSoc;
  const pourMille = pourcentage === null ? null : Math.round(Number(pourcentage.replace(",", ".")) * 10);
  if (pourMille !== null && pourMille <= 0) {
    return echec("Un taux de zéro ne propose rien : videz la case pour revenir au taux réel.", {
      pourcentage: ["Plus de 0 %."],
    });
  }
  const periodicite = analyse.data.periodicite ?? null;
  const debutPeriode = analyse.data.debutPeriode ?? null;
  if (periodicite && debutPeriode && !estDebutDePeriode(debutPeriode, periodicite)) {
    return echec("La période demandée ne commence pas au bon jour.");
  }
  // La valeur aval à libérer : seulement pour un taux TAPÉ, sur la période
  // affichée, et si elle n'est pas passée.
  const aval = TRANSITIONS_ENTONNOIR.find((t) => t.valeur === transition)!.de;
  const aLiberer =
    pourMille !== null && periodicite && debutPeriode && !periodePassee(periodicite, debutPeriode, maintenant)
      ? await saisieSocieteDe(societe, periodicite, debutPeriode, aval)
      : null;

  let valeurRetiree = false;
  const tauxChange = await db.$transaction(async (transaction) => {
    const change = await ecrireTaux(transaction, societe, transition, pourMille, contexte);
    if (aLiberer) {
      valeurRetiree = true;
      if (aLiberer.type === "MOIS") {
        const apres = await transaction.objectifSociete.update({
          where: { id: aLiberer.ligne.id },
          data: { valeur: null, fixeParId: contexte.utilisateurId },
        });
        await journaliserModification(transaction, "OBJECTIF_SOCIETE", aLiberer.ligne.id, aLiberer.ligne, apres, contexte);
      } else {
        const apres = await transaction.objectifSocietePeriode.update({
          where: { id: aLiberer.ligne.id },
          data: { valeur: null, fixeParId: contexte.utilisateurId },
        });
        await journaliserModification(transaction, "OBJECTIF_SOCIETE_PERIODE", aLiberer.ligne.id, aLiberer.ligne, apres, contexte);
      }
    }
    return change;
  });
  if (tauxChange || valeurRetiree) signalerActivite();
  return reussite({ pourMille, valeurRetiree });
}

/** La ligne où est TAPÉE la valeur d'une étape pour une période ; `null` si rien n'est tapé. */
async function saisieSocieteDe(societe: string, periodicite: PeriodiciteObjectif, debutPeriode: string, indicateur: ColonneCascade) {
  if (periodicite === "MOIS") {
    const { annee, mois } = moisDuJour(debutPeriode);
    const ligne = await db.objectifSociete.findFirst({
      where: { societeCode: societe, annee, mois, indicateur, valeur: { not: null } },
    });
    return ligne ? ({ type: "MOIS", ligne } as const) : null;
  }
  const ligne = await db.objectifSocietePeriode.findFirst({
    where: { societeCode: societe, periodicite, debutPeriode, indicateur, valeur: { not: null } },
  });
  return ligne ? ({ type: "PERIODE", ligne } as const) : null;
}

// -----------------------------------------------------------------------------
//  L'objectif d'une société sur une période
// -----------------------------------------------------------------------------

/**
 * Les valeurs TAPÉES d'une société sur toute l'année d'une période : les mois
 * (`objectifs_societes`), les semaines, les trimestres et l'année
 * (`objectifs_societes_periodes`). Une semaine compte dans l'année de son jeudi.
 */
async function chargerSaisiesSociete(societe: string, annee: number) {
  const [mois, autres] = await Promise.all([
    db.objectifSociete.findMany({
      where: { societeCode: societe, annee, valeur: { not: null } },
      select: { mois: true, indicateur: true, valeur: true },
    }),
    db.objectifSocietePeriode.findMany({
      where: { societeCode: societe, valeur: { not: null }, debutPeriode: { gte: `${annee - 1}-12-20`, lte: `${annee}-12-31` } },
      select: { periodicite: true, debutPeriode: true, indicateur: true, valeur: true },
    }),
  ]);
  const saisies = new Map<string, Partial<Record<ColonneCascade, bigint>>>();
  const poser = (periode: PeriodeSociete, indicateur: string, valeur: bigint | null) => {
    if (valeur === null || !estColonneCascade(indicateur)) return;
    const cle = cleSaisie(periode);
    saisies.set(cle, { ...saisies.get(cle), [indicateur]: valeur });
  };
  for (const ligne of mois) poser({ periodicite: "MOIS", debut: `${annee}-${String(ligne.mois).padStart(2, "0")}-01` }, ligne.indicateur, ligne.valeur);
  for (const ligne of autres) {
    const periode = { periodicite: ligne.periodicite as PeriodiciteObjectif, debut: ligne.debutPeriode };
    if (periode.periodicite === "MOIS" || anneeDeLaPeriode(periode) !== annee) continue;
    poser(periode, ligne.indicateur, ligne.valeur);
  }
  return saisies;
}

/**
 * L'OBJECTIF D'UNE SOCIÉTÉ SUR UNE PÉRIODE (n'importe quelle vue), étape par
 * étape, et ce qui y est TAPÉ — pour pré-remplir l'édition. Le calcul est
 * `resoudreObjectifSociete` : divisé vers le bas, additionné vers le haut,
 * une valeur tapée prime ; puis l'entonnoir par les taux.
 */
export async function lireObjectifSociete(
  societe: string,
  periode: PeriodeSociete,
  options: { maintenant?: Date } = {},
): Promise<{ objectifs: Partial<Record<ColonneCascade, ValeurCascade>>; tapees: Partial<Record<ColonneCascade, number>> }> {
  const [saisies, taux] = await Promise.all([
    chargerSaisiesSociete(societe, anneeDeLaPeriode(periode)),
    lireTauxDesSocietes([societe], options),
  ]);
  const objectifs = resoudreObjectifSociete({ saisies, taux: taux.get(societe)!, periode });
  const tapees = Object.fromEntries(Object.entries(saisies.get(cleSaisie(periode)) ?? {}).map(([c, v]) => [c, Number(v)]));
  return { objectifs, tapees };
}

// -----------------------------------------------------------------------------
//  Lecture : l'écran
// -----------------------------------------------------------------------------

const schemaLecture = schemaPeriodeObjectifs.extend({
  personne: z.string().trim().min(1).optional().nullable(),
  societe: z.string().trim().min(1).optional().nullable(),
});

/** Une case du tableau « Mon périmètre ». */
export type CaseCascade = {
  valeur: number | null;
  proposee: boolean;
  fait: number;
  ton: ReturnType<typeof tonAvancement>;
  modifiable: boolean;
};

export async function lireCascade(entree: unknown, contexte: Contexte, maintenant = new Date()) {
  const analyse = schemaLecture.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { periodicite, debutPeriode } = analyse.data;
  if (!estDebutDePeriode(debutPeriode, periodicite)) return echec("La période demandée ne commence pas au bon jour.");
  const { debut, fin } = bornesPeriode(debutPeriode, periodicite);
  const finPeriode = cleJour(fin);
  const aujourdHui = cleJour(maintenant);
  const close =
    periodicite === "SEMAINE"
      ? finPeriode < aujourdHui
      : rangDuMois(moisDuJour(finPeriode)) < rangDuMois(moisDuJour(aujourdHui));
  // 18/12/2026 (décision de Louis) : les objectifs personnels se tapent dans
  // les QUATRE vues, comme celui d'une société ; un trimestre ou une année se
  // répartit dans ses mois libres (`moisADiviser`, `services/objectifs.ts`).
  const saisissable = !close;
  const direction = voitLaDirection(contexte);
  // Écrire demande d'être soi-même : en « voir comme », tout est en lecture.
  const ecrit = !contexte.observateur;
  const tousNiveaux = ecrit && fixeATousLesNiveaux(contexte);

  const entete = {
    periodicite,
    debutPeriode,
    libelle: libellePeriode(debutPeriode, periodicite),
    // L'ÉCHELLE AFFICHÉE, en clair (23/12/2026) : « Objectifs annuels — la
    // somme des 12 mois ». Sans elle, une année qui n'a d'objectif qu'en
    // décembre se lisait comme un mois.
    echelle: echelleAffichee(periodicite, debutPeriode, finPeriode),
    precedente: periodePrecedente(debutPeriode, periodicite),
    close,
    saisissable,
    direction,
    colonnes: COLONNES_CASCADE.map((colonne) => ({ colonne, libelle: LIBELLES_COLONNES[colonne] })),
  };
  if (!contexte.utilisateurId) return reussite({ ...entete, bandeaux: [], tableau: null, societes: [], societeFiltree: null });
  const moi = contexte.utilisateurId;

  // L'organigramme, en une requête.
  const tous = await db.utilisateur.findMany({
    where: { anonymiseLe: null },
    select: {
      id: true,
      prenom: true,
      nom: true,
      responsableId: true,
      actif: true,
      horsPilotageCommercial: true,
      societes: { select: { societeCode: true } },
    },
    orderBy: [{ prenom: "asc" }, { nom: "asc" }],
  });
  const parId = new Map(tous.map((p) => [p.id, p]));
  // HORS PILOTAGE COMMERCIAL (11/12/2026) : un CFO, un CTO n'a pas de ligne
  // ni de part d'objectif ; il est TRANSPARENT — ses rattachés sont comptés
  // comme les n-1 de son responsable (`n1SansHorsPilotage`).
  const horsPilotage = new Set(tous.filter((p) => p.horsPilotageCommercial).map((p) => p.id));
  const n1Reels = new Map<string, string[]>();
  for (const p of tous) {
    if (p.actif && p.responsableId) n1Reels.set(p.responsableId, [...(n1Reels.get(p.responsableId) ?? []), p.id]);
  }
  const n1Commerciaux = n1SansHorsPilotage(n1Reels, horsPilotage);
  const n1De = (id: string) => n1Commerciaux.get(id) ?? [];
  const cascade = (id: string): string[] => {
    const vus = new Set([id]);
    const pile = [id];
    while (pile.length > 0) {
      for (const enfant of n1De(pile.pop()!)) {
        if (!vus.has(enfant)) {
          vus.add(enfant);
          pile.push(enfant);
        }
      }
    }
    return [...vus];
  };

  // --- LES BANDEAUX DE SOCIÉTÉ ---------------------------------------------
  const toutesLesSocietes = await db.societe.findMany({
    where: { couvreLeGroupe: false },
    select: { code: true, nom: true },
    orderBy: { nom: "asc" },
  });
  const miennes = (parId.get(moi)?.societes ?? []).map((s) => s.societeCode);
  const visibles = direction || miennes.includes(PORTEE_GROUPE)
    ? toutesLesSocietes
    : toutesLesSocietes.filter((s) => miennes.includes(s.code));
  const filtre = analyse.data.societe;
  const montrees = filtre && visibles.some((s) => s.code === filtre) ? visibles.filter((s) => s.code === filtre) : visibles;

  const moisDeLaPeriode: Mois[] =
    periodicite === "SEMAINE" ? [moisDeLaSemaine(debutPeriode)] : (moisEntiersDe(debutPeriode, finPeriode) ?? []);
  // L'objectif de la semaine, à droite du titre : la semaine en cours si elle
  // est dans la période, sinon la première.
  const lundiAffiche = (() => {
    if (periodicite === "SEMAINE") return debutPeriode;
    const lundis = moisDeLaPeriode.flatMap((m) => semainesDuMois(m));
    const courant = clePeriode(maintenant, "SEMAINE");
    return lundis.includes(courant) ? courant : (lundis[0] ?? null);
  })();

  const tauxDesSocietes = await lireTauxDesSocietes(montrees.map((s) => s.code), { maintenant });
  const personnesArbre = tous
    .filter((p) => !horsPilotage.has(p.id))
    .map((p) => ({
      id: p.id,
      responsableId: responsableSansHorsPilotage(p.responsableId, (id) => parId.get(id)?.responsableId ?? null, horsPilotage),
      actif: p.actif,
      societes: p.societes.map((s) => s.societeCode),
    }));

  const bandeaux = await Promise.all(
    montrees.map(async (societe) => {
      const [{ objectifs, tapees }, faits, objectifsSemaine] = await Promise.all([
        lireObjectifSociete(societe.code, { periodicite, debut: debutPeriode }, { maintenant }),
        compterEntonnoirSociete(societe.code, { debut, fin }),
        lundiAffiche && periodicite !== "SEMAINE"
          ? lireObjectifSociete(societe.code, { periodicite: "SEMAINE", debut: lundiAffiche }, { maintenant }).then((l) => l.objectifs)
          : Promise.resolve({} as Partial<Record<ColonneCascade, ValeurCascade>>),
      ]);
      const valeurDe = (colonne: ColonneCascade) => (objectifs[colonne] ? Number(objectifs[colonne]!.valeur) : null);
      const etapes = ETAPES_BANDEAU.map((colonne) => {
        const objectif = valeurDe(colonne);
        const fait = faits[colonne];
        return {
          colonne,
          libelle: LIBELLES_COLONNES[colonne],
          objectif,
          proposee: objectifs[colonne]?.proposee ?? false,
          fait,
          pourcentage: objectif && objectif > 0 ? Math.round((fait / objectif) * 100) : null,
          ton: tonAvancement(fait, objectif),
        };
      });
      const taux = tauxDesSocietes.get(societe.code)!;
      // La répartition de la société : les périmètres de ses « têtes ».
      let repartition: { etat: EtatRepartition; phrase: string | null } | null = null;
      const tetes = tetesDeLaSociete(personnesArbre, societe.code);
      const objectifRPlus = valeurDe("R_PLUS");
      if (objectifRPlus !== null && tetes.length > 0) {
        const lus = await lireObjectifsSurPeriode({
          utilisateurIds: tetes,
          debut: debutPeriode,
          fin: finPeriode,
          indicateurs: ["R_PLUS"],
          maintenant,
        });
        const total = lus.reduce((somme, o) => somme + Math.round(enNombre(o.cible)), 0);
        const etat = etatRepartition(objectifRPlus, total);
        repartition = { etat, phrase: phraseRepartition(etat, "R+") };
      }
      return {
        code: societe.code,
        nom: societe.nom,
        // Le grand chiffre se saisit d'un clic par les Founders, pour toutes
        // les sociétés, dans TOUTES les vues (décision de Louis du 10/12/2026).
        modifiable: tousNiveaux && !close,
        etapes,
        // Les taux, flèche par flèche (P+ → RDV se lit à part : P+ n'est pas une étape du bandeau).
        taux: TRANSITIONS_ENTONNOIR.map((t) => ({
          transition: t.valeur,
          libelle: t.libelle,
          de: t.de,
          vers: t.vers,
          pourMille: taux[t.valeur].pourMille,
          source: taux[t.valeur].source,
          // Le taux mesuré, sous la cible (23/12/2026) : lu, jamais recompté.
          reelPourMille: taux[t.valeur].reelPourMille ?? null,
        })),
        // En vue Semaine, « Cette semaine » redirait les chiffres du bandeau
        // (décision de Louis du 10/12/2026) : il ne s'affiche qu'aux autres vues.
        semaine:
          periodicite !== "SEMAINE" && lundiAffiche
            ? {
                lundi: lundiAffiche,
                rPlus: objectifsSemaine.R_PLUS ? Number(objectifsSemaine.R_PLUS.valeur) : null,
                calls: objectifsSemaine.COLD_CALL ? Number(objectifsSemaine.COLD_CALL.valeur) : null,
              }
            : null,
        repartition,
        // Ce qui est TAPÉ pour cette période, pour pré-remplir l'édition.
        saisies: tapees,
      };
    }),
  );

  // --- LE TABLEAU « MON PÉRIMÈTRE » ----------------------------------------
  const demandee = analyse.data.personne && parId.has(analyse.data.personne) ? analyse.data.personne : moi;
  const titulaire = demandee === moi || direction || cascade(moi).includes(demandee) ? demandee : moi;
  const fiche = parId.get(titulaire)!;
  const n1 = n1De(titulaire);
  const ids = [titulaire, ...n1];

  const [objectifs, suivi] = await Promise.all([
    lireObjectifsSurPeriode({
      utilisateurIds: ids,
      debut: debutPeriode,
      fin: finPeriode,
      indicateurs: COLONNES_CASCADE,
      maintenant,
    }),
    lireRealise({ contexte, personnes: ids, cascade, debut, fin, indicateurs: COLONNES_CASCADE, maintenant }),
  ]);
  const objectifDe = (id: string, colonne: string) =>
    objectifs.find((o) => o.utilisateurId === id && o.indicateur === colonne) ?? null;

  const peutFixer = (id: string) => {
    const personne = parId.get(id)!;
    return (
      saisissable &&
      ecrit &&
      refusFixation(contexte, {
        id,
        responsableId: personne.responsableId,
        actif: personne.actif,
        horsPilotageCommercial: personne.horsPilotageCommercial,
      }) === null
    );
  };
  const caseDe = (valeur: number | null, proposee: boolean, fait: number, modifiable: boolean): CaseCascade => ({
    valeur,
    proposee,
    fait,
    ton: tonAvancement(fait, valeur),
    modifiable,
  });

  const ligneDe = (id: string, quoi: "PERIMETRE" | "PERSO") =>
    Object.fromEntries(
      COLONNES_CASCADE.map((colonne) => {
        const objectif = objectifDe(id, colonne);
        const realise = suivi.realise(id, colonne, false);
        if (quoi === "PERIMETRE") {
          return [
            colonne,
            caseDe(
              objectif ? Math.round(enNombre(objectif.cible)) : null,
              objectif?.proposee ?? false,
              realise.perimetre ?? 0,
              // Le périmètre de qui a une équipe est une SOMME (23/12/2026) :
              // il ne se tape plus, ni pour soi ni pour un N-1 manager.
              peutFixer(id) && n1De(id).length === 0,
            ),
          ];
        }
        return [
          colonne,
          caseDe(
            objectif?.partPerso ? Math.round(enNombre(objectif.partPerso)) : null,
            objectif?.persoProposee ?? false,
            realise.personnel ?? 0,
            // Sa part perso, soi-même ; celle de n'importe qui, les Founders.
            saisissable && ecrit && (id === moi || tousNiveaux) && n1.length > 0,
          ),
        ];
      }),
    ) as Record<ColonneCascade, CaseCascade>;

  const perimetre = ligneDe(titulaire, "PERIMETRE");
  const perso = n1.length > 0 ? ligneDe(titulaire, "PERSO") : null;
  const lignesN1 = n1.map((id) => ({
    id,
    nom: nomComplet(parId.get(id)!.prenom, parId.get(id)!.nom),
    tailleEquipe: cascade(id).length,
    aDesN1: n1De(id).length > 0,
    cases: ligneDe(id, "PERIMETRE"),
  }));
  // « TOTAL DU PÉRIMÈTRE » (décision de Louis du 23/12/2026) : la SOMME
  // AUTOMATIQUE des lignes au-dessus — part perso + périmètre de chaque N-1 —,
  // en lecture seule. C'est la ligne du périmètre elle-même, calculée par le
  // service (`calculerCascadePersonne`) : l'écran ne fait aucune addition.
  const total =
    perso === null
      ? null
      : (Object.fromEntries(
          COLONNES_CASCADE.map((colonne) => [
            colonne,
            {
              valeur: perimetre[colonne].valeur,
              somme:
                (perso[colonne].valeur ?? 0) + lignesN1.reduce((s, ligne) => s + (ligne.cases[colonne].valeur ?? 0), 0),
            },
          ]),
        ) as Record<ColonneCascade, { valeur: number | null; somme: number }>);

  const responsable = fiche.responsableId ? parId.get(fiche.responsableId) : null;
  return reussite({
    ...entete,
    societes: visibles.map((s) => ({ code: s.code, nom: s.nom })),
    societeFiltree: montrees.length === 1 && visibles.length > 1 ? montrees[0].code : null,
    bandeaux,
    tableau: {
      titulaire: { id: titulaire, nom: nomComplet(fiche.prenom, fiche.nom), estMoi: titulaire === moi },
      responsable: responsable ? nomComplet(responsable.prenom, responsable.nom) : null,
      // Pour remonter d'un cran quand on regarde la répartition d'un N-1.
      retour: titulaire !== moi && fiche.responsableId ? fiche.responsableId : null,
      perimetre,
      perso,
      n1: lignesN1,
      total,
    },
  });
}

export type CascadeDeLaPeriode = Extract<Awaited<ReturnType<typeof lireCascade>>, { succes: true }>["donnees"];
