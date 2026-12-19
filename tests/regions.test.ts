/**
 * Les régions (19/12/2026, retours de Sophie) : déduites du code postal, la
 * ville seulement quand elle ne laisse aucun doute.
 */

import { describe, expect, it } from "vitest";
import { DEPARTEMENTS_PAR_REGION, REGIONS, regionDeLaVille, regionDuCodePostal, regionDuCompte } from "@/lib/regions";

describe("la région d'un code postal", () => {
  it("le Doubs est en Bourgogne-Franche-Comté", () => {
    expect(regionDuCodePostal("25000")).toBe("BFC");
    expect(regionDuCodePostal("25 200")).toBe("BFC");
  });

  it("couvre les 96 départements de métropole, chacun dans une seule région", () => {
    const departements = Object.values(DEPARTEMENTS_PAR_REGION).flat();
    // 95 numéros : la Corse (2A, 2B) partage « 20 ».
    expect(departements).toHaveLength(95);
    expect(new Set(departements).size).toBe(95);
    expect(REGIONS).toHaveLength(13);
    expect(regionDuCodePostal("20000")).toBe("COR");
    expect(regionDuCodePostal("75008")).toBe("IDF");
    expect(regionDuCodePostal("31000")).toBe("OCC");
    expect(regionDuCodePostal("14000")).toBe("NOR");
  });

  it("rien pour un code illisible ou hors métropole", () => {
    expect(regionDuCodePostal("97400")).toBeNull();
    expect(regionDuCodePostal("98000")).toBeNull();
    expect(regionDuCodePostal("250")).toBeNull();
    expect(regionDuCodePostal(null)).toBeNull();
  });
});

describe("la ville en secours", () => {
  it("seulement quand elle ne laisse aucun doute", () => {
    expect(regionDeLaVille("Besançon")).toBe("BFC");
    expect(regionDeLaVille("BESANCON")).toBe("BFC");
    expect(regionDeLaVille("Saint-Denis")).toBeNull();
    expect(regionDeLaVille("Valence")).toBeNull();
  });

  it("le code postal prime sur la ville", () => {
    expect(regionDuCompte({ codePostal: "31000", ville: "Besançon" })).toBe("OCC");
    expect(regionDuCompte({ codePostal: null, ville: "Toulouse" })).toBe("OCC");
    expect(regionDuCompte({ codePostal: null, ville: null })).toBeNull();
    expect(regionDuCompte(null)).toBeNull();
  });
});
