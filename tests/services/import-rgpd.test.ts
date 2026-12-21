/**
 * Règles 4 et 5 d'AGENTS.md appliquées à l'import :
 *   4. un contact opposé au démarchage n'est jamais ajouté à une liste ni
 *      réactivé par un import ;
 *   5. un import ne remplit que les champs vides, sans jamais écraser une
 *      saisie manuelle.
 */

import type { FiltresComposition } from "@/lib/filtres-composition";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { executerImport } from "@/lib/import/moteur-import";
import { contexteDe } from "../outils";

// Colonnes : prénom, nom, email, poste, notes.
const correspondance = { 0: "prenom", 1: "nom", 2: "email", 3: "intitulePoste", 4: "notes" };

async function importer(
  lignes: string[][],
  listeId?: string,
  /** Colonnes du fichier, quand elles diffèrent du jeu par défaut. */
  colonnes: Record<number, string> = correspondance,
  filtresListe?: FiltresComposition,
) {
  const lot = await db.importBatch.create({ data: { nomFichier: "essai.xlsx", tailleOctets: 1 } });
  return executerImport({
    batchId: lot.id,
    lignes,
    correspondance: colonnes,
    listeId,
    filtresListe,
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
        societes: { create: [{ societeCode: "mistral" }] },
      },
    });

    await importer([["Léa", "Fontaine", "lea@exemple.test", "VP Data", "Rencontrée au salon"]]);

    const relu = await db.contact.findUniqueOrThrow({ where: { id: contact.id } });
    expect(relu.intitulePoste).toBe("Chief Data Officer");
    expect(relu.notes).toBe("Rencontrée au salon");
  });

  it("ne change jamais le statut de prospection d'un contact existant", async () => {
    const contact = await db.contact.create({
      data: { prenom: "Léa", nom: "Fontaine", email: "lea@exemple.test", statut: "EN_DISCUSSION", societes: { create: [{ societeCode: "mistral" }] } },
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
      data: { prenom: "Paul", nom: "Roche", email: "paul@exemple.test", optOut: true, optOutLe: new Date(), societes: { create: [{ societeCode: "mistral" }] } },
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

/**
 * =============================================================================
 *  Règle du lot 9b : un import ne réintègre pas un compte client
 * =============================================================================
 *  C'EST LA PORTE LA PLUS DANGEREUSE DES DEUX. Un refus manuel se voit tout de
 *  suite — l'écran le dit. Un import rattache des centaines de lignes en
 *  silence : si la règle n'y était pas, le compte sorti des listes au D+ y
 *  reviendrait au premier fichier, et la campagne suivante partirait vers un
 *  client qu'on ne démarche plus.
 * =============================================================================
 */

// 18/12/2026 (règle 80) : à l'import, « client » est une CASE de la porte
// d'une liste, décochée par défaut — ces tests la cochent.
describe("lot 9b — la case « clients » tient un compte client hors de la liste importée", () => {
  /** Un compte ouvert (son D+ a eu lieu), et un contact qui lui appartient. */
  async function compteOuvert(nom: string) {
    const compte = await db.compte.create({ data: { nom, statut: "CLIENT" } });
    await db.ouvertureDeCompte.create({ data: { compteId: compte.id } });
    return compte;
  }

  it("n'ajoute pas à la liste un contact CRÉÉ chez un compte client", async () => {
    const [compte, liste] = await Promise.all([
      compteOuvert(`Ouvert-${Date.now()}`),
      db.liste.create({ data: { nom: "Campagne" } }),
    ]);

    const resultat = await importer(
      [
        ["Léa", "Fontaine", "lea@ouvert.example", "CTO", "", compte.nom],
      ],
      liste.id,
      { 0: "prenom", 1: "nom", 2: "email", 3: "intitulePoste", 4: "notes", 5: "compte.nom" },
      { exclureClients: true, exclureRdvAVenir: false, exclureAppelesRecemment: false, exclureReservesCollegue: true, exclureDansAutreCampagne: true, exclureTerritoiresAutres: true },
    );

    // La FICHE est bien créée : seul le rattachement à la liste est refusé.
    expect(resultat.contactsCrees).toBe(1);
    expect(await db.contactDansListe.count({ where: { listeId: liste.id } })).toBe(0);
    // NOMMÉ, jamais compté en silence : un import qui annonce « ajoutés » sans
    // dire ce qu'il a écarté fait croire à une liste complète.
    expect(resultat.avertissements.join(" ")).toMatch(/Non ajoutés à la liste : Léa Fontaine — Client/);
    expect(resultat.ecartesDeLaListe.map((e) => e.filtre)).toEqual(["exclureClients"]);
  });

  it("n'y ajoute pas non plus un contact DÉJÀ en base — l'autre branche", async () => {
    // LE DÉFAUT QUE CE TEST GARDE FERMÉ : la première version ne posait le
    // test que sur la branche « création ». Un fichier qui recoupait des
    // contacts existants les réintroduisait tous dans la liste.
    const [compte, liste] = await Promise.all([
      compteOuvert(`Recoupe-${Date.now()}`),
      db.liste.create({ data: { nom: "Campagne" } }),
    ]);
    await db.contact.create({
      data: { prenom: "Marc", nom: "Girard", email: "marc@recoupe.example", compteId: compte.id, societes: { create: [{ societeCode: "mistral" }] } },
    });

    const resultat = await importer(
      [
        ["Marc", "Girard", "marc@recoupe.example", "Directeur", "", compte.nom],
      ],
      liste.id,
      { 0: "prenom", 1: "nom", 2: "email", 3: "intitulePoste", 4: "notes", 5: "compte.nom" },
      { exclureClients: true, exclureRdvAVenir: false, exclureAppelesRecemment: false, exclureReservesCollegue: true, exclureDansAutreCampagne: true, exclureTerritoiresAutres: true },
    );

    expect(resultat.contactsMaj).toBe(1);
    expect(await db.contactDansListe.count({ where: { listeId: liste.id } })).toBe(0);
  });

  it("laisse passer un PROSPECT, qui est bien ce qu'on démarche", async () => {
    const [compte, liste] = await Promise.all([
      db.compte.create({ data: { nom: `Prospect-${Date.now()}`, statut: "PROSPECT" } }),
      db.liste.create({ data: { nom: "Campagne" } }),
    ]);

    await importer(
      [
        ["Awa", "Diop", "awa@prospect.example", "DSI", "", compte.nom],
      ],
      liste.id,
      { 0: "prenom", 1: "nom", 2: "email", 3: "intitulePoste", 4: "notes", 5: "compte.nom" },
    );

    expect(await db.contactDansListe.count({ where: { listeId: liste.id } })).toBe(1);
  });
});
