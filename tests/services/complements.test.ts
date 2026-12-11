/**
 * Compléments de couverture : les chemins des services que les autres
 * fichiers de test n'empruntent pas, et la règle des menus déroulants face
 * aux fiches archivées.
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { PERIMETRE_TOTAL } from "@/lib/perimetre";
import * as besoins from "@/lib/services/besoins";
import * as activites from "@/lib/services/activites";
import * as taches from "@/lib/services/taches";
import * as listes from "@/lib/services/listes";
import {
  listerOptionsComptes,
  listerOptionsContacts,
  listerOptionsManagers,
} from "@/lib/options-formulaire";
import { attendreEchec, attendreReussite, contexteDe, creerCompte, creerContact } from "../outils";

const contexte = contexteDe(null);

describe("besoins : statut, lecture seule et restauration", () => {
  async function creerBesoin() {
    const compte = await creerCompte();
    return db.besoin.create({ data: { titre: "Data Engineer", compteId: compte.id } });
  }

  it("change le statut et le consigne au journal", async () => {
    const besoin = await creerBesoin();

    const modifie = attendreReussite(
      await besoins.changerStatutBesoin(
        besoin.id,
        { statut: "ANNULE", motifCloture: "BUDGET_COUPE" },
        contexte,
      ),
    );

    expect(modifie.statut).toBe("ANNULE");
    const ligne = await db.journalModification.findFirstOrThrow({
      where: { objetId: besoin.id, champ: "statut" },
    });
    expect([ligne.ancienneValeur, ligne.nouvelleValeur]).toEqual(["OUVERT", "ANNULE"]);
  });

  it("refuse de modifier ou de changer le statut d'un besoin archivé, puis l'accepte une fois restauré", async () => {
    const besoin = await creerBesoin();
    attendreReussite(await besoins.archiverBesoin(besoin.id, contexte));

    const perdu = { statut: "PERDU", motifCloture: "CONCURRENT" };
    attendreEchec(await besoins.changerStatutBesoin(besoin.id, perdu, contexte));
    attendreEchec(
      await besoins.modifierBesoin(
        besoin.id,
        { titre: "Autre", compteId: besoin.compteId, priorite: "NORMALE" },
        contexte,
      ),
    );

    attendreReussite(await besoins.restaurerBesoin(besoin.id, contexte));
    attendreReussite(await besoins.changerStatutBesoin(besoin.id, perdu, contexte));
  });
});

describe("échanges et tâches : restauration et rattachements", () => {
  it("restaure un échange archivé", async () => {
    const contact = await creerContact();
    const activite = await db.activite.create({
      data: { type: "APPEL", sujet: "Appel", contactId: contact.id, archiveLe: new Date() },
    });

    const restauree = attendreReussite(await activites.restaurerActivite(activite.id, contexte));

    expect(restauree.archiveLe).toBeNull();
  });

  it("refuse une tâche sur un besoin archivé", async () => {
    const compte = await creerCompte();
    const besoin = await db.besoin.create({
      data: { titre: "Data Engineer", compteId: compte.id, archiveLe: new Date() },
    });

    const echec = attendreEchec(
      await taches.creerTache(
        {
          titre: "Relancer",
          echeanceLe: "2026-10-20T09:00",
          statut: "A_FAIRE",
          priorite: "NORMALE",
          besoinId: besoin.id,
          compteId: compte.id,
        },
        contexte,
      ),
    );

    expect(echec.erreurs?.besoinId).toBeDefined();
  });

  it("signale une tâche qui n'existe plus", async () => {
    const echec = attendreEchec(await taches.basculerTache("inconnue", { faite: true }, contexte));

    expect(echec.message).toMatch(/n'existe plus/);
  });
});

describe("listes de prospection", () => {
  it("modifie une liste, puis la supprime sans toucher à ses contacts", async () => {
    const contact = await creerContact();
    const liste = attendreReussite(
      await listes.creerListe({ nom: "Salon Big Data", couleur: "#1E5EFF" }, contexte),
    );
    attendreReussite(
      await listes.basculerContactDansListe(
        { contactId: contact.id, listeId: liste.id, present: true },
        contexte,
      ),
    );

    const renommee = attendreReussite(
      await listes.modifierListe(liste.id, { nom: "Salon Big Data 2026", couleur: "#1E5EFF" }, contexte),
    );
    expect(renommee.nom).toBe("Salon Big Data 2026");

    attendreReussite(await listes.supprimerListe(liste.id, contexte));
    expect(await db.liste.count()).toBe(0);
    expect(await db.contactDansListe.count()).toBe(0);
    // La liste n'était qu'un regroupement : le contact, lui, est intact.
    expect(await db.contact.count()).toBe(1);
  });

  it("signale une liste qui n'existe plus", async () => {
    attendreEchec(await listes.modifierListe("inconnue", { nom: "X", couleur: "#1E5EFF" }, contexte));
    attendreEchec(await listes.supprimerListe("inconnue", contexte));
  });
});

describe("menus déroulants face aux fiches archivées", () => {
  it("ne proposent pas une entreprise archivée", async () => {
    const [active, archivee] = await Promise.all([creerCompte("Nova Retail"), creerCompte("Ancien client")]);
    await db.compte.update({ where: { id: archivee.id }, data: { archiveLe: new Date() } });

    const options = await listerOptionsComptes(PERIMETRE_TOTAL);

    expect(options.map((o) => o.id)).toEqual([active.id]);
  });

  it("conservent la valeur actuelle d'une fiche, même archivée, en la signalant", async () => {
    const archivee = await creerCompte("Ancien client");
    await db.compte.update({ where: { id: archivee.id }, data: { archiveLe: new Date() } });

    const options = await listerOptionsComptes(PERIMETRE_TOTAL, [archivee.id]);

    // Sans cette option, enregistrer la fiche la détacherait silencieusement.
    expect(options).toEqual([{ id: archivee.id, libelle: "Ancien client (archivé)" }]);
  });

  it("excluent le contact lui-même de ses managers possibles, et filtrent par entreprise", async () => {
    const compte = await creerCompte();
    const [moi, collegue, ailleurs] = await Promise.all([
      db.contact.create({ data: { prenom: "Léa", nom: "Fontaine", compteId: compte.id, societes: { create: [{ societeCode: "mistral" }] } } }),
      db.contact.create({ data: { prenom: "Marc", nom: "Lefèvre", compteId: compte.id, societes: { create: [{ societeCode: "mistral" }] } } }),
      db.contact.create({ data: { prenom: "Hugo", nom: "Lemoine", societes: { create: [{ societeCode: "mistral" }] } } }),
    ]);

    const managers = await listerOptionsManagers(PERIMETRE_TOTAL, moi.id);
    const interlocuteurs = await listerOptionsContacts(PERIMETRE_TOTAL, compte.id);

    expect(managers.map((o) => o.id)).not.toContain(moi.id);
    expect(interlocuteurs.map((o) => o.id).sort()).toEqual([collegue.id, moi.id].sort());
    expect(interlocuteurs.map((o) => o.id)).not.toContain(ailleurs.id);
  });
});
