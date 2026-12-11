/**
 * Cycle de vie complet d'un import, avec un vrai fichier CSV écrit sur le
 * disque puis relu — comme dans l'application. Les fichiers de test vont
 * dans `.donnees-import/` (ignoré par Git) et sont supprimés par le service
 * lui-même, ce que les tests vérifient.
 */

import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as imports from "@/lib/services/imports";
import {
  cheminFichierImport,
  lireFichier,
  supprimerFichierDepose,
} from "@/lib/import/lecteur-fichier";
import { attendreEchec, attendreReussite, contexteDe, contexteDuCode, creerUtilisateur } from "../outils";

const EN_TETES = "First Name,Last Name,Job Title,Company,Work Email";

function fichierCsv(lignes: string[], nom = "evaboot.csv") {
  const contenu = new TextEncoder().encode([EN_TETES, ...lignes].join("\n"));
  return {
    nom,
    tailleOctets: contenu.byteLength,
    contenu: contenu.buffer.slice(contenu.byteOffset, contenu.byteOffset + contenu.byteLength),
  };
}

const contexteImport = (utilisateurId: string | null) =>
  contexteDe(utilisateurId, { origine: "IMPORT" });

describe("cycle de vie d'un import", () => {
  it("analyse, propose une correspondance, importe, puis efface le fichier", async () => {
    const moi = await creerUtilisateur();
    const contexte = contexteImport(moi.id);

    const analyse = attendreReussite(
      await imports.analyserFichier(
        fichierCsv([
          "Léa,Fontaine,Head of Data,Nova Retail,lea@nova.test",
          "Hugo,Lemoine,VP Engineering,Nova Retail,hugo@nova.test",
        ]),
        contexte,
      ),
    );

    expect(analyse.nombreLignes).toBe(2);
    // La détection automatique reconnaît les en-têtes Evaboot.
    expect(Object.values(analyse.correspondanceProposee)).toEqual(
      expect.arrayContaining(["prenom", "nom", "email", "compte.nom"]),
    );
    const lot = await db.importBatch.findUniqueOrThrow({ where: { id: analyse.batchId } });
    expect(lot.realiseParId).toBe(moi.id);

    const bilan = attendreReussite(
      await imports.confirmerImport(
        { batchId: analyse.batchId, correspondance: analyse.correspondanceProposee, entite: "mistral" },
        contexte,
      ),
    );

    expect(bilan).toMatchObject({ objet: "CONTACT", fichesCreees: 2, comptesCrees: 1, lignesIgnorees: 0 });
    expect((await db.importBatch.findUniqueOrThrow({ where: { id: analyse.batchId } })).statut).toBe(
      "TERMINE",
    );
    // RGPD : le fichier, porteur de données personnelles, ne reste pas sur le disque.
    expect(existsSync(cheminFichierImport(analyse.batchId, "evaboot.csv"))).toBe(false);
  });

  it("refuse d'importer deux fois le même fichier", async () => {
    const contexte = contexteImport(null);
    const analyse = attendreReussite(
      await imports.analyserFichier(fichierCsv(["Léa,Fontaine,CDO,Nova Retail,lea@nova.test"]), contexte),
    );
    const entree = { batchId: analyse.batchId, correspondance: analyse.correspondanceProposee, entite: "mistral" };

    attendreReussite(await imports.confirmerImport(entree, contexte));
    const echec = attendreEchec(await imports.confirmerImport(entree, contexte));

    expect(echec.message).toMatch(/déjà été importé/);
    expect(await db.contact.count()).toBe(1);
  });

  it("refuse une correspondance vers un champ inconnu du CRM", async () => {
    const contexte = contexteImport(null);
    const analyse = attendreReussite(
      await imports.analyserFichier(fichierCsv(["Léa,Fontaine,CDO,Nova Retail,lea@nova.test"]), contexte),
    );

    attendreEchec(
      await imports.confirmerImport(
        { batchId: analyse.batchId, correspondance: { 0: "prenom", 1: "motDePasse" }, entite: "mistral" },
        contexte,
      ),
    );
    expect(await db.contact.count()).toBe(0);

    // Comme le ferait l'utilisateur : on abandonne, ce qui efface le fichier.
    attendreReussite(await imports.annulerImport(analyse.batchId, contexte));
  });

  it("refuse un import sans colonne de prénom ni de nom", async () => {
    const contexte = contexteImport(null);
    const analyse = attendreReussite(
      await imports.analyserFichier(fichierCsv(["Léa,Fontaine,CDO,Nova Retail,lea@nova.test"]), contexte),
    );

    const echec = attendreEchec(
      await imports.confirmerImport({ batchId: analyse.batchId, correspondance: { 4: "email" }, entite: "mistral" }, contexte),
    );

    expect(echec.message).toMatch(/prénom ou au nom/);

    attendreReussite(await imports.annulerImport(analyse.batchId, contexte));
  });

  it("refuse un fichier d'un format non accepté", async () => {
    attendreEchec(
      await imports.analyserFichier(
        fichierCsv(["Léa,Fontaine,CDO,Nova Retail,lea@nova.test"], "contacts.pdf"),
        contexteImport(null),
      ),
    );
    expect(await db.importBatch.count()).toBe(0);
  });

  it("signale un fichier qui n'a qu'une ligne d'en-tête", async () => {
    const echec = attendreEchec(await imports.analyserFichier(fichierCsv([]), contexteImport(null)));

    expect(echec.message).toMatch(/sans données/);
    expect((await db.importBatch.findFirstOrThrow()).statut).toBe("ECHOUE");
  });
});

describe("annulation d'un import", () => {
  it("efface un import abandonné avant confirmation, et son fichier", async () => {
    const contexte = contexteImport(null);
    const analyse = attendreReussite(
      await imports.analyserFichier(fichierCsv(["Léa,Fontaine,CDO,Nova Retail,lea@nova.test"]), contexte),
    );

    attendreReussite(await imports.annulerImport(analyse.batchId, contexte));

    expect(await db.importBatch.count()).toBe(0);
    expect(existsSync(cheminFichierImport(analyse.batchId, "evaboot.csv"))).toBe(false);
  });

  it("conserve un import qui a déjà créé des contacts : leur provenance en dépend", async () => {
    const lot = await db.importBatch.create({
      data: { nomFichier: "evaboot.csv", tailleOctets: 1, statut: "ECHOUE" },
    });
    await db.contact.create({ data: { prenom: "Léa", nom: "Fontaine", importBatchId: lot.id, societes: { create: [{ societeCode: "mistral" }] } } });

    const echec = attendreEchec(await imports.annulerImport(lot.id, contexteImport(null)));

    expect(echec.message).toMatch(/provenance/);
    expect(await db.importBatch.count()).toBe(1);
  });

  it("refuse d'annuler un import terminé", async () => {
    const lot = await db.importBatch.create({
      data: { nomFichier: "evaboot.csv", tailleOctets: 1, statut: "TERMINE" },
    });

    attendreEchec(await imports.annulerImport(lot.id, contexteImport(null)));
  });
});

describe("une date déposée ne perd pas un jour", () => {
  /**
   * DÉFAUT TROUVÉ EN DÉPOSANT UN FICHIER, ET VISIBLE NULLE PART AILLEURS.
   *
   * ExcelJS ne fabrique pas ses dates de la même façon selon le format : un
   * `.xlsx` donne minuit UTC, un CSV minuit LOCAL. Le lecteur les ramenait
   * toutes par `toISOString()`, ce qui convenait au premier et faisait perdre
   * un jour au second partout à l'est de Greenwich — donc en France. Une
   * facture Qonto émise le 22 octobre entrait au 21, en base comme à l'écran.
   *
   * Les tests ne pouvaient pas le voir : ils fabriquaient leurs dates avec le
   * même décalage des deux côtés de l'assertion, et se vérifiaient eux-mêmes.
   * Celui-ci part d'un TEXTE, la seule forme dont le sens ne dépend d'aucun
   * fuseau — c'est ce qu'un export contient vraiment.
   */
  const JOUR = "2026-10-22";

  async function lireUneDate(nom: string, ecrire: (chemin: string) => Promise<void>) {
    const chemin = cheminFichierImport(`essai-date-${nom}`, nom);
    await mkdir(path.dirname(chemin), { recursive: true });
    await ecrire(chemin);
    try {
      const feuille = await lireFichier(chemin);
      return feuille.lignes[0]?.[0];
    } finally {
      await supprimerFichierDepose(chemin);
    }
  }

  it("en CSV, où ExcelJS rend minuit local", async () => {
    const lu = await lireUneDate("dates.csv", async (chemin) =>
      writeFile(chemin, `Date,Client\n${JOUR},X\n`, "utf8"),
    );

    expect(lu).toBe(JOUR);
  });

  it("en Excel, que la cellule soit à minuit UTC ou à minuit local", async () => {
    const enXlsx = (date: Date) => async (chemin: string) => {
      const classeur = new ExcelJS.Workbook();
      const feuille = classeur.addWorksheet("f");
      feuille.addRow(["Date"]);
      feuille.addRow([date]);
      await classeur.xlsx.writeFile(chemin);
    };

    // Les deux façons dont un producteur de fichier peut s'y prendre.
    expect(await lireUneDate("utc.xlsx", enXlsx(new Date(Date.UTC(2026, 9, 22))))).toBe(JOUR);
    expect(await lireUneDate("local.xlsx", enXlsx(new Date(2026, 9, 22)))).toBe(JOUR);
    // Une cellule qui porte une heure garde le jour qu'un humain y a écrit.
    expect(await lireUneDate("heure.xlsx", enXlsx(new Date(2026, 9, 22, 14, 30)))).toBe(JOUR);
  });
});

describe("lot 10a — la colonne « Déjà client avant le CRM »", () => {
  function fichierClients(lignes: string[]) {
    const contenu = new TextEncoder().encode(
      ["First Name,Last Name,Company,Work Email,Déjà client avant le CRM", ...lignes].join("\n"),
    );
    return {
      nom: `clients-${lignes.length}.csv`,
      tailleOctets: contenu.byteLength,
      contenu: contenu.buffer.slice(contenu.byteOffset, contenu.byteOffset + contenu.byteLength),
    };
  }

  async function importer(code: string, lignes: string[]) {
    const moi = await creerUtilisateur(code);
    const contexte = contexteDe(moi.id, { ...contexteDuCode(code), origine: "IMPORT" });
    const analyse = attendreReussite(await imports.analyserFichier(fichierClients(lignes), contexte));
    expect(Object.values(analyse.correspondanceProposee)).toContain("compte.dejaClientAvantCrm");
    return attendreReussite(
      await imports.confirmerImport(
        { batchId: analyse.batchId, correspondance: analyse.correspondanceProposee, entite: "mistral" },
        contexte,
      ),
    );
  }

  it("coche la case pour qui en a la permission, sur un compte neuf comme existant", async () => {
    await db.compte.create({ data: { nom: "Méridien Tech" } });
    await importer("FOUNDER", ["Léa,Fontaine,Nova Retail,lea@nova.test,oui", "Hugo,Lemoine,Méridien Tech,hugo@m.test,x"]);

    const comptes = await db.compte.findMany({ select: { nom: true, dejaClientAvantCrm: true } });
    expect(comptes.every((compte) => compte.dejaClientAvantCrm)).toBe(true);
  });

  it("ignore la colonne, et le dit, pour qui n'a pas la permission", async () => {
    const bilan = await importer("MANAGER", ["Léa,Fontaine,Nova Retail,lea@nova.test,oui"]);

    expect((await db.compte.findFirstOrThrow()).dejaClientAvantCrm).toBe(false);
    expect(JSON.stringify(bilan)).toContain("Déjà client avant le CRM");
  });
});

describe("audit Business first — un numéro importé garde son zéro", () => {
  /**
   * DÉFAUT TROUVÉ EN IMPORTANT UNE LISTE À L'ÉCRAN (07/12/2026) : ExcelJS
   * convertissait toute cellule CSV qui ressemble à un nombre. « 0611223344 »
   * entrait « 611223344 », et le code postal « 01000 » devenait « 1000 ».
   */
  it("lit un CSV en texte : ni zéro perdu, ni code postal abîmé", async () => {
    const chemin = cheminFichierImport("essai-zero", "zero.csv");
    await mkdir(path.dirname(chemin), { recursive: true });
    await writeFile(chemin, "Phone,Code postal,Montant\n0611223344,01000,1200.50\n", "utf8");
    try {
      const feuille = await lireFichier(chemin);
      expect(feuille.lignes[0]).toEqual(["0611223344", "01000", "1200.50"]);
    } finally {
      await supprimerFichierDepose(chemin);
    }
  });

  it("rend le zéro qu'un tableur a mangé, et range un 06 de la colonne « Phone » en mobile", async () => {
    const moi = await creerUtilisateur();
    const contexte = contexteImport(moi.id);
    const contenu = new TextEncoder().encode(
      [
        "First Name,Last Name,Company,Phone,Mobile",
        "Zoé,Zerofixe,Zero SA,0145678910,",
        "Yann,Zeromobile,Zero SA,0611223344,",
        "Xavier,Zeromange,Zero SA,,612345678",
      ].join("\n"),
    );
    const analyse = attendreReussite(
      await imports.analyserFichier(
        { nom: "zero.csv", tailleOctets: contenu.byteLength, contenu: contenu.buffer.slice(0) },
        contexte,
      ),
    );
    attendreReussite(
      await imports.confirmerImport(
        { batchId: analyse.batchId, correspondance: { 0: "prenom", 1: "nom", 2: "compte.nom", 3: "telephone", 4: "mobile" }, entite: "mistral" },
        contexte,
      ),
    );
    const fiches = await db.contact.findMany({
      where: { nom: { in: ["Zerofixe", "Zeromobile", "Zeromange"] } },
      select: { nom: true, telephone: true, mobile: true },
      orderBy: { nom: "asc" },
    });
    expect(fiches).toEqual([
      { nom: "Zerofixe", telephone: "0145678910", mobile: null },
      { nom: "Zeromange", telephone: null, mobile: "0612345678" },
      { nom: "Zeromobile", telephone: null, mobile: "0611223344" },
    ]);
  });
});
