import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as listes from "@/lib/services/listes";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  contexteDUn,
  creerCompte,
  creerContact,
  creerUtilisateur,
} from "../outils";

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

    expect(echec.message).toMatch(/opposé\(e\) au démarchage/i);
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

/**
 * =============================================================================
 *  La vue de prospection (lot 9b)
 * =============================================================================
 *  LE DÉFAUT QUE CES TESTS GARDENT FERMÉ : jusqu'au lot 9b, l'écran lisait
 *  `db.liste` en direct et remontait TOUS les membres d'une liste. Les contacts
 *  suivent le périmètre depuis le lot 8 (règle 17) — on voyait donc le nom, le
 *  poste, le téléphone et le commentaire des interlocuteurs d'une autre équipe.
 * =============================================================================
 */

describe("vue de prospection — le périmètre et l'opposition RGPD", () => {
  it("ne montre que les contacts du périmètre, et annonce les autres", async () => {
    const [moi, ailleurs, compte, liste] = await Promise.all([
      creerUtilisateur("MANAGER"),
      creerUtilisateur("MANAGER"),
      creerCompte(`Méridien-${Date.now()}`),
      creerListe(),
    ]);

    const [aMoi, aLautre] = await Promise.all([
      creerContact({ nom: "Amoi", proprietaireId: moi.id, compteId: compte.id }),
      creerContact({ nom: "Ailleurs", proprietaireId: ailleurs.id, compteId: compte.id }),
    ]);
    await db.contactDansListe.createMany({
      data: [
        { contactId: aMoi.id, listeId: liste.id },
        { contactId: aLautre.id, listeId: liste.id },
      ],
    });

    const fiche = attendreReussite(await listes.lireFicheListe(liste.id, {}, contexteDUn(moi)));

    expect(fiche.lignes.map((ligne) => ligne.contact.id)).toEqual([aMoi.id]);
    expect(fiche.demarchables).toBe(1);
    // Annoncé, jamais passé sous silence : un effectif plus petit que prévu
    // s'explique, sinon on recrée la fiche qu'on ne voit pas.
    expect(fiche.horsPerimetre).toBe(1);
  });

  it("sort du tableau un contact opposé au démarchage, mais le compte", async () => {
    const [moi, liste] = await Promise.all([creerUtilisateur("MANAGER"), creerListe()]);
    const [ok, oppose] = await Promise.all([
      creerContact({ nom: "Joignable", proprietaireId: moi.id }),
      creerContact({ nom: "Oppose", proprietaireId: moi.id, optOut: true }),
    ]);
    await db.contactDansListe.createMany({
      data: [
        { contactId: ok.id, listeId: liste.id },
        { contactId: oppose.id, listeId: liste.id },
      ],
    });

    const fiche = attendreReussite(await listes.lireFicheListe(liste.id, {}, contexteDUn(moi)));

    expect(fiche.lignes.map((ligne) => ligne.contact.id)).toEqual([ok.id]);
    expect(fiche.opposes).toBe(1);
  });

  it("place en tête ce qui n'a jamais été appelé, puis le plus ancien", async () => {
    const [moi, liste] = await Promise.all([creerUtilisateur("MANAGER"), creerListe()]);
    const [jamais, vieux, recent] = await Promise.all([
      creerContact({ nom: "Jamais", proprietaireId: moi.id, dernierContactLe: null }),
      creerContact({
        nom: "Vieux",
        proprietaireId: moi.id,
        dernierContactLe: new Date("2026-01-15T10:00:00Z"),
      }),
      creerContact({
        nom: "Recent",
        proprietaireId: moi.id,
        dernierContactLe: new Date("2026-10-15T10:00:00Z"),
      }),
    ]);
    await db.contactDansListe.createMany({
      data: [
        { contactId: recent.id, listeId: liste.id },
        { contactId: jamais.id, listeId: liste.id },
        { contactId: vieux.id, listeId: liste.id },
      ],
    });

    const fiche = attendreReussite(await listes.lireFicheListe(liste.id, {}, contexteDUn(moi)));

    // PostgreSQL met les NULL en dernier sur un tri croissant : sans
    // `nulls: "first"`, les personnes jamais appelées — celles qu'on cherche —
    // finiraient en bas de la liste.
    expect(fiche.lignes.map((ligne) => ligne.contact.nom)).toEqual([
      "Jamais",
      "Vieux",
      "Recent",
    ]);
  });

  it("compte la liste, et non la recherche en cours", async () => {
    const [moi, liste] = await Promise.all([creerUtilisateur("MANAGER"), creerListe()]);
    const [cible, autre] = await Promise.all([
      creerContact({ nom: "Dupont", proprietaireId: moi.id }),
      creerContact({ nom: "Martinez", proprietaireId: moi.id }),
    ]);
    await db.contactDansListe.createMany({
      data: [
        { contactId: cible.id, listeId: liste.id },
        { contactId: autre.id, listeId: liste.id },
      ],
    });

    const fiche = attendreReussite(
      await listes.lireFicheListe(liste.id, { recherche: "dupont" }, contexteDUn(moi)),
    );

    expect(fiche.total).toBe(1);
    // Les trois nombres du sous-titre décrivent la LISTE : les mélanger avec
    // la recherche ferait annoncer « 1 hors de votre périmètre » à qui vient
    // de taper trois lettres.
    expect(fiche.demarchables).toBe(2);
    expect(fiche.horsPerimetre).toBe(0);
  });

  it("la recherche ignore la casse, que PostgreSQL respecte", async () => {
    const [moi, liste] = await Promise.all([creerUtilisateur("MANAGER"), creerListe()]);
    const contact = await creerContact({ nom: "SOCIETE", proprietaireId: moi.id });
    await db.contactDansListe.create({ data: { contactId: contact.id, listeId: liste.id } });

    const fiche = attendreReussite(
      await listes.lireFicheListe(liste.id, { recherche: "societe" }, contexteDUn(moi)),
    );

    expect(fiche.total).toBe(1);
  });

  it("l'effectif de la liste des listes suit le périmètre lui aussi", async () => {
    const [moi, ailleurs, liste] = await Promise.all([
      creerUtilisateur("MANAGER"),
      creerUtilisateur("MANAGER"),
      creerListe(),
    ]);
    const [aMoi, aLautre, oppose] = await Promise.all([
      creerContact({ nom: "Amoi", proprietaireId: moi.id }),
      creerContact({ nom: "Ailleurs", proprietaireId: ailleurs.id }),
      creerContact({ nom: "Oppose", proprietaireId: moi.id, optOut: true }),
    ]);
    await db.contactDansListe.createMany({
      data: [
        { contactId: aMoi.id, listeId: liste.id },
        { contactId: aLautre.id, listeId: liste.id },
        { contactId: oppose.id, listeId: liste.id },
      ],
    });

    const toutes = await listes.listerListes(contexteDUn(moi));
    const ligne = toutes.find((candidate) => candidate.id === liste.id);

    expect(ligne?.demarchables).toBe(1);
    expect(ligne?.opposes).toBe(1);
    expect(ligne?.horsPerimetre).toBe(1);
  });
});
