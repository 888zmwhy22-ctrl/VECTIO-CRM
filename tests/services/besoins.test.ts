import { describe, expect, it } from "vitest";
import * as besoins from "@/lib/services/besoins";
import { attendreEchec, attendreReussite, contexteDe, creerCompte } from "../outils";

const contexte = contexteDe(null);

async function besoinMinimal() {
  const compte = await creerCompte();
  return {
    titre: "2 Data Engineers senior",
    compteId: compte.id,
    statut: "OUVERT",
    priorite: "NORMALE",
  };
}

describe("service des besoins", () => {
  it("crée un besoin à partir des seuls champs obligatoires", async () => {
    const besoin = attendreReussite(await besoins.creerBesoin(await besoinMinimal(), contexte));

    expect(besoin.tjmMin).toBeNull();
    // Plus de « nombre de postes » : un besoin est unique (28/10/2026).
    expect(besoin).not.toHaveProperty("nbPostes");
  });

  it("refuse une fourchette de TJM inversée", async () => {
    const echec = attendreEchec(
      await besoins.creerBesoin(
        { ...(await besoinMinimal()), tjmMin: "900", tjmMax: "600" },
        contexte,
      ),
    );

    expect(echec.erreurs?.tjmMin).toBeDefined();
  });

  it("refuse un statut qui n'existe pas dans le référentiel", async () => {
    const besoin = attendreReussite(await besoins.creerBesoin(await besoinMinimal(), contexte));

    attendreEchec(await besoins.changerStatutBesoin(besoin.id, { statut: "SIGNE" }, contexte));
  });
});
