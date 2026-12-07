/**
 * =============================================================================
 *  Service — Les objectifs en mois entiers (lot 16)
 * =============================================================================
 *  DÉCISION DE LOUIS DU 07/12/2026 : un objectif est un nombre entier par
 *  mois. Les objectifs déjà posés sont des RYTHMES par jour ouvré (« 8 /
 *  mois » valait 6,5 en mai). Ce geste les ARRONDIT, mois par mois, et écrit
 *  le résultat : une ligne `objectifs_mensuels` par mois, origine ARRONDI.
 *
 *  UN GESTE DE L'ADMINISTRATION, AVEC APERÇU : l'écran montre chaque mois,
 *  l'avant (la valeur exacte) et l'après (l'entier). Un clic sur « Convertir »
 *  écrit, dans UNE transaction, chaque ligne journalisée sous le nom de qui a
 *  cliqué. Rien ne se fait tout seul (règle 20) : en production, c'est Louis
 *  qui clique.
 *
 *  L'APERÇU ET L'ÉCRITURE CALCULENT LE MÊME PLAN (`planifierArrondi`), et
 *  c'est AUSSI le calcul de la lecture tant que rien n'est écrit
 *  (`valeurArrondieDuMois`) : convertir ne change aucun chiffre affiché, il
 *  le fige.
 *
 *  IDEMPOTENT PAR LA BASE : un mois qui a déjà sa ligne n'est pas dans le
 *  plan, et `@@unique([objectifId, mois])` refuse un doublon. Relancé, le
 *  geste n'a plus rien à faire. L'ancien rythme n'est pas touché.
 *
 *  HORS DU CATALOGUE D'API : un geste d'administration, comme la conversion
 *  des objectifs du lot 10a.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { signalerActivite } from "@/lib/signaux-activite";
import {
  arrondirAuPas,
  bornesDuMois,
  pasEntier,
  valeurExacteDuMois,
} from "@/lib/objectifs-mensuels";
import { enNombre, fraction, versionEnVigueur, type ObjectifCalcul, type VersionRythme } from "@/lib/rythmes-objectifs";
import { formaterValeurIndicateur } from "@/lib/rythme";
import { INDICATEURS_OBJECTIF, libelle, natureObjectif, uniteObjectif } from "@/lib/referentiels";
import { nomComplet } from "@/lib/utils";
import { echecDroit, reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { aLaPermission, exigerPermission } from "@/lib/services/droits";
import { journaliserCreation } from "@/lib/services/journal";
import { lireCalendrier } from "@/lib/services/calendrier";

const NOMS_DES_MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

/** Un mois à écrire : la valeur exacte de l'ancien rythme et son arrondi. */
export type MoisArrondi = {
  objectifId: string;
  mois: number;
  exacte: number;
  arrondie: bigint;
  prospectsSeulement: boolean;
  fixeParId: string | null;
};

/** Le plan : chaque mois d'un objectif annuel qui n'a pas encore sa ligne. */
async function planifierArrondi() {
  const [objectifs, cal] = await Promise.all([
    db.objectifAnnuel.findMany({
      orderBy: [{ annee: "asc" }, { indicateur: "asc" }],
      include: {
        utilisateur: { select: { prenom: true, nom: true } },
        rythmes: { orderBy: { appliqueDepuis: "asc" } },
        mensuels: { select: { mois: true } },
      },
    }),
    lireCalendrier(),
  ]);

  return objectifs
    .map((objectif) => {
      const calcul: ObjectifCalcul<VersionRythme & { fixeParId: string | null }> = {
        annee: objectif.annee,
        nature: natureObjectif(objectif.indicateur),
        versions: objectif.rythmes.map((rythme) => ({
          appliqueDepuis: rythme.appliqueDepuis,
          rythme:
            rythme.rythmeNumerateur === null || rythme.rythmeDenominateur === null
              ? null
              : fraction(rythme.rythmeNumerateur, rythme.rythmeDenominateur),
          prospectsSeulement: rythme.prospectsSeulement,
          fixeParId: rythme.fixeParId,
        })),
      };
      const dejaEcrits = new Set(objectif.mensuels.map((ligne) => ligne.mois));
      const mois: MoisArrondi[] = [];
      for (let numero = 1; numero <= 12; numero += 1) {
        if (dejaEcrits.has(numero)) continue;
        const exacte = valeurExacteDuMois(calcul, numero, cal);
        if (exacte === null) continue;
        const version = versionEnVigueur(calcul, bornesDuMois({ annee: objectif.annee, mois: numero }).fin);
        mois.push({
          objectifId: objectif.id,
          mois: numero,
          exacte: enNombre(exacte),
          arrondie: arrondirAuPas(exacte, pasEntier(objectif.indicateur)),
          prospectsSeulement: version?.prospectsSeulement ?? false,
          fixeParId: version?.fixeParId ?? null,
        });
      }
      return {
        objectifId: objectif.id,
        personne: nomComplet(objectif.utilisateur.prenom, objectif.utilisateur.nom),
        indicateur: objectif.indicateur,
        annee: objectif.annee,
        mois,
      };
    })
    .filter((ligne) => ligne.mois.length > 0);
}

/** L'aperçu : un objectif annuel par ligne, ses mois avant et après. Une lecture. */
export async function lireApercuArrondi(contexte: Contexte) {
  if (!aLaPermission(contexte, "REGLER_PILOTAGE")) {
    return echecDroit("Votre habilitation ne permet pas d'arrondir les objectifs.");
  }
  const plan = await planifierArrondi();
  const lire = (indicateur: string, valeur: number) => formaterValeurIndicateur(uniteObjectif(indicateur), valeur);
  const lignes = plan
    .map((ligne) => ({
      objectifId: ligne.objectifId,
      personne: ligne.personne,
      annee: ligne.annee,
      indicateur: libelle(INDICATEURS_OBJECTIF, ligne.indicateur),
      mois: ligne.mois.map((m) => ({
        mois: NOMS_DES_MOIS[m.mois - 1],
        avant: lire(ligne.indicateur, m.exacte),
        apres: lire(ligne.indicateur, Number(m.arrondie)),
        change: Math.abs(m.exacte - Number(m.arrondie)) > 1e-9,
      })),
    }))
    .sort((a, b) => a.personne.localeCompare(b.personne) || a.annee - b.annee || a.indicateur.localeCompare(b.indicateur));
  return reussite({
    lignes,
    mois: lignes.reduce((total, ligne) => total + ligne.mois.length, 0),
    changes: lignes.reduce((total, ligne) => total + ligne.mois.filter((m) => m.change).length, 0),
  });
}

export type ApercuArrondi = Extract<Awaited<ReturnType<typeof lireApercuArrondi>>, { succes: true }>["donnees"];

/**
 * ÉCRIT LE PLAN, en une transaction : une ligne par mois, journalisée. Le
 * « fixé par » reste celui de l'objectif d'origine — l'arrondi ne change pas
 * qui l'a fixé — ; le journal, lui, dit qui a cliqué.
 */
export async function arrondirObjectifs(contexte: Contexte): Promise<ResultatService<{ objectifs: number; mois: number }>> {
  const refus = exigerPermission(contexte, "REGLER_PILOTAGE");
  if (refus) return refus;

  const plan = await planifierArrondi();
  const tous = plan.flatMap((ligne) => ligne.mois);
  if (tous.length === 0) return reussite({ objectifs: 0, mois: 0 });

  await db.$transaction(
    async (transaction) => {
      for (const m of tous) {
        const creee = await transaction.objectifMensuel.create({
          data: {
            objectifId: m.objectifId,
            mois: m.mois,
            valeur: m.arrondie,
            prospectsSeulement: m.prospectsSeulement,
            origine: "ARRONDI",
            fixeParId: m.fixeParId,
          },
        });
        await journaliserCreation(transaction, "OBJECTIF_MENSUEL", creee.id, contexte);
      }
    },
    { timeout: 60_000 },
  );

  signalerActivite();
  return reussite({ objectifs: plan.length, mois: tous.length });
}
