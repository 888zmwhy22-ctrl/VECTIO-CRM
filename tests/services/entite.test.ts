import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  filtreBesoinsParPortee,
  filtreTachesParPortee,
  lirePortee,
  type Portee,
} from "@/lib/entite";
import * as besoins from "@/lib/services/besoins";
import { attendreEchec, attendreReussite, contexteDe, creerCompte } from "../outils";

async function besoinMinimal() {
  const compte = await creerCompte();
  return { titre: "Data Engineer", compteId: compte.id, statut: "OUVERT", priorite: "NORMALE" };
}

describe("entité porteuse d'un besoin", () => {
  it("prend l'entité active quand la saisie ne la précise pas", async () => {
    const besoin = attendreReussite(
      await besoins.creerBesoin(await besoinMinimal(), contexteDe(null, { entite: "consulting" })),
    );

    expect(besoin.entite).toBe("consulting");
  });

  it("respecte une entité choisie explicitement", async () => {
    const besoin = attendreReussite(
      await besoins.creerBesoin(
        { ...(await besoinMinimal()), entite: "mistral" },
        contexteDe(null, { entite: "consulting" }),
      ),
    );

    expect(besoin.entite).toBe("mistral");
  });

  it("refuse une entité qui n'existe pas", async () => {
    const echec = attendreEchec(
      await besoins.creerBesoin({ ...(await besoinMinimal()), entite: "vectio-londres" }, contexteDe(null)),
    );

    expect(echec.erreurs?.entite).toBeDefined();
  });

  it("garde son entité quand une modification ne la précise pas, même depuis l'autre marque", async () => {
    const entree = await besoinMinimal();
    const besoin = attendreReussite(
      await besoins.creerBesoin({ ...entree, entite: "consulting" }, contexteDe(null)),
    );

    const modifie = attendreReussite(
      await besoins.modifierBesoin(
        besoin.id,
        { ...entree, titre: "Data Engineer senior" },
        contexteDe(null, { entite: "mistral" }),
      ),
    );

    expect(modifie.entite).toBe("consulting");
  });

  it("consigne au journal un changement d'entité porteuse", async () => {
    const entree = await besoinMinimal();
    const besoin = attendreReussite(
      await besoins.creerBesoin({ ...entree, entite: "mistral" }, contexteDe(null)),
    );

    attendreReussite(
      await besoins.modifierBesoin(besoin.id, { ...entree, entite: "consulting" }, contexteDe(null)),
    );

    const ligne = await db.journalModification.findFirstOrThrow({
      where: { objetId: besoin.id, champ: "entite" },
    });
    expect([ligne.ancienneValeur, ligne.nouvelleValeur]).toEqual(["mistral", "consulting"]);
  });
});

describe("portée d'affichage", () => {
  it("vaut l'entité active sans paramètre, ou face à une valeur inconnue", () => {
    expect(lirePortee(undefined, "consulting")).toBe("consulting");
    expect(lirePortee("n'importe quoi", "consulting")).toBe("consulting");
  });

  it("peut viser l'autre entité ou le groupe entier", () => {
    expect(lirePortee("mistral", "consulting")).toBe("mistral");
    expect(lirePortee("groupe", "consulting")).toBe("groupe");
  });
});

describe("filtrage par portée, sur la base", () => {
  /**
   * Une entreprise, un besoin par entité, et trois tâches : une sur chaque
   * besoin, et une sur l'entreprise seule (niveau groupe).
   */
  async function preparerJeu() {
    const compte = await creerCompte();
    const [besoinMistral, besoinConsulting] = await Promise.all([
      db.besoin.create({ data: { titre: "Data Engineer", compteId: compte.id, entite: "mistral" } }),
      db.besoin.create({ data: { titre: "Architecte", compteId: compte.id, entite: "consulting" } }),
    ]);
    const echeanceLe = new Date();
    await db.tache.createMany({
      data: [
        { titre: "Relance Mistral", echeanceLe, besoinId: besoinMistral.id, compteId: compte.id },
        { titre: "Relance Consulting", echeanceLe, besoinId: besoinConsulting.id, compteId: compte.id },
        { titre: "Rappeler le DSI", echeanceLe, compteId: compte.id },
      ],
    });
  }

  async function titresDesTaches(portee: Portee) {
    const taches = await db.tache.findMany({
      where: filtreTachesParPortee(portee),
      orderBy: { titre: "asc" },
    });
    return taches.map((tache) => tache.titre);
  }

  it("ne montre que les besoins de l'entité, ou tous en vue groupe", async () => {
    await preparerJeu();

    expect(await db.besoin.count({ where: filtreBesoinsParPortee("mistral") })).toBe(1);
    expect(await db.besoin.count({ where: filtreBesoinsParPortee("consulting") })).toBe(1);
    expect(await db.besoin.count({ where: filtreBesoinsParPortee("groupe") })).toBe(2);
  });

  it("montre les tâches des besoins de l'entité, et toujours celles de niveau groupe", async () => {
    await preparerJeu();

    expect(await titresDesTaches("mistral")).toEqual(["Rappeler le DSI", "Relance Mistral"]);
    expect(await titresDesTaches("consulting")).toEqual(["Rappeler le DSI", "Relance Consulting"]);
    expect(await titresDesTaches("groupe")).toHaveLength(3);
  });
});
