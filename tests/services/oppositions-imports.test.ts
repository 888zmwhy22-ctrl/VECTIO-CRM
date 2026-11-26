/**
 * Lot I6, règle 4 : une personne opposée au démarchage dont la fiche a été
 * anonymisée ne revient PAS — ni par l'import de contacts (fichiers et
 * panels), ni par l'import de signaux, ni à la main, ni depuis un ancien
 * manager cité par un candidat. La liste d'opposition (empreintes HMAC) le
 * garantit ; illisible, elle fait refuser plutôt que laisser passer.
 */

import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { executerImport } from "@/lib/import/moteur-import";
import { executerImportSignaux } from "@/lib/import/moteur-import-signaux";
import { creerContact as creerContactParLeService } from "@/lib/services/contacts";
import * as experiences from "@/lib/services/experiences";
import { anonymiserContact } from "@/lib/services/rgpd-contacts";
import {
  MESSAGE_CLE_ABSENTE,
  MESSAGE_HOMONYME_POSSIBLE,
  MESSAGE_PERSONNE_OPPOSEE,
} from "@/lib/services/oppositions";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  contexteDuCode,
  creerCandidatEnBase,
  creerCompte,
  creerContact,
  creerUtilisateur,
} from "../outils";

const ADMIN = contexteDe(null);

const CLE_D_ORIGINE = process.env.CLE_EMPREINTES_OPPOSITION;
beforeEach(() => {
  process.env.CLE_EMPREINTES_OPPOSITION = randomBytes(32).toString("base64");
});
afterEach(() => {
  if (CLE_D_ORIGINE === undefined) delete process.env.CLE_EMPREINTES_OPPOSITION;
  else process.env.CLE_EMPREINTES_OPPOSITION = CLE_D_ORIGINE;
});

/** Jeanne Martin, de Banque Exemple, s'est opposée puis a été effacée. */
async function personneEffacee() {
  const compte = await creerCompte("Banque Exemple");
  const contact = await creerContact({
    prenom: "Jeanne",
    nom: "Martin",
    email: "jeanne.martin@banque.test",
    mobile: "06 12 34 56 78",
    compteId: compte.id,
    optOut: true,
  });
  attendreReussite(await anonymiserContact(contact.id, {}, ADMIN));
  return { compte, contact };
}

describe("à la main, par l'API, depuis une citation", () => {
  it("refuse de recréer la personne, sous une autre écriture comme par son nom dans son entreprise", async () => {
    const { compte } = await personneEffacee();

    for (const entree of [
      { prenom: "J.", nom: "M.", email: "Jeanne.Martin@Banque.test" },
      { prenom: "J.", nom: "M.", mobile: "+33 6 12 34 56 78" },
      // Même adresse : même personne — un motif n'y change rien.
      { prenom: "J.", nom: "M.", email: "jeanne.martin@banque.test", homonymeMotif: "Ce n'est pas elle, promis." },
    ]) {
      expect(attendreEchec(await creerContactParLeService(entree, ADMIN)).message).toBe(MESSAGE_PERSONNE_OPPOSEE);
    }
    // Le nom seul, dans la même entreprise : peut-être un homonyme.
    const refus = attendreEchec(
      await creerContactParLeService({ prenom: "JEANNE", nom: "martin", compteId: compte.id }, ADMIN),
    );
    expect(refus.message).toBe(MESSAGE_HOMONYME_POSSIBLE);
    expect(refus.erreurs?.homonymeMotif).toBeDefined();
    expect(await db.contact.count()).toBe(1);

    // Une autre personne, ou la même homonyme AILLEURS, passe.
    attendreReussite(await creerContactParLeService({ prenom: "Paul", nom: "Durand", compteId: compte.id }, ADMIN));
    attendreReussite(await creerContactParLeService({ prenom: "Jeanne", nom: "Martin" }, ADMIN));
  });

  it("refuse de faire d'un ancien manager cité la personne effacée", async () => {
    await personneEffacee();
    const candidat = await creerCandidatEnBase();
    const experience = attendreReussite(
      await experiences.creerExperience(
        candidat.id,
        { entreprise: "Banque Exemple", interlocuteurNom: "Jeanne Martin", interlocuteurFonction: "DSI" },
        ADMIN,
      ),
    );
    const refus = attendreEchec(
      await experiences.creerContactDepuisInterlocuteur(experience.id, { prenom: "Jeanne", nom: "Martin" }, ADMIN),
    );
    expect(refus.message).toBe(MESSAGE_HOMONYME_POSSIBLE);
  });

  it("laisse un administrateur RGPD créer un homonyme, avec un motif journalisé — et personne d'autre", async () => {
    const { compte } = await personneEffacee();
    const homonyme = { prenom: "Jeanne", nom: "Martin", compteId: compte.id };
    const motif = "Arrivée en 2027 à la DSI, née en 1990 : pas la même personne.";

    // Sans GERER_RGPD : refusé, motif ou pas, et sans champ à remplir.
    const directeur = contexteDe(null, contexteDuCode("DIRECTEUR"));
    const sansMotif = attendreEchec(await creerContactParLeService(homonyme, directeur));
    expect(sansMotif.message).toBe(MESSAGE_HOMONYME_POSSIBLE);
    expect(sansMotif.erreurs?.homonymeMotif).toBeUndefined();
    expect(attendreEchec(await creerContactParLeService({ ...homonyme, homonymeMotif: motif }, directeur)).code).toBe(
      "DROIT",
    );
    // Un motif qui n'en est pas un.
    expect(attendreEchec(await creerContactParLeService({ ...homonyme, homonymeMotif: "ok" }, ADMIN)).erreurs?.homonymeMotif).toBeDefined();
    expect(await db.contact.count()).toBe(1);

    const cree = attendreReussite(await creerContactParLeService({ ...homonyme, homonymeMotif: motif }, ADMIN));
    expect(cree).toMatchObject({ prenom: "Jeanne", nom: "Martin", optOut: false });
    const decision = await db.journalModification.findFirstOrThrow({
      where: { objet: "CONTACT", objetId: cree.id, action: "DECISION", champ: "homonyme" },
    });
    expect(decision.nouvelleValeur).toContain(motif);
  });

  it("refuse toute création quand la liste existe et que la clé manque", async () => {
    await personneEffacee();
    delete process.env.CLE_EMPREINTES_OPPOSITION;
    expect(attendreEchec(await creerContactParLeService({ prenom: "Paul", nom: "Durand" }, ADMIN)).message).toBe(
      MESSAGE_CLE_ABSENTE,
    );
  });

  it("ne demande aucune clé tant que la liste est vide", async () => {
    delete process.env.CLE_EMPREINTES_OPPOSITION;
    attendreReussite(await creerContactParLeService({ prenom: "Paul", nom: "Durand" }, ADMIN));
  });
});

describe("l'import de contacts (fichiers et panels)", () => {
  const colonnes = { 0: "prenom", 1: "nom", 2: "email", 3: "mobile", 4: "compte.nom" };

  async function importer(lignes: string[][]) {
    const lot = await db.importBatch.create({ data: { nomFichier: "panel.xlsx", tailleOctets: 1 } });
    return executerImport({
      batchId: lot.id,
      lignes,
      correspondance: colonnes,
      contexte: contexteDe(null, { origine: "IMPORT" }),
    });
  }

  it("écarte la ligne, le dit, et ne crée rien pour elle", async () => {
    await personneEffacee();
    const resultat = await importer([
      ["Jeanne", "Martin", "JEANNE.MARTIN@banque.test", "", "Banque Exemple"],
      ["Jeanne", "Martin", "", "", "Banque Exemple"],
      ["J", "M", "", "0612345678", "Société Nouvelle"],
      ["Paul", "Durand", "paul@banque.test", "", "Banque Exemple"],
    ]);

    expect(resultat.contactsCrees).toBe(1);
    expect(resultat.erreurs.filter((erreur) => erreur.motif === MESSAGE_PERSONNE_OPPOSEE).map((e) => e.ligne)).toEqual([
      2, 4,
    ]);
    // Le nom seul : écartée aussi, mais l'import dit que ce peut être un homonyme.
    expect(resultat.erreurs.filter((erreur) => erreur.motif === MESSAGE_HOMONYME_POSSIBLE).map((e) => e.ligne)).toEqual([3]);
    expect(resultat.rapport.find((ligne) => /personnes opposées/.test(ligne.libelle))?.nombre).toBe(3);
    // Pas même l'entreprise de la ligne écartée.
    expect(await db.compte.count({ where: { nom: "Société Nouvelle" } })).toBe(0);
  });

  it("écarte toutes les lignes, avec la raison, quand la liste ne peut pas être lue", async () => {
    await personneEffacee();
    process.env.CLE_EMPREINTES_OPPOSITION = randomBytes(32).toString("base64");
    const resultat = await importer([["Paul", "Durand", "paul@banque.test", "", "Banque Exemple"]]);
    expect(resultat.contactsCrees).toBe(0);
    expect(resultat.erreurs[0].motif).toMatch(/a changé/);
  });
});

describe("l'import de signaux", () => {
  it("crée la tâche sur l'entreprise, sans recréer l'interlocuteur effacé", async () => {
    await personneEffacee();
    const utilisateur = await creerUtilisateur("COSMIC_FOUNDER");
    const bilan = await executerImportSignaux({
      batchId: (await db.importBatch.create({ data: { nomFichier: "radar.xlsx", tailleOctets: 1, objet: "SIGNAL" } })).id,
      lignes: [["Banque Exemple", "18/10/2026", "Hiring intent", "recrute", "exemple.test", "Jeanne", "Martin", "jeanne.martin@banque.test"]],
      correspondance: {
        0: "compte.nom",
        1: "signal.date",
        2: "signal.type",
        3: "signal.titre",
        4: "signal.url",
        5: "prenom",
        6: "nom",
        7: "email",
      },
      proprietaireId: null,
      contexte: contexteDe(utilisateur.id, { origine: "IMPORT" }),
      maintenant: new Date("2026-10-20T09:00:00Z"),
    });

    expect(await db.contact.count()).toBe(1);
    const tache = await db.tache.findFirstOrThrow({ where: { sourceExterne: "RADAR" } });
    expect(tache.contactId).toBeNull();
    expect(bilan.avertissements.join(" ")).toMatch(/fiche a été effacée/);
  });
});
