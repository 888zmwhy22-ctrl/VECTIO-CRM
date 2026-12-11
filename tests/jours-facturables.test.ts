/**
 * Le prévu et le CRA théorique en jours FACTURABLES (décision de Louis du
 * 11/12/2026) : jours ouvrés × (jours facturables par an ÷ jours ouvrés de
 * l'année), avec la version en vigueur sur le mois, un seul arrondi. Le CRA
 * réel ne bouge pas ; sans paramètre, repli sur les jours ouvrés, signalé.
 */

import { describe, expect, it } from "vitest";
import {
  caPrevisionnel,
  joursFacturablesEntre,
  joursOuvresEntre,
  previsionMensuelle,
  productionSurPeriodes,
  type MissionPourChiffres,
} from "@/lib/finance";

const ANNEE = 2027;
const OUVRES_ANNEE = joursOuvresEntre(new Date(ANNEE, 0, 1), new Date(ANNEE, 11, 31, 23, 59));
const ouvresDuMois = (mois: number) => joursOuvresEntre(new Date(ANNEE, mois, 1), new Date(ANNEE, mois + 1, 0, 23, 59));
const V218 = [{ dateEffet: "2026-01-01", joursFacturablesParAn: 218 }];
const facturables = (ouvres: number, parAn: number) => Math.round((ouvres * 100 * parAn) / OUVRES_ANNEE);

const mission: MissionPourChiffres = {
  id: "m-1",
  compteId: "c-1",
  statut: "EN_COURS",
  tjmVendu: 500,
  coutJournalier: 300,
  demarragePrevuLe: new Date(ANNEE, 0, 1),
  demarrageReelLe: new Date(ANNEE, 0, 1),
  finPrevueLe: new Date(ANNEE, 11, 31),
  finReelleLe: null,
  renouvellements: [],
};

describe("jours facturables sur une période", () => {
  it("jours ouvrés × facturables par an ÷ ouvrés de l'année, un seul arrondi", () => {
    const janvier = joursFacturablesEntre(new Date(ANNEE, 0, 1), new Date(ANNEE, 0, 31, 23, 59), V218);
    expect(janvier).toEqual({ centiemes: facturables(ouvresDuMois(0), 218), repli: false });
    expect(janvier.centiemes).toBeLessThan(ouvresDuMois(0) * 100);
    // L'année entière retombe exactement sur le paramètre.
    expect(joursFacturablesEntre(new Date(ANNEE, 0, 1), new Date(ANNEE, 11, 31, 23, 59), V218).centiemes).toBe(21_800);
  });

  it("chaque mois prend la version en vigueur son premier jour", () => {
    const versions = [
      { dateEffet: "2026-01-01", joursFacturablesParAn: 218 },
      { dateEffet: "2027-02-01", joursFacturablesParAn: 200 },
    ];
    const deuxMois = joursFacturablesEntre(new Date(ANNEE, 0, 1), new Date(ANNEE, 1, 28, 23, 59), versions);
    const attendu = Math.round((ouvresDuMois(0) * 100 * 218 + ouvresDuMois(1) * 100 * 200) / OUVRES_ANNEE);
    expect(deuxMois.centiemes).toBe(attendu);
  });

  it("sans paramètre : jours ouvrés, et le repli est dit", () => {
    expect(joursFacturablesEntre(new Date(ANNEE, 0, 1), new Date(ANNEE, 0, 31, 23, 59), undefined)).toEqual({
      centiemes: ouvresDuMois(0) * 100,
      repli: true,
    });
    expect(joursFacturablesEntre(new Date(ANNEE, 0, 1), new Date(ANNEE, 0, 31, 23, 59), []).repli).toBe(true);
  });
});

describe("le prévisionnel lit les jours facturables", () => {
  it("CA = facturables × TJM, marge = facturables × (TJM − coût), dans les trois lectures", () => {
    const jours = facturables(ouvresDuMois(0), 218);
    const prevision = previsionMensuelle([mission], ANNEE, { joursFacturables: V218 });
    expect(prevision.mois[0].caCentimes).toBe(jours * 500);
    expect(prevision.mois[0].margeCentimes).toBe(jours * 200);
    expect(prevision.repliJoursOuvres).toBe(false);
    // L'occupation reste rapportée aux jours ouvrés.
    expect(prevision.mois[0].joursCentiemes).toBe(ouvresDuMois(0) * 100);

    const janvier = { du: new Date(ANNEE, 0, 1), au: new Date(ANNEE, 0, 31, 23, 59, 59, 999) };
    expect(caPrevisionnel([mission], janvier, { joursFacturables: V218 }).centimes).toBe(jours * 500);
    expect(productionSurPeriodes([mission], [janvier], { joursFacturables: V218, cra: new Map() }).periodes[0].caCentimes).toBe(jours * 500);
  });

  it("dans l'autre sens : sans paramètre, le CA est celui des jours ouvrés, et marqué", () => {
    const prevision = previsionMensuelle([mission], ANNEE);
    expect(prevision.mois[0].caCentimes).toBe(ouvresDuMois(0) * 100 * 500);
    expect(prevision.repliJoursOuvres).toBe(true);
  });

  it("un CRA RÉEL ne bouge pas : ses jours, au TJM", () => {
    const janvier = { du: new Date(ANNEE, 0, 1), au: new Date(ANNEE, 0, 31, 23, 59, 59, 999) };
    const cra = new Map([[`m-1:${ANNEE}-01`, { joursCentiemes: 1_800 }]]);
    const ligne = productionSurPeriodes([mission], [janvier], { joursFacturables: V218, cra }).periodes[0];
    expect(ligne.caCentimes).toBe(1_800 * 500);
    expect(ligne.repliJoursOuvres).toBe(false);
  });

  it("un coût inconnu n'est jamais zéro : le CA va à part", () => {
    const sansCout = { ...mission, coutJournalier: null };
    const prevision = previsionMensuelle([sansCout], ANNEE, { joursFacturables: V218 });
    expect(prevision.mois[0].margeCentimes).toBe(0);
    expect(prevision.mois[0].caSansCoutCentimes).toBe(prevision.mois[0].caCentimes);
    expect(prevision.missionsSansCout).toBe(1);
  });
});
