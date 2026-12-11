/**
 * Correctif du 26/11/2026 : un panel importé dans la mauvaise liste se
 * répare en déplaçant les contacts CRÉÉS par cet import, et seulement eux.
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { deplacerContactsDeLImport } from "@/lib/services/listes";
import { attendreEchec, attendreReussite, contexteDe } from "../outils";

async function preparer() {
  const lot = await db.importBatch.create({ data: { nomFichier: "consulting.xlsx", tailleOctets: 1, statut: "TERMINE" } });
  const autreLot = await db.importBatch.create({ data: { nomFichier: "mistral.xlsx", tailleOctets: 1, statut: "TERMINE" } });
  const mistral = await db.liste.create({ data: { nom: "Panel MISTRAL" } });
  const consulting = await db.liste.create({ data: { nom: "Panel CONSULTING" } });
  const esn = await db.compte.create({ data: { nom: "Capgemini", typeCompte: "ESN_CONCURRENT" } });
  const contact = (email: string, donnees: Record<string, unknown>) =>
    db.contact.create({
      data: { prenom: "Léa", nom: email, email, listes: { create: { listeId: mistral.id } }, ...donnees, societes: { create: [{ societeCode: "mistral" }] } },
    });
  const crees = await Promise.all([
    contact("a@x.test", { importBatchId: lot.id }),
    contact("b@x.test", { importBatchId: lot.id }),
    contact("c@x.test", { importBatchId: lot.id, optOut: true }),
    contact("d@x.test", { importBatchId: lot.id, compteId: esn.id }),
  ]);
  // Déjà là avant : complété par l'import CONSULTING, ou créé par MISTRAL.
  const complete = await contact("e@x.test", {});
  const deMistral = await contact("f@x.test", { importBatchId: autreLot.id });
  return { lot, mistral, consulting, crees, complete, deMistral };
}

const membres = async (listeId: string) =>
  (await db.contactDansListe.findMany({ where: { listeId }, include: { contact: true } }))
    .map((m) => m.contact.email)
    .sort();

describe("déplacer les contacts créés par un import vers une autre liste", () => {
  it("ne bouge que les contacts CRÉÉS par l'import, et respecte opposition et ESN", async () => {
    const { lot, mistral, consulting } = await preparer();
    const bilan = attendreReussite(
      await deplacerContactsDeLImport(
        { batchId: lot.id, depuisListeId: mistral.id, versListeId: consulting.id },
        contexteDe(null),
      ),
    );
    expect(bilan).toEqual({ retires: 4, ajoutes: 2, nonAjoutes: 2 });
    expect(await membres(mistral.id)).toEqual(["e@x.test", "f@x.test"]);
    expect(await membres(consulting.id)).toEqual(["a@x.test", "b@x.test"]);

    // Journalisé contact par contact : « Listes : Panel MISTRAL → Panel CONSULTING ».
    const traces = await db.journalModification.findMany({ where: { champ: "listes" } });
    expect(traces).toHaveLength(4);
    const deA = traces.find((t) => t.nouvelleValeur === "Panel CONSULTING");
    expect(deA?.ancienneValeur).toBe("Panel MISTRAL");

    // Idempotent : relancé, il ne trouve plus personne.
    const relance = attendreReussite(
      await deplacerContactsDeLImport(
        { batchId: lot.id, depuisListeId: mistral.id, versListeId: consulting.id },
        contexteDe(null),
      ),
    );
    expect(relance).toEqual({ retires: 0, ajoutes: 0, nonAjoutes: 0 });
  });

  it("exige le droit d'importer, et deux listes différentes", async () => {
    const { lot, mistral, consulting } = await preparer();
    const sansDroit = contexteDe(null, {
      habilitation: { id: "hab", nom: "Sans import", permissions: new Set(), portee: "GROUPE" },
    });
    attendreEchec(
      await deplacerContactsDeLImport({ batchId: lot.id, depuisListeId: mistral.id, versListeId: consulting.id }, sansDroit),
    );
    expect(
      attendreEchec(
        await deplacerContactsDeLImport({ batchId: lot.id, depuisListeId: mistral.id, versListeId: mistral.id }, contexteDe(null)),
      ).message,
    ).toMatch(/invalides|différentes/);
    expect(await membres(mistral.id)).toHaveLength(6);
  });
});
