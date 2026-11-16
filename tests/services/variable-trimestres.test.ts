/**
 * =============================================================================
 *  Lot « Variable » — les composantes trimestrielles (calcul pur)
 * =============================================================================
 *  Bonus par paliers (seul le plus haut atteint est payé, un D+ ne compte
 *  qu'acquis), modulation par l'intercontrat (jamais sous zéro, D+ jamais
 *  touchés), pourcentage de marge au-delà du seuil, croissances organique et
 *  financière, et le découpage d'un trimestre quand le poste change.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { calendrier } from "@/lib/calendrier";
import type { BaremeLu, ComposanteLue } from "@/lib/baremes";
import {
  atteinteOrganique,
  joursIntercontratImputes,
  lignesDuSegment,
  segmentsDuTrimestre,
  trimestresDeLAnnee,
  type DonneesSegment,
  type EtatDemarrage,
  type Segment,
} from "@/lib/variable";

const CALENDRIER = calendrier();
const T1 = trimestresDeLAnnee(2026)[0];

function composante(type: ComposanteLue["type"], reglages: Partial<ComposanteLue> = {}): ComposanteLue {
  return { type, active: true, montantCentimes: null, tauxCentiemes: null, seuilCentimes: null, joursAcquisition: null, delaiMois: null, seuilJours: null, paliers: [], ...reglages };
}

const PALIERS_BONUS = [
  { seuil: 2, montantCentimes: 100_000, tauxCentiemes: null },
  { seuil: 4, montantCentimes: 250_000, tauxCentiemes: null },
];

function segment(composantes: ComposanteLue[]): Segment {
  return { trimestre: T1, posteId: "p", bareme: { id: "b", posteId: "p", dateEffet: "2026-01-01", composantes }, du: T1.debut, au: T1.fin };
}

const DONNEES: DonneesSegment = { termine: true, marge: null, margeN1Centimes: null, objectifMargeCentimes: null, etp: null, joursIntercontrat: null };

function demarrage(jourDPlus: string, statut: EtatDemarrage["statut"], acquisLe: string | null = null) {
  return { jourDPlus, statut, acquisLe, cumulCentiemes: 0, seuilJours: 60, prevueLe: null, motif: null };
}

describe("le bonus trimestriel", () => {
  const bonus = segment([composante("BONUS_TRIMESTRIEL", { paliers: PALIERS_BONUS })]);

  it("seul le palier le plus haut atteint par les D+ ACQUIS est payé ; le reste attend", () => {
    const [ligne] = lignesDuSegment({
      personneId: "bm",
      segment: bonus,
      donnees: DONNEES,
      demarrages: [
        demarrage("2026-01-12", "ACQUISE", "2026-03"),
        demarrage("2026-02-02", "ACQUISE", "2026-04"),
        demarrage("2026-02-20", "ACQUISE", "2026-05"),
        demarrage("2026-03-10", "EN_ATTENTE"),
        demarrage("2026-04-01", "ACQUISE", "2026-06"),
      ],
    });
    expect(ligne.montantCentimes).toBe(100_000);
    // Si le D+ en attente aboutit, le palier monte à 4.
    expect(ligne.potentielCentimes).toBe(250_000);
    expect(ligne.statut).toBe("ACQUISE");
    // Acquis au mois où le dernier D+ compté a franchi ses jours.
    expect(ligne.acquisLe).toBe("2026-05");
    expect(ligne.cle).toBe("BONUS:bm:2026-T1:p");
  });

  it("se recalcule quand une mission s'arrête : un D+ perdu ne compte plus", () => {
    const [ligne] = lignesDuSegment({
      personneId: "bm",
      segment: bonus,
      donnees: DONNEES,
      demarrages: [demarrage("2026-01-12", "ACQUISE", "2026-03"), demarrage("2026-02-02", "PERDUE")],
    });
    expect(ligne.montantCentimes).toBe(0);
    expect(ligne.potentielCentimes).toBe(0);
    expect(ligne.statut).toBe("PERDUE");
  });

  it("reste en attente tant que le trimestre n'est pas fini", () => {
    const [ligne] = lignesDuSegment({
      personneId: "bm",
      segment: bonus,
      donnees: { ...DONNEES, termine: false },
      demarrages: [demarrage("2026-01-12", "ACQUISE", "2026-03"), demarrage("2026-02-02", "ACQUISE", "2026-03")],
    });
    expect(ligne.statut).toBe("EN_ATTENTE");
    expect(ligne.montantCentimes).toBe(100_000);
  });

  it("la modulation d'intercontrat réduit le bonus, jamais sous zéro", () => {
    const moduler = (tauxCentiemes: number, jours: number) =>
      lignesDuSegment({
        personneId: "bm",
        segment: segment([
          composante("BONUS_TRIMESTRIEL", { paliers: PALIERS_BONUS }),
          composante("MODULATION_INTERCONTRAT", { seuilJours: 20, tauxCentiemes }),
        ]),
        donnees: { ...DONNEES, joursIntercontrat: jours },
        demarrages: [demarrage("2026-01-12", "ACQUISE", "2026-03"), demarrage("2026-02-02", "ACQUISE", "2026-03")],
      })[0];
    expect(moduler(2500, 20).montantCentimes).toBe(100_000); // au seuil : rien
    expect(moduler(2500, 21).montantCentimes).toBe(75_000);
    expect(moduler(15_000, 30).montantCentimes).toBe(0); // 150 % : plancher à zéro
  });
});

describe("les composantes sur la marge", () => {
  it("un pourcentage de la marge au-delà du seuil, en attente tant que des coûts manquent", () => {
    const marge = segment([composante("MARGE_PERIMETRE", { tauxCentiemes: 500, seuilCentimes: 2_000_000 })]);
    const connue = lignesDuSegment({
      personneId: "bum",
      segment: marge,
      donnees: { ...DONNEES, marge: { centimes: 6_000_000, complete: true, manquants: [] } },
      demarrages: [],
    })[0];
    // 5 % de (60 000 − 20 000) = 2 000 €.
    expect(connue.montantCentimes).toBe(200_000);
    expect(connue.statut).toBe("ACQUISE");

    const incomplete = lignesDuSegment({
      personneId: "bum",
      segment: marge,
      donnees: { ...DONNEES, marge: { centimes: 6_000_000, complete: true, manquants: ["Hugo — mars 2026"] } },
      demarrages: [],
    })[0];
    expect(incomplete.statut).toBe("EN_ATTENTE");
    expect(incomplete.motif).toBe("Coûts non renseignés");
  });

  it("croissance organique : (fin − début) ÷ (objectif − début), sans palier si l'objectif n'est pas au-dessus du départ", () => {
    expect(atteinteOrganique({ debutCentiemes: 1000, finCentiemes: 1150, objectifCentiemes: 1200 }).centiemes).toBe(7500);
    expect(atteinteOrganique({ debutCentiemes: 1000, finCentiemes: 1150, objectifCentiemes: 1000 }).nonApplicable).toBe(
      "Objectif non applicable",
    );

    const organique = segment([
      composante("CROISSANCE_ORGANIQUE", {
        paliers: [
          { seuil: 5000, montantCentimes: 50_000, tauxCentiemes: null },
          { seuil: 10_000, montantCentimes: 150_000, tauxCentiemes: null },
        ],
      }),
    ]);
    const atteinte = (finCentiemes: number, objectifCentiemes: number) =>
      lignesDuSegment({
        personneId: "bum",
        segment: organique,
        donnees: { ...DONNEES, etp: { debutCentiemes: 1000, finCentiemes, objectifCentiemes } },
        demarrages: [],
      })[0];
    expect(atteinte(1150, 1200).montantCentimes).toBe(50_000);
    expect(atteinte(1250, 1200).montantCentimes).toBe(150_000);
    const nonApplicable = atteinte(1250, 900);
    expect(nonApplicable.montantCentimes).toBe(0);
    expect(nonApplicable.motif).toBe("Objectif non applicable");
  });

  it("croissance financière : paliers sur l'objectif, l'an passé affiché pour information", () => {
    const [ligne] = lignesDuSegment({
      personneId: "bum",
      segment: segment([
        composante("CROISSANCE_FINANCIERE", { paliers: [{ seuil: 10_000, montantCentimes: null, tauxCentiemes: 100 }] }),
      ]),
      donnees: {
        ...DONNEES,
        marge: { centimes: 5_000_000, complete: true, manquants: [] },
        objectifMargeCentimes: 4_500_000,
        margeN1Centimes: 6_000_000,
      },
      demarrages: [],
    });
    // 111 % de l'objectif : palier 100 % atteint, 1 % de 50 000 € = 500 €,
    // même si l'an passé faisait mieux.
    expect(ligne.montantCentimes).toBe(50_000);
    expect(ligne.detail?.replace(/\s/g, " ")).toContain("l'an passé 60 000 €");
  });
});

describe("le découpage d'un trimestre", () => {
  it("un passage BM → BUM le 1er mars fait deux segments ; chaque poste suit son barème du 1er janvier", () => {
    const bm: BaremeLu = { id: "bm-v1", posteId: "bm", dateEffet: "2026-01-01", composantes: [] };
    const bumAvant: BaremeLu = { id: "bum-v1", posteId: "bum", dateEffet: "2026-01-01", composantes: [] };
    // Créée le 15 février : ne vaut qu'à partir du 2e trimestre.
    const bumApres: BaremeLu = { id: "bum-v2", posteId: "bum", dateEffet: "2026-02-15", composantes: [] };
    const segments = segmentsDuTrimestre(
      T1,
      [
        { posteId: "bm", du: "2025-09-01" },
        { posteId: "bum", du: "2026-03-01" },
      ],
      new Map([
        ["bm", [bm]],
        ["bum", [bumAvant, bumApres]],
      ]),
    );
    expect(segments.map((s) => [s.posteId, s.du, s.au, s.bareme.id])).toEqual([
      ["bm", "2026-01-01", "2026-02-28", "bm-v1"],
      ["bum", "2026-03-01", "2026-03-31", "bum-v1"],
    ]);
  });
});

describe("l'intercontrat imputé", () => {
  it("compte les jours ouvrés sans mission d'un salarié, au porteur de sa dernière mission", () => {
    const jours = joursIntercontratImputes({
      consultants: [
        {
          salarie: true,
          missions: [
            { proprietaireId: "bm", debut: new Date("2025-06-02T00:00:00"), fin: new Date("2026-01-30T00:00:00"), motifFin: "FIN_PROJET" },
            { proprietaireId: "autre", debut: new Date("2026-02-16T00:00:00"), fin: null, motifFin: null },
          ],
        },
        // Un freelance ne fait pas d'intercontrat ; un départ y met fin.
        { salarie: false, missions: [{ proprietaireId: "bm", debut: new Date("2025-06-02T00:00:00"), fin: new Date("2026-01-09T00:00:00"), motifFin: "FIN_PROJET" }] },
        { salarie: true, missions: [{ proprietaireId: "bm", debut: new Date("2025-06-02T00:00:00"), fin: new Date("2026-01-09T00:00:00"), motifFin: "DEPART_CONSULTANT" }] },
      ],
      du: T1.debut,
      au: T1.fin,
      calendrier: CALENDRIER,
    });
    // Du 2 au 13 février : 10 jours ouvrés.
    expect(jours.get("bm")).toBe(10);
    expect(jours.has("autre")).toBe(false);
  });
});
