/**
 * =============================================================================
 *  Lot 16 — des objectifs par mois, en entiers ; un prévisionnel mois par mois
 * =============================================================================
 *  Décision de Louis du 07/12/2026 : un objectif se fixe par mois, en nombre
 *  entier ; le trimestre et l'année en sont la somme ; une semaine n'en a pas.
 *  Les objectifs déjà saisis en rythme se CONVERTISSENT une fois, arrondis,
 *  depuis Réglages du pilotage. Et l'onglet Finance montre le CA et la marge
 *  brute prévisionnels, mois par mois — un coût inconnu jamais compté zéro.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { calendrier } from "@/lib/calendrier";
import { previsionMensuelle, type MissionPourChiffres } from "@/lib/finance";
import {
  arrondirAuPas,
  estEntiere,
  moisEntiersDe,
  valeurSurMois,
} from "@/lib/objectifs-mensuels";
import { fraction } from "@/lib/rythmes-objectifs";
import { existsSync } from "node:fs";
import * as objectifs from "@/lib/services/objectifs";
import { lireCalendrier } from "@/lib/services/calendrier";
import { creerUtilisateur } from "../outils";

const CAL = calendrier();

describe("le calcul, sans base", () => {
  it("une période a un objectif si elle est faite de mois entiers, et seulement alors", () => {
    expect(moisEntiersDe("2026-04-01", "2026-06-30")).toEqual([
      { annee: 2026, mois: 4 },
      { annee: 2026, mois: 5 },
      { annee: 2026, mois: 6 },
    ]);
    expect(moisEntiersDe("2026-11-09", "2026-11-15")).toBeNull();
    expect(moisEntiersDe("2026-11-01", "2026-11-29")).toBeNull();
  });

  it("arrondit à l'entier le plus proche, la moitié vers le haut, sans flottant", () => {
    expect(arrondirAuPas(fraction(15, 2), BigInt(1))).toBe(BigInt(8));
    expect(arrondirAuPas(fraction(29, 4), BigInt(1))).toBe(BigInt(7));
    // Des centimes ramenés à l'euro entier.
    expect(arrondirAuPas(fraction(123_456), BigInt(100))).toBe(BigInt(123_500));
    expect(estEntiere("CA", BigInt(123_500))).toBe(true);
    expect(estEntiere("CA", BigInt(123_456))).toBe(false);
    expect(estEntiere("ETP", BigInt(1250))).toBe(false);
  });

  it("un flux somme les mois qui ont un objectif ; aucun → pas d'objectif ; un stock lit le dernier", () => {
    const mois = [1, 2, 3].map((m) => ({ annee: 2026, mois: m }));
    const valeurs = new Map([[1, BigInt(5)], [3, BigInt(7)]]);
    expect(valeurSurMois("FLUX", mois, (m) => valeurs.get(m.mois) ?? null)).toBe(BigInt(12));
    expect(valeurSurMois("FLUX", mois, () => null)).toBeNull();
    expect(valeurSurMois("STOCK", mois, (m) => valeurs.get(m.mois) ?? null)).toBe(BigInt(7));
  });
});

describe("l'ancien rythme, relu sans conversion", () => {
  async function ancienRythme() {
    const [cosmic, founder] = await Promise.all([creerUtilisateur("COSMIC_FOUNDER"), creerUtilisateur("FOUNDER")]);
    const objectif = await db.objectifAnnuel.create({
      data: { utilisateurId: founder.id, annee: 2026, indicateur: "P_PLUS" },
    });
    // 21 P+ pour 4 jours ouvrés : un rythme qui ne tombe juste sur aucun mois.
    await db.rythmeObjectif.create({
      data: {
        objectifId: objectif.id,
        appliqueDepuis: "2026-01-01",
        rythmeNumerateur: BigInt(21),
        rythmeDenominateur: BigInt(4),
        echelleSaisie: "SEMAINE",
        fixeParId: cosmic.id,
      },
    });
    return { cosmic, founder, objectif };
  }

  it("sans conversion, l'ancien rythme se relit en silence, arrondi au mois : personne ne perd son objectif (23/12/2026)", async () => {
    const { founder, objectif } = await ancienRythme();
    const cal = await lireCalendrier();
    const enMai = (21 * cal.joursOuvres("2026-05-01", "2026-05-31")) / 4;
    const mai = await objectifs.lireObjectifsSurPeriode({
      utilisateurIds: [founder.id],
      debut: "2026-05-01",
      fin: "2026-05-31",
      indicateurs: ["P_PLUS"],
    });
    expect(Number(mai[0].cible.n) / Number(mai[0].cible.d)).toBe(Math.round(enMai));
    // Lire n'écrit rien : aucune ligne mensuelle n'est posée.
    expect(await db.objectifMensuel.count({ where: { objectifId: objectif.id } })).toBe(0);
    // L'écran d'arrondi est retiré : son service n'existe plus.
    expect(existsSync("src/lib/services/arrondi-objectifs.ts")).toBe(false);
  });
});

describe("le prévisionnel mois par mois", () => {
  const mission = (surcharge: Partial<MissionPourChiffres>): MissionPourChiffres => ({
    id: "m",
    compteId: "c",
    statut: "EN_COURS",
    tjmVendu: 500,
    coutJournalier: 300,
    demarragePrevuLe: new Date(2026, 0, 5),
    demarrageReelLe: new Date(2026, 0, 5),
    finPrevueLe: null,
    finReelleLe: null,
    renouvellements: [],
    ...surcharge,
  });

  it("douze mois dont la somme fait le total ; la marge vient du coût connu", () => {
    const prevision = previsionMensuelle(
      [mission({ id: "a", statut: "TERMINEE", finReelleLe: new Date(2026, 2, 31) })],
      2026,
    );
    expect(prevision.mois).toHaveLength(12);
    expect(prevision.mois.reduce((t, m) => t + m.caCentimes, 0)).toBe(prevision.caCentimes);
    expect(prevision.mois.slice(3).every((m) => m.caCentimes === 0)).toBe(true);
    // Mars : jours ouvrés × 500 €, marge (500 − 300) × jours.
    const jours = CAL.joursOuvres("2026-03-01", "2026-03-31");
    expect(prevision.mois[2]).toMatchObject({ caCentimes: jours * 50_000, margeCentimes: jours * 20_000 });
    expect(prevision.missionsSansFin).toBe(0);
  });

  it("un coût inconnu n'est jamais une marge nulle : il est mis à part et compté", () => {
    const prevision = previsionMensuelle(
      [
        mission({ id: "connue", finPrevueLe: new Date(2026, 11, 31) }),
        mission({ id: "inconnue", coutJournalier: null, tjmVendu: 400 }),
        mission({ id: "annulee", statut: "ANNULEE" }),
      ],
      2026,
    );
    expect(prevision.missions).toBe(2);
    expect(prevision.missionsSansCout).toBe(1);
    expect(prevision.missionsSansFin).toBe(1);
    for (const mois of prevision.mois) {
      // La marge ne porte que sur le CA dont le coût est connu : 200 € sur 500 €.
      expect(mois.margeCentimes * 5).toBe((mois.caCentimes - mois.caSansCoutCentimes) * 2);
    }
    expect(prevision.caSansCoutCentimes).toBeGreaterThan(0);
  });

  it("une autre année ne compte que ses propres mois", () => {
    const prevision = previsionMensuelle(
      [mission({ id: "a", statut: "TERMINEE", finReelleLe: new Date(2026, 2, 31) })],
      2027,
    );
    expect([prevision.caCentimes, prevision.missions]).toEqual([0, 0]);
  });
});
