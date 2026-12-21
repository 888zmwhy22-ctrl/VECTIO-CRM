/**
 * « Prénom N. » (21/12/2026) : le libellé compact des lignes de « Mon équipe »,
 * que la marque « moi » ne coupe plus.
 */
import { describe, expect, it } from "vitest";
import { nomCourt } from "@/lib/utils";

describe("nomCourt", () => {
  it("le prénom et l'initiale du nom", () => {
    expect(nomCourt("Louis", "Dubarry")).toBe("Louis D.");
    expect(nomCourt("Guillaume", "lemaire")).toBe("Guillaume L.");
    expect(nomCourt("Mathys", "  Ébrard ")).toBe("Mathys É.");
  });
  it("sans nom, le prénom ; sans prénom, le nom entier", () => {
    expect(nomCourt("Sophie", null)).toBe("Sophie");
    expect(nomCourt(null, "Dubarry")).toBe("Dubarry");
    expect(nomCourt("", "")).toBe("Sans nom");
  });
});
