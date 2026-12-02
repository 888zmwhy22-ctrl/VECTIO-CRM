/**
 * Corrections terrain V1, point 3 : un salaire se saisit en euros, annuel ou
 * mensuel, et se stocke en centimes bruts annuels (règle 27).
 */

import { describe, expect, it } from "vitest";
import { equivalentSalaire, salaireAnnuelEnCentimes } from "@/lib/salaires";
import { lireSalaireAnnuelCentimes } from "@/lib/import/noyau-import";

describe("la saisie d'un salaire", () => {
  it("lit n'importe quel montant en euros, sans minimum", () => {
    expect(salaireAnnuelEnCentimes("25 380", "ANNUEL")).toBe(2_538_000);
    expect(salaireAnnuelEnCentimes("25 380,50", "ANNUEL")).toBe(2_538_050);
    expect(salaireAnnuelEnCentimes("55", "ANNUEL")).toBe(5_500);
  });

  it("convertit un brut mensuel ×12", () => {
    expect(salaireAnnuelEnCentimes("3 500", "MENSUEL")).toBe(4_200_000);
  });

  it("refuse ce qu'il ne sait pas lire, plutôt que de deviner", () => {
    expect(salaireAnnuelEnCentimes("trois mille", "ANNUEL")).toBeNull();
  });

  it("donne l'équivalent dans l'autre période", () => {
    expect(equivalentSalaire(4_200_000, "MENSUEL")).toEqual({ periode: "ANNUEL", centimes: 4_200_000 });
    expect(equivalentSalaire(4_200_000, "ANNUEL")).toEqual({ periode: "MENSUEL", centimes: 350_000 });
  });
});

describe("une prétention lue dans un fichier d'import", () => {
  it("garde la convention documentée : « 55 » et « 55k » valent 55 000 €", () => {
    expect(lireSalaireAnnuelCentimes("55")).toBe(5_500_000);
    expect(lireSalaireAnnuelCentimes("55k")).toBe(5_500_000);
    expect(lireSalaireAnnuelCentimes("55 K€")).toBe(5_500_000);
  });

  it("lit un montant en euros, centimes compris", () => {
    expect(lireSalaireAnnuelCentimes("55 000")).toBe(5_500_000);
    expect(lireSalaireAnnuelCentimes("54 500,50 €")).toBe(5_450_050);
  });
});
