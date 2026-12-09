/**
 * L'arborescence de « Mon équipe » (10/12/2026) : des traits qui ne pendent
 * jamais dans le vide, un guide qui s'arrête au dernier frère, un manager
 * reconnu à son équipe. Éprouvée dans les deux sens.
 */

import { describe, expect, it } from "vitest";
import { arborescence } from "@/lib/arborescence";

describe("l'arborescence d'une équipe", () => {
  //  0 Sofia            (manager)
  //  1 ├ Elsa
  //  1 └ Marc
  //  0 Thomas           (manager)
  //  1 ├ Nour           (manager)
  //  2 │ └ Paul
  //  1 └ Inès
  const noeuds = arborescence([0, 1, 1, 0, 1, 2, 1]);

  it("dit qui est la dernière de sa fratrie", () => {
    expect(noeuds.map((n) => n.derniere)).toEqual([false, false, true, true, false, true, true]);
  });

  it("prolonge le guide d'un niveau tant qu'un frère de l'ancêtre suit, et pas au-delà", () => {
    // Paul (niveau 2) : son ancêtre de niveau 1 est Nour, qu'Inès suit encore.
    expect(noeuds[5]!.guides).toEqual([true]);
    // Sans Inès, Nour est le dernier : plus de guide à côté de Paul.
    expect(arborescence([0, 1, 2])[2]!.guides).toEqual([false]);
  });

  it("met en avant les managers : ceux dont la ligne suivante est plus profonde", () => {
    expect(noeuds.map((n) => n.aUneEquipe)).toEqual([true, false, false, true, true, false, false]);
  });

  it("ramène une profondeur qui saute un niveau, pour qu'aucun trait ne pende", () => {
    expect(arborescence([0, 3, 1]).map((n) => n.profondeur)).toEqual([0, 1, 1]);
    expect(arborescence([2]).map((n) => n.profondeur)).toEqual([0]);
  });
});
