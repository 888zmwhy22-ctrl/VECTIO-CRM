/**
 * Les jauges du Cockpit et le taux réel des Objectifs (23/12/2026) : deux
 * lectures pures, sans rien recompter.
 */
import { describe, expect, it } from "vitest";
import { MINIMUM_POUR_UN_TAUX_REEL, retenirTaux } from "@/lib/objectifs-cascade";
import { tonDeLaConversion } from "@/lib/taux-transformation";

describe("le badge de conversion d'une jauge", () => {
  it("la première étape est l'entrée, sans jugement", () => {
    expect(tonDeLaConversion({ premiere: true, taux: 40, cible: 10, ciblePrecedente: null }).ton).toBe("ENTREE");
  });

  it("bon quand le taux tient celui que supposent les deux cibles, faible sinon", () => {
    // 10 RDV visés pour 40 P+ : 25 % attendus.
    expect(tonDeLaConversion({ premiere: false, taux: 25, cible: 10, ciblePrecedente: 40 })).toEqual({ ton: "BON", tauxCible: 25 });
    expect(tonDeLaConversion({ premiere: false, taux: 24, cible: 10, ciblePrecedente: 40 })).toEqual({ ton: "FAIBLE", tauxCible: 25 });
  });

  it("sans les deux cibles, ou sans taux, il reste neutre : on ne juge pas sans référence", () => {
    expect(tonDeLaConversion({ premiere: false, taux: 50, cible: null, ciblePrecedente: 40 }).ton).toBe("NEUTRE");
    expect(tonDeLaConversion({ premiere: false, taux: 50, cible: 10, ciblePrecedente: 0 }).ton).toBe("NEUTRE");
    expect(tonDeLaConversion({ premiere: false, taux: null, cible: 10, ciblePrecedente: 40 }).ton).toBe("NEUTRE");
  });
});

describe("le taux réel sous le taux cible", () => {
  const assez = MINIMUM_POUR_UN_TAUX_REEL;

  it("se mesure dès qu'il y a assez de faits à l'entrée, même quand le taux retenu est saisi", () => {
    const taux = retenirTaux({ RT_R_PLUS: 500 }, { RT: assez * 2, R_PLUS: assez });
    expect(taux.RT_R_PLUS).toMatchObject({ pourMille: 500, source: "SAISI", reelPourMille: 500 });
  });

  it("vaut « — » (null) sans assez de faits : jamais un zéro trompeur", () => {
    const taux = retenirTaux({}, { RT: assez - 1, R_PLUS: 0 });
    expect(taux.RT_R_PLUS.reelPourMille).toBeNull();
    expect(retenirTaux({}, null).RT_R_PLUS.reelPourMille).toBeNull();
  });

  it("vaut 0 quand il y a assez d'entrées et aucune sortie : c'est un vrai résultat", () => {
    const taux = retenirTaux({}, { RT: assez, R_PLUS: 0 });
    expect(taux.RT_R_PLUS.reelPourMille).toBe(0);
    // Le taux RETENU, lui, ne change pas : la valeur par défaut.
    expect(taux.RT_R_PLUS.source).toBe("DEFAUT");
  });
});
