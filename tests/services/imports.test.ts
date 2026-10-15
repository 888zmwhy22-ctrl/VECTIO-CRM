/**
 * Cycle de vie complet d'un import, avec un vrai fichier CSV écrit sur le
 * disque puis relu — comme dans l'application. Les fichiers de test vont
 * dans `.donnees-import/` (ignoré par Git) et sont supprimés par le service
 * lui-même, ce que les tests vérifient.
 */

import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as imports from "@/lib/services/imports";
import { cheminFichierImport } from "@/lib/import/lecteur-fichier";
import { attendreEchec, attendreReussite, contexteDe, creerUtilisateur } from "../outils";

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
        { batchId: analyse.batchId, correspondance: analyse.correspondanceProposee },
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
    const entree = { batchId: analyse.batchId, correspondance: analyse.correspondanceProposee };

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
        { batchId: analyse.batchId, correspondance: { 0: "prenom", 1: "motDePasse" } },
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
      await imports.confirmerImport({ batchId: analyse.batchId, correspondance: { 4: "email" } }, contexte),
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
    await db.contact.create({ data: { prenom: "Léa", nom: "Fontaine", importBatchId: lot.id } });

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
