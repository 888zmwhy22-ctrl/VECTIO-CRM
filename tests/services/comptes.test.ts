import { describe, expect, it } from "vitest";
import * as comptes from "@/lib/services/comptes";
import { attendreEchec, attendreReussite, contexteDe, creerCompte } from "../outils";

const contexte = contexteDe(null);

const compteMinimal = {
  nom: "Société Générale",
  statut: "PROSPECT",
  typeCompte: "CLIENT_FINAL",
};

describe("service des comptes", () => {
  it("crée un compte à partir des seuls champs obligatoires", async () => {
    const compte = attendreReussite(await comptes.creerCompte(compteMinimal, contexte));

    expect(compte.nom).toBe("Société Générale");
    expect(compte.siren).toBeNull();
  });

  it("refuse un compte sans nom, avec un message sur le champ", async () => {
    const echec = attendreEchec(
      await comptes.creerCompte({ ...compteMinimal, nom: "  " }, contexte),
    );

    expect(echec.erreurs?.nom).toBeDefined();
  });

  it("accepte un SIREN saisi avec des espaces et le stocke sans", async () => {
    const compte = attendreReussite(
      await comptes.creerCompte({ ...compteMinimal, siren: "552 120 222" }, contexte),
    );

    expect(compte.siren).toBe("552120222");
  });

  it("refuse qu'un compte soit sa propre maison-mère", async () => {
    const compte = await creerCompte();

    const echec = attendreEchec(
      await comptes.modifierCompte(
        compte.id,
        { ...compteMinimal, compteParentId: compte.id },
        contexte,
      ),
    );

    expect(echec.erreurs?.compteParentId).toBeDefined();
  });

  it("signale clairement un compte qui n'existe plus", async () => {
    const echec = attendreEchec(
      await comptes.modifierCompte("identifiant-inconnu", compteMinimal, contexte),
    );

    expect(echec.message).toMatch(/n'existe plus/);
  });
});
