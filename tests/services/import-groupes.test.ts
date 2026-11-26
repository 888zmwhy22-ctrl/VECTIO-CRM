/**
 * Correctif « import des panels » (26/11/2026) : la colonne GROUPE rattache
 * une filiale à sa maison-mère, sans jamais la fusionner ; la colonne TYPE DE
 * COMPTE marque une ESN concurrente, que la liste de prospection écarte.
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { executerImport } from "@/lib/import/moteur-import";
import { contexteDe } from "../outils";

const COLONNES = { 0: "compte.nom", 1: "prenom", 2: "nom", 3: "compte.groupe", 4: "email", 5: "compte.typeCompte" };

async function importer(lignes: string[][], options: { entite?: string; listeId?: string } = {}) {
  const lot = await db.importBatch.create({ data: { nomFichier: "panel.xlsx", tailleOctets: 1 } });
  return executerImport({
    batchId: lot.id,
    lignes,
    correspondance: COLONNES,
    listeId: options.listeId,
    entite: options.entite ?? "mistral",
    contexte: contexteDe(null, { origine: "IMPORT" }),
  });
}

const ligne = (cie: string, groupe: string, email: string, type = "") => [cie, "Léa", email.split("@")[0], groupe, email, type];
const compte = (nom: string) => db.compte.findFirstOrThrow({ where: { nom } });

describe("la colonne GROUPE", () => {
  it("crée la maison-mère absente, y rattache la filiale, et le journal et le compte rendu le disent", async () => {
    const bilan = await importer([
      ligne("Safran Aircraft Engines", "Safran", "a@safran.test"),
      ligne("Safran Seats", "Safran", "b@safran.test"),
      ligne("Safran", "", "c@safran.test"),
    ]);
    const safran = await compte("Safran");
    expect((await compte("Safran Aircraft Engines")).compteParentId).toBe(safran.id);
    expect((await compte("Safran Seats")).compteParentId).toBe(safran.id);
    // La maison-mère n'est créée qu'une fois, et la ligne « Safran » la retrouve.
    expect(await db.compte.count({ where: { nom: "Safran" } })).toBe(1);
    expect(safran.compteParentId).toBeNull();
    expect(bilan.rapport).toContainEqual({ libelle: "Maisons-mères créées", nombre: 1, detail: "Safran" });
    expect(bilan.rapport).toContainEqual({
      libelle: "Filiales rattachées à leur maison-mère",
      nombre: 2,
      detail: "Safran Aircraft Engines → Safran ; Safran Seats → Safran",
    });
    const trace = await db.journalModification.findFirst({ where: { champ: "compteParentId" } });
    expect(trace?.nouvelleValeur).toBe(safran.id);
  });

  it("retrouve la maison-mère avec tolérance au lieu d'en créer une seconde", async () => {
    const existante = await db.compte.create({ data: { nom: "SAFRAN SA", entite: "mistral" } });
    const bilan = await importer([ligne("Safran Seats", "Safran Groupe", "a@safran.test")]);
    expect((await compte("Safran Seats")).compteParentId).toBe(existante.id);
    expect(bilan.rapport).toContainEqual({ libelle: "Maisons-mères créées", nombre: 0, detail: undefined });
  });

  it("ne remplace jamais un rattachement existant, et le dit", async () => {
    const autre = await db.compte.create({ data: { nom: "Holding Ancienne", entite: "mistral" } });
    const filiale = await db.compte.create({ data: { nom: "Safran Seats", entite: "mistral", compteParentId: autre.id } });
    const bilan = await importer([ligne("Safran Seats", "Safran", "a@safran.test")]);
    expect((await db.compte.findUniqueOrThrow({ where: { id: filiale.id } })).compteParentId).toBe(autre.id);
    expect(bilan.rapport).toContainEqual({
      libelle: "Rattachements existants conservés",
      nombre: 1,
      detail: "Safran Seats (le fichier dit Safran)",
    });
  });

  it("ne touche pas un compte d'une autre société, refuse une boucle et une maison-mère archivée", async () => {
    await db.compte.create({ data: { nom: "Filiale Consulting", entite: "consulting" } });
    const a = await db.compte.create({ data: { nom: "Alpha", entite: "mistral" } });
    await db.compte.create({ data: { nom: "Beta", entite: "mistral", compteParentId: a.id } });
    await db.compte.create({ data: { nom: "Archivee", entite: "mistral", archiveLe: new Date() } });
    await db.compte.create({ data: { nom: "Gamma", entite: "mistral" } });

    const bilan = await importer([
      ligne("Filiale Consulting", "Safran", "a@x.test"),
      ligne("Alpha", "Beta", "b@x.test"),
      ligne("Gamma", "Archivee", "c@x.test"),
    ]);
    expect((await compte("Filiale Consulting")).compteParentId).toBeNull();
    expect((await compte("Alpha")).compteParentId).toBeNull();
    expect((await compte("Gamma")).compteParentId).toBeNull();
    const refus = bilan.rapport.find((l) => l.libelle === "Rattachements refusés");
    expect(refus?.nombre).toBe(3);
    expect(refus?.detail).toMatch(/autre société.*boucle.*archivée/);
  });
});

describe("même clé tolérante, même entreprise (recette du 26/11/2026)", () => {
  it("une ligne « X SA » retrouve la maison-mère « X » créée par une ligne précédente", async () => {
    const bilan = await importer([
      ligne("Filiale Test Alpha", "Maison Mere Test", "a@x.test"),
      ligne("Maison Mere Test SA", "", "b@x.test"),
    ]);
    expect(await db.compte.count()).toBe(2);
    expect(bilan.comptesCrees).toBe(2);
    const mere = await compte("Maison Mere Test");
    const contact = await db.contact.findUniqueOrThrow({ where: { email: "b@x.test" } });
    expect(contact.compteId).toBe(mere.id);
  });

  it("une entreprise déjà en base sous une autre forme juridique n'est pas recréée", async () => {
    const existante = await db.compte.create({ data: { nom: "IPSEN SA", entite: "mistral" } });
    const bilan = await importer([ligne("Ipsen", "", "a@ipsen.test")]);
    expect(bilan.comptesCrees).toBe(0);
    expect((await db.contact.findUniqueOrThrow({ where: { email: "a@ipsen.test" } })).compteId).toBe(existante.id);
  });
});

describe("une filiale d'une autre société", () => {
  it("déjà rattachée à la bonne maison-mère : rien n'est signalé", async () => {
    const safran = await db.compte.create({ data: { nom: "Safran", entite: "mistral" } });
    await db.compte.create({ data: { nom: "Safran Seats", entite: "mistral", compteParentId: safran.id } });
    const bilan = await importer([ligne("Safran Seats", "Safran", "a@safran.test")], { entite: "consulting" });
    // Rien à rattacher, rien de refusé : les lignes du compte rendu sur les
    // groupes n'apparaissent même pas.
    expect(bilan.rapport.find((l) => l.libelle === "Rattachements refusés")?.nombre ?? 0).toBe(0);
  });
});

describe("la colonne TYPE DE COMPTE", () => {
  it("marque une ESN créée, et tient ses contacts hors de la liste de prospection", async () => {
    const liste = await db.liste.create({ data: { nom: "Panel" } });
    const bilan = await importer(
      [ligne("Capgemini", "", "a@capgemini.test", "ESN / concurrent"), ligne("Nova", "", "b@nova.test")],
      { listeId: liste.id },
    );
    expect((await compte("Capgemini")).typeCompte).toBe("ESN_CONCURRENT");
    expect((await compte("Nova")).typeCompte).toBe("CLIENT_FINAL");
    const membres = await db.contactDansListe.findMany({ where: { listeId: liste.id }, include: { contact: true } });
    expect(membres.map((m) => m.contact.email)).toEqual(["b@nova.test"]);
    expect(bilan.avertissements.join(" ")).toMatch(/ESN concurrentes : Capgemini/);
  });

  it("au réimport dans une liste, tient hors de la liste le contact EXISTANT d'une ESN, sans avertir d'un type identique", async () => {
    await importer([ligne("ESN Essai", "", "a@esn.test", "ESN / concurrent"), ligne("Nova", "", "b@nova.test")]);
    const liste = await db.liste.create({ data: { nom: "Test" } });
    const bilan = await importer(
      [ligne("ESN Essai", "", "a@esn.test", "ESN / concurrent"), ligne("Nova", "", "b@nova.test")],
      { listeId: liste.id },
    );
    const membres = await db.contactDansListe.findMany({ where: { listeId: liste.id }, include: { contact: true } });
    expect(membres.map((m) => m.contact.email)).toEqual(["b@nova.test"]);
    expect(bilan.avertissements.join(" ")).toMatch(/ESN concurrentes : ESN Essai/);
    expect(bilan.avertissements.join(" ")).not.toMatch(/Type de compte non appliqué/);
  });

  it("dit au compte rendu, même sans liste, les entreprises créées avec un type", async () => {
    const bilan = await importer([ligne("ESN Essai", "", "a@esn.test", "ESN / concurrent")]);
    expect(bilan.rapport).toContainEqual({
      libelle: "Entreprises créées avec un type de compte (ESN…)",
      nombre: 1,
      detail: "ESN Essai",
    });
  });

  it("ne change pas le type d'un compte existant", async () => {
    await db.compte.create({ data: { nom: "Capgemini", entite: "mistral" } });
    const bilan = await importer([ligne("Capgemini", "", "a@capgemini.test", "ESN / concurrent")]);
    expect((await compte("Capgemini")).typeCompte).toBe("CLIENT_FINAL");
    expect(bilan.avertissements.join(" ")).toMatch(/Type de compte non appliqué.*Capgemini/);
  });
});
