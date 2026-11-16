/**
 * =============================================================================
 *  Lot « Variable » — les primes d'un démarrage (calcul pur)
 * =============================================================================
 *  Une prime se gagne sur des jours RÉELLEMENT travaillés ; l'estimation ne
 *  rend jamais une prime acquise. Le barème est celui du jour du D+, pour le
 *  poste qu'occupait ce jour-là le porteur figé au D+.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { calendrier } from "@/lib/calendrier";
import type { BaremeLu, ComposanteLue } from "@/lib/baremes";
import {
  confirmeLeCompte,
  etatDuDemarrage,
  joursTravailles,
  moisDePrestation,
  primesDeDemarrage,
  uniteEnJours,
  type MissionDuVariable,
} from "@/lib/variable";

const CALENDRIER = calendrier();

function mission(surcharge: Partial<MissionDuVariable> = {}): MissionDuVariable {
  return {
    id: "m1",
    compteId: "c1",
    candidatId: "k1",
    porteurAuDPlusId: "bm",
    statut: "EN_COURS",
    motifFin: null,
    demarrageReelLe: new Date("2026-01-05T00:00:00"),
    finReelleLe: null,
    tauxOccupation: null,
    tjmVendu: 600,
    renouvellements: [],
    compteDejaClientAvantCrm: false,
    ouvreLeCompte: false,
    ...surcharge,
  };
}

function composante(type: ComposanteLue["type"], reglages: Partial<ComposanteLue> = {}): ComposanteLue {
  return {
    type,
    active: true,
    montantCentimes: null,
    tauxCentiemes: null,
    seuilCentimes: null,
    joursAcquisition: null,
    delaiMois: null,
    seuilJours: null,
    paliers: [],
    ...reglages,
  };
}

const BAREME_BM: BaremeLu = {
  id: "bareme-bm",
  posteId: "poste-bm",
  dateEffet: "2026-01-01",
  composantes: [
    composante("PRIME_DEMARRAGE", { montantCentimes: 100_000, joursAcquisition: 60 }),
    composante("PRIME_OUVERTURE", { montantCentimes: 150_000 }),
    composante("PRIME_CONFIRMATION", { montantCentimes: 50_000, delaiMois: 12 }),
  ],
};

/** 20 jours par mois de CRA à partir de janvier. */
function craMensuels(nombre: number, jours = 20) {
  return Array.from({ length: nombre }, (_, n) => ({ mois: `2026-${String(n + 1).padStart(2, "0")}`, centiemes: jours * 100 }));
}

describe("les jours travaillés d'une mission", () => {
  it("un mois avec CRA ne lit que le CRA ; un mois sans CRA lit les factures", () => {
    const jours = joursTravailles({
      mission: mission(),
      cra: [{ mois: "2026-01", centiemes: 1900 }],
      factures: [
        { mois: "2026-01", quantiteJoursCentiemes: 2000, montantHtCentimes: 1_200_000 },
        { mois: "2026-02", quantiteJoursCentiemes: 1800, montantHtCentimes: 1_080_000 },
      ],
    });
    expect(jours).toEqual([
      { mois: "2026-01", centiemes: 1900, source: "CRA" },
      { mois: "2026-02", centiemes: 1800, source: "FACTURE" },
    ]);
  });

  it("une facture sans quantité se convertit : montant HT ÷ TJM en vigueur", () => {
    const avecAvenant = mission({
      renouvellements: [{ prendEffetLe: new Date("2026-03-01T00:00:00"), tjmVendu: 650, signeLe: new Date("2026-02-15T00:00:00") }],
    });
    const jours = joursTravailles({
      mission: avecAvenant,
      cra: [],
      factures: [
        // 12 000 € à 600 € = 20 jours ; en mars, l'avenant porte le TJM à 650 €.
        { mois: "2026-02", quantiteJoursCentiemes: null, montantHtCentimes: 1_200_000 },
        { mois: "2026-03", quantiteJoursCentiemes: null, montantHtCentimes: 1_300_000 },
      ],
    });
    expect(jours.map((ligne) => ligne.centiemes)).toEqual([2000, 2000]);
  });

  it("reconnaît une unité en jours et le mois de prestation d'une facture", () => {
    expect(uniteEnJours("Jours")).toBe(true);
    expect(uniteEnJours("j")).toBe(true);
    expect(uniteEnJours("heure")).toBe(false);
    expect(moisDePrestation({ emiseLe: new Date("2026-03-03T10:00:00"), prestationDu: null })).toBe("2026-02");
    expect(moisDePrestation({ emiseLe: new Date("2026-03-03T10:00:00"), prestationDu: new Date("2026-03-01T00:00:00") })).toBe("2026-03");
  });
});

describe("l'acquisition d'un démarrage", () => {
  const etat = (m: MissionDuVariable, jours: ReturnType<typeof craMensuels>) =>
    etatDuDemarrage({
      mission: m,
      jours: jours.map((ligne) => ({ ...ligne, source: "CRA" as const })),
      seuilJours: 60,
      calendrier: CALENDRIER,
      aujourdhui: "2026-02-15",
    });

  it("acquise le mois où le cumul RÉEL franchit 60 jours", () => {
    const resultat = etat(mission(), craMensuels(4));
    expect(resultat.statut).toBe("ACQUISE");
    expect(resultat.acquisLe).toBe("2026-03");
  });

  it("en attente sous 60 jours, avec une date prévue estimée — jamais une acquisition", () => {
    const resultat = etat(mission(), craMensuels(1));
    expect(resultat.statut).toBe("EN_ATTENTE");
    expect(resultat.acquisLe).toBeNull();
    expect(resultat.cumulCentiemes).toBe(2000);
    // 40 jours ouvrés restent à partir du 1er février : fin mars.
    expect(resultat.prevueLe?.slice(0, 7)).toBe("2026-03");
  });

  it("perdue si la mission s'arrête clairement avant 60 jours", () => {
    const arretee = mission({ statut: "TERMINEE", finReelleLe: new Date("2026-02-13T00:00:00"), motifFin: "NON_RENOUVELLEMENT" });
    const resultat = etat(arretee, craMensuels(1));
    expect(resultat.statut).toBe("PERDUE");
    expect(resultat.motif).toContain("avant 60 jours");
  });

  it("en attente si la mission terminée a atteint 60 jours en estimation, faute de CRA", () => {
    const terminee = mission({ statut: "TERMINEE", finReelleLe: new Date("2026-04-30T00:00:00"), motifFin: "FIN_PROJET" });
    const resultat = etat(terminee, craMensuels(2));
    expect(resultat.statut).toBe("EN_ATTENTE");
  });

  it("une rupture de période d'essai fait toujours perdre la prime, même au-delà du seuil", () => {
    const rompue = mission({ statut: "TERMINEE", finReelleLe: new Date("2026-04-30T00:00:00"), motifFin: "RUPTURE_PERIODE_ESSAI" });
    expect(etat(rompue, craMensuels(4)).statut).toBe("PERDUE");
  });

  it("un temps partiel décale la date prévue, pas le seuil", () => {
    const partiel = etat(mission({ tauxOccupation: 50 }), craMensuels(1, 10));
    const plein = etat(mission(), craMensuels(1));
    expect(partiel.prevueLe! > plein.prevueLe!).toBe(true);
  });
});

describe("les primes d'un démarrage", () => {
  const postes = new Map([["bm", [{ posteId: "poste-bm", du: "2026-01-01" }]]]);
  const baremes = new Map([["poste-bm", [BAREME_BM]]]);

  function calculer(missions: MissionDuVariable[], jours: Record<string, number> = {}) {
    return primesDeDemarrage({
      missions,
      joursParMission: new Map(missions.map((m) => [m.id, craMensuels(jours[m.id] ?? 0).map((l) => ({ ...l, source: "CRA" as const }))])),
      postes,
      baremes,
      calendrier: CALENDRIER,
      aujourdhui: "2026-11-16",
    }).lignes;
  }

  it("ouverture puis confirmation : même BM, dans les 12 mois, première mission en cours", () => {
    const premiere = mission({ id: "m1", ouvreLeCompte: true });
    const seconde = mission({ id: "m2", candidatId: "k2", demarrageReelLe: new Date("2026-06-01T00:00:00") });
    const lignes = calculer([premiere, seconde], { m1: 4, m2: 4 });
    expect(lignes.map((ligne) => [ligne.cle, ligne.montantCentimes, ligne.statut])).toEqual([
      ["DPLUS:m1", 100_000, "ACQUISE"],
      ["OUVERTURE:m1", 150_000, "ACQUISE"],
      ["DPLUS:m2", 100_000, "ACQUISE"],
      ["CONFIRMATION:m2", 50_000, "ACQUISE"],
    ]);
  });

  it("pas de confirmation si la première mission est terminée au second D+", () => {
    const premiere = mission({ id: "m1", ouvreLeCompte: true, statut: "TERMINEE", finReelleLe: new Date("2026-05-15T00:00:00") });
    const seconde = mission({ id: "m2", demarrageReelLe: new Date("2026-06-01T00:00:00") });
    expect(confirmeLeCompte(seconde, [premiere, seconde], 12)).toBe(false);
    expect(calculer([premiere, seconde]).some((ligne) => ligne.type === "PRIME_CONFIRMATION")).toBe(false);
  });

  it("pas de confirmation par un autre BM, ni au-delà du délai, ni sur un client d'avant le CRM", () => {
    const premiere = mission({ id: "m1", ouvreLeCompte: true });
    expect(confirmeLeCompte(mission({ id: "m2", porteurAuDPlusId: "autre", demarrageReelLe: new Date("2026-06-01T00:00:00") }), [premiere, mission({ id: "m2", porteurAuDPlusId: "autre", demarrageReelLe: new Date("2026-06-01T00:00:00") })], 12)).toBe(false);
    const tardive = mission({ id: "m2", demarrageReelLe: new Date("2027-02-01T00:00:00") });
    expect(confirmeLeCompte(tardive, [premiere, tardive], 12)).toBe(false);
    const historique = mission({ id: "m1", ouvreLeCompte: false, compteDejaClientAvantCrm: true });
    const seconde = mission({ id: "m2", compteDejaClientAvantCrm: true, demarrageReelLe: new Date("2026-06-01T00:00:00") });
    expect(confirmeLeCompte(seconde, [historique, seconde], 12)).toBe(false);
  });

  it("un compte déjà client avant le CRM ne rapporte pas d'ouverture", () => {
    const lignes = calculer([mission({ ouvreLeCompte: true, compteDejaClientAvantCrm: true })]);
    expect(lignes.map((ligne) => ligne.type)).toEqual(["PRIME_DEMARRAGE"]);
  });

  it("le barème est celui du poste au jour du D+ : un BM passé BUM garde ses primes de BM", () => {
    const bum: BaremeLu = { id: "bareme-bum", posteId: "poste-bum", dateEffet: "2026-01-01", composantes: [composante("MARGE_PERIMETRE", { tauxCentiemes: 500 })] };
    const historique = new Map([["bm", [{ posteId: "poste-bm", du: "2026-01-01" }, { posteId: "poste-bum", du: "2026-03-01" }]]]);
    const lignes = primesDeDemarrage({
      missions: [mission({ id: "avant" }), mission({ id: "apres", compteId: "c2", demarrageReelLe: new Date("2026-03-10T00:00:00") })],
      joursParMission: new Map(),
      postes: historique,
      baremes: new Map([["poste-bm", [BAREME_BM]], ["poste-bum", [bum]]]),
      calendrier: CALENDRIER,
      aujourdhui: "2026-11-16",
    }).lignes;
    // Le D+ de janvier paie comme BM ; celui de mars, devenu BUM, ne paie pas
    // de prime : pas de double comptage avec la marge.
    expect(lignes.map((ligne) => ligne.cle)).toEqual(["DPLUS:avant"]);
  });

  it("un barème modifié en cours d'année ne change pas le passé", () => {
    const nouveau: BaremeLu = { ...BAREME_BM, id: "v2", dateEffet: "2026-07-01", composantes: [composante("PRIME_DEMARRAGE", { montantCentimes: 120_000, joursAcquisition: 60 })] };
    const lignes = primesDeDemarrage({
      missions: [mission({ id: "janvier" }), mission({ id: "aout", compteId: "c2", demarrageReelLe: new Date("2026-08-03T00:00:00") })],
      joursParMission: new Map(),
      postes,
      baremes: new Map([["poste-bm", [BAREME_BM, nouveau]]]),
      calendrier: CALENDRIER,
      aujourdhui: "2026-11-16",
    }).lignes;
    expect(lignes.map((ligne) => [ligne.cle, ligne.montantCentimes, ligne.baremeId])).toEqual([
      ["DPLUS:janvier", 100_000, "bareme-bm"],
      ["DPLUS:aout", 120_000, "v2"],
    ]);
  });

  it("toute la prime va au porteur au D+, jamais à qui a sourcé", () => {
    const lignes = calculer([mission({ porteurAuDPlusId: "bm" })]);
    expect(lignes.every((ligne) => ligne.personneId === "bm")).toBe(true);
  });
});
