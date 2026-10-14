/**
 * Règles 4 et 5 d'AGENTS.md appliquées à l'import :
 *   4. un contact opposé au démarchage n'est jamais ajouté à une liste ni
 *      réactivé par un import ;
 *   5. un import ne remplit que les champs vides, sans jamais écraser une
 *      saisie manuelle.
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { executerImport } from "@/lib/import/moteur-import";
import { contexteDe } from "../outils";

// Colonnes : prénom, nom, email, poste, notes.
const correspondance = { 0: "prenom", 1: "nom", 2: "email", 3: "intitulePoste", 4: "notes" };

async function importer(lignes: string[][], listeId?: string) {
  const lot = await db.importBatch.create({ data: { nomFichier: "essai.xlsx", tailleOctets: 1 } });
  return executerImport({
    batchId: lot.id,
    lignes,
    correspondance,
    listeId,
    contexte: contexteDe(null, { origine: "IMPORT" }),
  });
}

describe("règle 5 — un import n'écrase jamais une saisie", () => {
  it("ne remplit que les champs vides d'un contact existant", async () => {
    const contact = await db.contact.create({
      data: {
        prenom: "Léa",
        nom: "Fontaine",
        email: "lea@exemple.test",
        intitulePoste: "Chief Data Officer",
        notes: null,
      },
    });

    await importer([["Léa", "Fontaine", "lea@exemple.test", "VP Data", "Rencontrée au salon"]]);

    const relu = await db.contact.findUniqueOrThrow({ where: { id: contact.id } });
    expect(relu.intitulePoste).toBe("Chief Data Officer");
    expect(relu.notes).toBe("Rencontrée au salon");
  });

  it("ne change jamais le statut de prospection d'un contact existant", async () => {
    const contact = await db.contact.create({
      data: { prenom: "Léa", nom: "Fontaine", email: "lea@exemple.test", statut: "EN_DISCUSSION" },
    });

    await importer([["Léa", "Fontaine", "lea@exemple.test", "", ""]]);

    const relu = await db.contact.findUniqueOrThrow({ where: { id: contact.id } });
    expect(relu.statut).toBe("EN_DISCUSSION");
  });
});

describe("règle 4 — un contact opposé n'est jamais remis en campagne", () => {
  it("n'ajoute pas à la liste de l'import un contact opposé au démarchage", async () => {
    const liste = await db.liste.create({ data: { nom: "Salon Big Data" } });
    const oppose = await db.contact.create({
      data: { prenom: "Paul", nom: "Roche", email: "paul@exemple.test", optOut: true, optOutLe: new Date() },
    });

    await importer(
      [
        ["Paul", "Roche", "paul@exemple.test", "DSI", ""],
        ["Hugo", "Lemoine", "hugo@exemple.test", "CTO", ""],
      ],
      liste.id,
    );

    const membres = await db.contactDansListe.findMany({ where: { listeId: liste.id } });
    expect(membres.map((m) => m.contactId)).not.toContain(oppose.id);
    expect(membres).toHaveLength(1);

    // Son opposition et sa date restent intactes.
    const relu = await db.contact.findUniqueOrThrow({ where: { id: oppose.id } });
    expect(relu.optOut).toBe(true);
    expect(relu.optOutLe).toEqual(oppose.optOutLe);
  });

  it("donne aux contacts créés une source et une date de collecte", async () => {
    await importer([["Hugo", "Lemoine", "hugo@exemple.test", "CTO", ""]]);

    const cree = await db.contact.findUniqueOrThrow({ where: { email: "hugo@exemple.test" } });
    expect(cree.source).toBe("IMPORT_EXCEL");
    expect(cree.dateCollecte).toBeInstanceOf(Date);
    expect(cree.importBatchId).not.toBeNull();
  });
});
