/**
 * La moulinette TJM : les cinq cas de contrôle de Louis, au centime près, avec
 * les paramètres de son fichier Excel — 216 jours facturables (251 ouvrés − 35),
 * tickets 7,20 €/jour, Navigo 90,80 €/mois, taux de charge 1,5 et structure
 * 0,3 du brut, soit charges 50 % et structure 20 % du coût chargé (1,8).
 */

import { describe, expect, it } from "vitest";
import {
  augmenter,
  brutAnnuelDepuisMensuel,
  coefficientGlobal,
  coutFreelance,
  coutSalarie,
  margeBrute,
  salaireDepuisCoutJournalier,
  tarifDeReference,
  variation,
} from "@/lib/moulinette";
import { coutJournalierSalarie, montantParJour, type ParametresCout } from "@/lib/cout-employeur";

const EXCEL: ParametresCout = {
  dateEffet: "2026-01-01",
  tauxChargesCentiemes: 5_000,
  tauxStructureCentiemes: 2_000,
  joursFacturablesParAn: 216,
  ticketsRestaurantCentimesParJour: 720,
  transportCentimesParJour: 0,
  mutuelleCentimesParJour: 0,
  transportCentimesParMois: 9_080,
};

function centimes(cout: ReturnType<typeof coutSalarie>): number {
  if (!cout.connu) throw new Error(cout.raison);
  return cout.centimes;
}

describe("les cas de contrôle de Louis", () => {
  it("le coefficient global vaut 1,8, comme 1,5 + 0,3 dans l'Excel", () => {
    expect(coefficientGlobal(EXCEL)).toBe(1.8);
  });

  it("cas 1 — CDI 50 000 €/an, objectif 40 %, prix de vente 580 €", () => {
    const cout = centimes(coutSalarie(5_000_000, EXCEL));
    expect(cout).toBe(42_891);
    expect(tarifDeReference(cout, { mode: "POURCENT", centiemes: 4_000 })).toBe(71_485);
    expect(margeBrute(58_000, cout)).toEqual({ centimes: 15_109, pourcentCentiemes: 2_605 });
  });

  it("cas 2 — CDI 3 715 €/mois sur 12,12 mois, objectif +200 €, prix de vente 426 €", () => {
    const brut = brutAnnuelDepuisMensuel(371_500, 1_212);
    expect(brut).toBe(4_502_580);
    const cout = centimes(coutSalarie(brut, EXCEL));
    expect(cout).toBe(38_746);
    expect(tarifDeReference(cout, { mode: "EUROS", centimes: 20_000 })).toBe(58_746);
    expect(margeBrute(42_600, cout)).toEqual({ centimes: 3_854, pourcentCentiemes: 905 });
  });

  it("cas 3 — freelance TJM 550 €, objectif 25 % (ou +200 €), prix de vente 700 €", () => {
    const cout = centimes(coutFreelance(55_000));
    expect(tarifDeReference(cout, { mode: "POURCENT", centiemes: 2_500 })).toBe(73_333);
    expect(tarifDeReference(cout, { mode: "EUROS", centimes: 20_000 })).toBe(75_000);
    expect(margeBrute(70_000, cout)).toEqual({ centimes: 15_000, pourcentCentiemes: 2_143 });
  });

  it("cas 4 — augmentation : 515 € + 10 % ; de 446 à 426 €", () => {
    expect(augmenter(51_500, 1_000)).toEqual({ nouveauCentimes: 56_650, ecartCentimes: 5_150 });
    expect(variation(44_600, 42_600)).toBe(-448);
  });

  it("cas 5 — un CJM de 412,84 € revient à 48 071,47 € brut par an", () => {
    expect(salaireDepuisCoutJournalier(41_284, EXCEL)).toBe(4_807_147);
  });
});

describe("ce que la moulinette ajoute à l'Excel", () => {
  it("formation, prime d'expérience et frais de mission entrent dans le coût, sans coefficient", () => {
    const sans = centimes(coutSalarie(5_000_000, EXCEL));
    const avec = centimes(
      coutSalarie(5_000_000, EXCEL, {
        formation: { centimes: 216_000, periodicite: "AN" },
        primeExperience: { centimes: 0, periodicite: "AN" },
        fraisMission: { centimes: 1_500, periodicite: "JOUR" },
      }),
    );
    // 2 160 € de formation sur 216 jours = 10 € par jour, plus 15 € de frais.
    expect(avec - sans).toBe(2_500);
  });

  it("l'inverse est l'exact contraire du coût : l'aller-retour retombe sur le salaire", () => {
    const frais = {
      formation: { centimes: 150_000, periodicite: "AN" },
      primeExperience: { centimes: 10_000, periodicite: "MOIS" },
      fraisMission: { centimes: 800, periodicite: "JOUR" },
    } as const;
    for (const brut of [3_000_000, 4_807_147, 5_000_000, 7_250_000]) {
      const cout = centimes(coutSalarie(brut, EXCEL, frais));
      const retour = salaireDepuisCoutJournalier(cout, EXCEL, frais);
      // Un centime de coût par jour vaut 216 ÷ 1,8 = 120 centimes de brut : c'est la précision possible.
      expect(Math.abs((retour ?? 0) - brut)).toBeLessThanOrEqual(60);
    }
  });

  it("lot F : chaque frais de la moulinette a sa périodicité, ramenée au jour", () => {
    const parAn = centimes(coutSalarie(5_000_000, EXCEL, { formation: { centimes: 216_000, periodicite: "AN" } }));
    const parMois = centimes(coutSalarie(5_000_000, EXCEL, { formation: { centimes: 18_000, periodicite: "MOIS" } }));
    const parJour = centimes(coutSalarie(5_000_000, EXCEL, { formation: { centimes: 1_000, periodicite: "JOUR" } }));
    // 2 160 € par an = 180 € par mois = 10 € par jour sur 216 jours.
    expect(parMois).toBe(parAn);
    expect(parJour).toBe(parAn);
    // Un freelance n'a pas d'année à diviser : le frais se ramène au jour à part.
    expect(montantParJour({ centimes: 18_000, periodicite: "MOIS" }, 216)).toBe(1_000);
    expect(montantParJour({ centimes: 18_000, periodicite: "MOIS" }, null)).toBeNull();
    expect(montantParJour({ centimes: 1_500, periodicite: "JOUR" }, null)).toBe(1_500);
  });

  it("lot F : les frais ajoutés aux paramètres entrent dans le coût ET dans l'inverse", () => {
    const avecFrais: ParametresCout = { ...EXCEL, fraisAjoutes: [{ libelle: "Logiciel", centimes: 2_700, periodicite: "MOIS" }] };
    const cout = centimes(coutSalarie(5_000_000, avecFrais));
    expect(cout - centimes(coutSalarie(5_000_000, EXCEL))).toBe(150);
    expect(Math.abs((salaireDepuisCoutJournalier(cout, avecFrais) ?? 0) - 5_000_000)).toBeLessThanOrEqual(60);
  });

  it("sans transport mensuel ni frais, le coût de la règle 44 est inchangé", () => {
    const ancien = { ...EXCEL, transportCentimesParMois: 0 };
    expect(coutSalarie(4_500_000, ancien)).toEqual(coutJournalierSalarie(4_500_000, ancien));
  });

  it("un prix nul, un objectif de 100 % et des frais qui dépassent le coût ne fabriquent pas de chiffre", () => {
    expect(margeBrute(0, 40_000).pourcentCentiemes).toBeNull();
    expect(tarifDeReference(40_000, { mode: "POURCENT", centiemes: 10_000 })).toBeNull();
    expect(salaireDepuisCoutJournalier(500, EXCEL)).toBeNull();
    expect(variation(0, 50_000)).toBeNull();
  });

  it("une vente à perte donne une marge négative, arrondie comme une positive", () => {
    expect(margeBrute(40_000, 42_891)).toEqual({ centimes: -2_891, pourcentCentiemes: -723 });
  });
});
