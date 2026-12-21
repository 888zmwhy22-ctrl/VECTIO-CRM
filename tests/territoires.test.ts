/**
 * Les zones d'un territoire et le jugement « réservé à un autre » (21/12/2026,
 * lot « Territoires », partie B) — fonctions pures, sans base.
 */

import { describe, expect, it } from "vitest";
import { libelleTerritoire, nomDeLaZone, territoireReserveAUnAutre, zonesDe } from "@/lib/territoires";

describe("les zones d'un BM", () => {
  it("une région entière se nomme par la région", () => {
    const occitanie = ["09", "11", "12", "30", "31", "32", "34", "46", "48", "65", "66", "81", "82"];
    expect(zonesDe(occitanie)).toEqual([{ nom: "Occitanie", departements: occitanie }]);
  });

  it("une ancienne région entière se nomme par elle, le reste un par un", () => {
    const zones = zonesDe(["25", "39", "70", "90", "21"]);
    expect(zones.map((z) => z.nom)).toEqual(["Franche-Comté", "21 — Côte-d'Or"]);
    expect(nomDeLaZone(["25", "39", "70", "90", "21"], "39")).toBe("Franche-Comté");
    expect(nomDeLaZone(["31"], "31")).toBe("31 — Haute-Garonne");
  });

  it("le motif est le même partout", () => {
    expect(libelleTerritoire("Alexis Martin", "Occitanie")).toBe("Réservé à Alexis Martin — Occitanie");
  });
});

describe("territoireReserveAUnAutre", () => {
  const alexis = { id: "alexis", nom: "Alexis", zone: "Occitanie" };
  const faits = (surcharge: Partial<Parameters<typeof territoireReserveAUnAutre>[0] & object> = {}) => ({
    reservataires: [alexis],
    porteurContactId: null,
    porteurCompteId: null,
    ...surcharge,
  });

  it("écarte pour un autre BM, jamais pour le réservataire", () => {
    expect(territoireReserveAUnAutre(faits(), "mathys")).toEqual(alexis);
    expect(territoireReserveAUnAutre(faits(), "alexis")).toBeNull();
  });

  it("l'attribution l'emporte sur la zone (règle 29)", () => {
    expect(territoireReserveAUnAutre(faits({ porteurCompteId: "mathys" }), "mathys")).toBeNull();
    expect(territoireReserveAUnAutre(faits({ porteurContactId: "mathys" }), "mathys")).toBeNull();
  });

  it("libre ou inconnu : jamais écarté", () => {
    expect(territoireReserveAUnAutre(faits({ reservataires: [] }), "mathys")).toBeNull();
    expect(territoireReserveAUnAutre(undefined, "mathys")).toBeNull();
    expect(territoireReserveAUnAutre(faits(), null)).toBeNull();
  });
});
