/**
 * La bulle d'actions déplaçable (14/12/2026) : clic ou glissé, toujours dans
 * l'écran, une mémoire illisible ignorée.
 */

import { describe, expect, it } from "vitest";
import { estUnGlisse, lirePositionMemorisee, MARGE_BULLE, ramenerDansLEcran, SEUIL_GLISSE } from "@/lib/position-bulle";

const bulle = { largeur: 160, hauteur: 52 };
const ecran = { largeur: 1280, hauteur: 800 };

describe("clic ou glissé", () => {
  it("un petit tremblement reste un clic ; au-delà du seuil, c'est un glissé", () => {
    expect(estUnGlisse(0, 0)).toBe(false);
    expect(estUnGlisse(3, 4)).toBe(false);
    expect(estUnGlisse(SEUIL_GLISSE, 0)).toBe(false);
    expect(estUnGlisse(SEUIL_GLISSE + 1, 0)).toBe(true);
    expect(estUnGlisse(-5, -5)).toBe(true);
  });
});

describe("la bulle reste dans l'écran", () => {
  it("une position dedans ne bouge pas", () => {
    expect(ramenerDansLEcran({ x: 400, y: 300 }, bulle, ecran)).toEqual({ x: 400, y: 300 });
  });

  it("hors de l'écran, d'un côté ou de l'autre, elle revient au bord", () => {
    expect(ramenerDansLEcran({ x: -50, y: -10 }, bulle, ecran)).toEqual({ x: MARGE_BULLE, y: MARGE_BULLE });
    expect(ramenerDansLEcran({ x: 5000, y: 5000 }, bulle, ecran)).toEqual({
      x: ecran.largeur - bulle.largeur - MARGE_BULLE,
      y: ecran.hauteur - bulle.hauteur - MARGE_BULLE,
    });
  });

  it("la fenêtre rétrécit : la bulle placée à droite y revient", () => {
    const aDroite = ramenerDansLEcran({ x: 1100, y: 700 }, bulle, ecran);
    const petit = { largeur: 375, hauteur: 600 };
    const ramenee = ramenerDansLEcran(aDroite, bulle, petit);
    expect(ramenee.x + bulle.largeur).toBeLessThanOrEqual(petit.largeur - MARGE_BULLE);
    expect(ramenee.y + bulle.hauteur).toBeLessThanOrEqual(petit.hauteur - MARGE_BULLE);
  });

  it("un écran plus étroit que la bulle : collée à la marge, jamais négative", () => {
    expect(ramenerDansLEcran({ x: 50, y: 50 }, bulle, { largeur: 100, hauteur: 40 })).toEqual({ x: MARGE_BULLE, y: MARGE_BULLE });
  });
});

describe("la mémoire", () => {
  it("relit une position, ignore tout le reste", () => {
    expect(lirePositionMemorisee('{"x":12,"y":34}')).toEqual({ x: 12, y: 34 });
    for (const illisible of [null, "", "nimporte", "[]", '{"x":"1","y":2}', '{"x":1}', "null", '{"x":null,"y":1}']) {
      expect(lirePositionMemorisee(illisible)).toBeNull();
    }
  });
});
