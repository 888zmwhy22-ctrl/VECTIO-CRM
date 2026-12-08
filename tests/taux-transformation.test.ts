import { describe, expect, it } from "vitest";
import { tauxEntreMarches } from "@/lib/taux-transformation";

describe("taux de transformation (lot E)", () => {
  it("rapporte chaque marche à la précédente, arrondi", () => {
    const resultat = tauxEntreMarches([
      { valeur: "P_PLUS", libelle: "P+", nombre: 10 },
      { valeur: "RDV", libelle: "RDV", nombre: 6 },
      { valeur: "BESOIN", libelle: "Besoins", nombre: 2 },
    ]);
    expect(resultat.map((m) => m.taux)).toEqual([null, 60, 33]);
  });

  it("ne dit rien quand il n'y avait rien à transformer, ni quand un volume manque", () => {
    const resultat = tauxEntreMarches([
      { valeur: "A", libelle: "A", nombre: 0 },
      { valeur: "B", libelle: "B", nombre: 3 },
      { valeur: "C", libelle: "C", nombre: null },
      { valeur: "D", libelle: "D", nombre: 4 },
    ]);
    expect(resultat.map((m) => m.taux)).toEqual([null, null, null, null]);
  });

  it("peut dépasser 100 % : ce ne sont pas des cohortes", () => {
    expect(tauxEntreMarches([
      { valeur: "RT", libelle: "RT", nombre: 2 },
      { valeur: "R_PLUS", libelle: "R+", nombre: 3 },
    ])[1].taux).toBe(150);
  });
});
