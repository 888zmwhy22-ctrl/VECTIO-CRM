/**
 * =============================================================================
 *  Les formats de date affichés
 * =============================================================================
 *  Un format qui dépend des données de langue du moteur s'écrit autrement sur
 *  le serveur et dans le navigateur, et React refuse alors l'écran (« Hydration
 *  failed », vu le 13/11/2026 sur la relance du lendemain de « Ma journée »).
 *  Le texte exact est donc figé ici.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { formaterDate, formaterDateHeure } from "@/lib/utils";

describe("formaterDateHeure", () => {
  it("écrit lui-même la liaison « à », et l'heure sur deux chiffres", () => {
    expect(formaterDateHeure(new Date(2026, 10, 11, 14, 0))).toBe("11 nov. 2026 à 14:00");
    expect(formaterDateHeure(new Date(2026, 8, 3, 9, 5))).toBe("3 sept. 2026 à 09:05");
  });

  it("commence exactement comme la date seule", () => {
    const d = new Date(2026, 0, 31, 23, 59);
    expect(formaterDateHeure(d).startsWith(formaterDate(d))).toBe(true);
  });

  it("dit « — » quand il n'y a rien à dire", () => {
    expect(formaterDateHeure(null)).toBe("—");
    expect(formaterDateHeure("pas une date")).toBe("—");
  });
});
