/**
 * Finance lisible (08/12/2026) : le sens d'un écart « à date − prévu », qui
 * colore le tableau court. Dans la démo, en finance indicative, tous les
 * écarts des périodes closes sont nuls : seule une fonction pure peut prouver
 * que la couleur suit le bon sens.
 */
import { describe, expect, it } from "vitest";
import { sensDeLEcart } from "@/lib/periodes-finance";

describe("le sens d'un écart du tableau court", () => {
  it("au-dessus du prévu, c'est positif ; en dessous, négatif", () => {
    expect(sensDeLEcart(250_000, true)).toBe("positif");
    expect(sensDeLEcart(-250_000, true)).toBe("negatif");
    expect(sensDeLEcart(3, false)).toBe("positif");
    expect(sensDeLEcart(-2, false)).toBe("negatif");
  });

  it("un écart sous 50 € est nul : jamais un « -0 k€ » en rouge", () => {
    expect(sensDeLEcart(-4_999, true)).toBe("nul");
    expect(sensDeLEcart(4_999, true)).toBe("nul");
    expect(sensDeLEcart(-5_000, true)).toBe("negatif");
  });

  it("un taux n'a pas de seuil, et sans écart il n'y a rien à lire", () => {
    expect(sensDeLEcart(0, false)).toBe("nul");
    expect(sensDeLEcart(null, true)).toBeNull();
  });
});
