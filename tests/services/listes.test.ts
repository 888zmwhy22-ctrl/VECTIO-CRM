import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as listes from "@/lib/services/listes";
import { attendreEchec, attendreReussite, contexteDe, creerContact } from "../outils";

const contexte = contexteDe(null);

async function creerListe() {
  return db.liste.create({ data: { nom: "Directeurs Data CAC40" } });
}

describe("service des listes", () => {
  it("n'ajoute jamais à une liste un contact opposé au démarchage", async () => {
    const [contact, liste] = await Promise.all([creerContact({ optOut: true }), creerListe()]);

    const echec = attendreEchec(
      await listes.basculerContactDansListe(
        { contactId: contact.id, listeId: liste.id, present: true },
        contexte,
      ),
    );

    expect(echec.message).toMatch(/opposé au démarchage/);
    expect(await db.contactDansListe.count()).toBe(0);
  });

  it("ajoute un contact une seule fois, même en cas de double clic", async () => {
    const [contact, liste] = await Promise.all([creerContact(), creerListe()]);
    const entree = { contactId: contact.id, listeId: liste.id, present: true };

    attendreReussite(await listes.basculerContactDansListe(entree, contexte));
    attendreReussite(await listes.basculerContactDansListe(entree, contexte));

    expect(await db.contactDansListe.count()).toBe(1);
  });

  it("retire sans erreur un contact qui n'était pas dans la liste", async () => {
    const [contact, liste] = await Promise.all([creerContact(), creerListe()]);

    attendreReussite(
      await listes.basculerContactDansListe(
        { contactId: contact.id, listeId: liste.id, present: false },
        contexte,
      ),
    );
  });

  it("refuse une couleur de liste qui n'est pas hexadécimale", async () => {
    const echec = attendreEchec(
      await listes.creerListe({ nom: "Salon Big Data", couleur: "bleu" }, contexte),
    );

    expect(echec.erreurs?.couleur).toBeDefined();
  });
});
