/**
 * =============================================================================
 *  Une fiche créée par un import naît SANS porteur (18/12/2026, partie A)
 * =============================================================================
 *  Décision de Louis : plus de repli sur la personne qui importe. Une fiche
 *  créée n'a de porteur que si « Attribuer à » est choisi à l'écran, ou si la
 *  colonne BM du fichier désigne quelqu'un — comme au réimport (règle 5).
 *  Le compte créé suit la même règle que son contact.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { executerImport } from "@/lib/import/moteur-import";
import { executerImportSignaux } from "@/lib/import/moteur-import-signaux";
import { contexteDe, creerUtilisateur } from "../outils";

const COLONNES = { 0: "proprietaire", 1: "compte.nom", 2: "prenom", 3: "nom", 4: "email" };

async function importer(lignes: string[][], qui: string, proprietaireId?: string) {
  const lot = await db.importBatch.create({ data: { nomFichier: "fichier.xlsx", tailleOctets: 1 } });
  return executerImport({
    batchId: lot.id,
    lignes,
    correspondance: COLONNES,
    proprietaireId,
    entite: "mistral",
    contexte: contexteDe(qui, { origine: "IMPORT" }),
  });
}

const porteurs = async (email: string) => {
  const contact = await db.contact.findUniqueOrThrow({
    where: { email },
    select: { proprietaireId: true, compte: { select: { proprietaireId: true } } },
  });
  return { contact: contact.proprietaireId, compte: contact.compte?.proprietaireId ?? null };
};

describe("une fiche créée par un import", () => {
  it("naît sans porteur, compte compris, quand rien ne désigne personne — jamais qui importe", async () => {
    const importateur = await creerUtilisateur("MANAGER", { prenom: "Importe" });
    await importer([["", "Libre SA", "Léa", "Libre", "lea@libre.test"]], importateur.id);
    expect(await porteurs("lea@libre.test")).toEqual({ contact: null, compte: null });
  });

  it("reçoit la personne choisie dans « Attribuer à »", async () => {
    const importateur = await creerUtilisateur("MANAGER", { prenom: "Importe" });
    const choisie = await creerUtilisateur("MANAGER", { prenom: "Choisie" });
    await importer([["", "Choisi SA", "Hugo", "Choisi", "hugo@choisi.test"]], importateur.id, choisie.id);
    expect(await porteurs("hugo@choisi.test")).toEqual({ contact: choisie.id, compte: choisie.id });
  });

  it("reçoit la personne que désigne la colonne BM, compte compris", async () => {
    const importateur = await creerUtilisateur("MANAGER", { prenom: "Importe" });
    const bm = await creerUtilisateur("MANAGER", { prenom: "Inèsbm" });
    await importer([["Inèsbm Martin", "Bm SA", "Nina", "Bm", "nina@bm.test"]], importateur.id);
    expect(await porteurs("nina@bm.test")).toEqual({ contact: bm.id, compte: bm.id });
  });
});

describe("un signal importé (radar)", () => {
  it("crée un compte et un interlocuteur libres, mais une tâche à qui importe", async () => {
    const importateur = await creerUtilisateur("MANAGER", { prenom: "Radar" });
    const lot = await db.importBatch.create({ data: { nomFichier: "radar.xlsx", tailleOctets: 1, objet: "SIGNAL" } });
    await executerImportSignaux({
      batchId: lot.id,
      lignes: [["Signal Libre SA", "18/10/2026", "Hiring intent", "recrute", "exemple.test/o", "Sarah", "Libre", "sarah@signal.test", "DSI", "Banque"]],
      correspondance: { 0: "compte.nom", 1: "signal.date", 2: "signal.type", 3: "signal.titre", 4: "signal.url", 5: "prenom", 6: "nom", 7: "email", 8: "intitulePoste", 9: "compte.secteur" },
      proprietaireId: null,
      contexte: contexteDe(importateur.id, { origine: "IMPORT" }),
      maintenant: new Date("2026-10-20T09:00:00Z"),
    });
    expect(await porteurs("sarah@signal.test")).toEqual({ contact: null, compte: null });
    expect((await db.tache.findFirstOrThrow({ where: { sourceExterne: "RADAR" } })).assigneAId).toBe(importateur.id);
  });
});
