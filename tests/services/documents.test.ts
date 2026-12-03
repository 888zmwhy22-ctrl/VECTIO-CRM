/**
 * Documents : dépôt et lecture par le stockage local, contrôle du format par
 * la signature du fichier, sûreté des chemins, et adaptateur SharePoint
 * vérifié contre un faux serveur (aucun appel réel à Microsoft Graph).
 */

import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import * as documents from "@/lib/services/documents";
import { racineDocuments, stockageLocal } from "@/lib/documents/stockage-local";
import { nomCompatibleSharePoint, stockageSharePoint } from "@/lib/documents/stockage-sharepoint";
import { attendreEchec, attendreReussite, contexteDe, creerCandidatEnBase } from "../outils";

/** Faux PDF : la signature « %PDF » suivie de quelques octets. */
const PDF = new TextEncoder().encode("%PDF-1.7\nfaux contenu de test");

function fichier(nom: string, contenu: Uint8Array = PDF) {
  return { nom, tailleOctets: contenu.byteLength, contenu };
}

describe("dépôt d'un document", () => {
  it("range le fichier dans le stockage, et le relit à l'identique", async () => {
    const candidat = await creerCandidatEnBase();

    const document = attendreReussite(
      await documents.deposerDocument(
        { candidatId: candidat.id, type: "CV" },
        fichier("CV Hugo Lemoine.pdf"),
        contexteDe(null),
      ),
    );

    // Aucun nom fourni par l'utilisateur dans le chemin : des codes, la
    // RÉFÉRENCE du candidat (lot 11a, D4) et l'identifiant du document.
    const reference = `C-${String(candidat.numero).padStart(4, "0")}`;
    expect(document.cleStockage).toMatch(new RegExp(`^[A-Za-z0-9_-]+/GRH/CV/\\d{4}/${reference}/${document.id}\\.pdf$`));
    expect(document.cleStockage).not.toContain("Lemoine");
    expect(document).toMatchObject({ processusCode: "GRH", statut: null, cheminClassement: expect.stringContaining(reference) });
    expect(existsSync(path.join(racineDocuments(), document.cleStockage))).toBe(true);

    const relu = attendreReussite(await documents.lireDocument(document.id, contexteDe("lecteur")));
    expect(Buffer.from(relu.contenu).equals(Buffer.from(PDF))).toBe(true);
    expect(relu.nomFichier).toBe("CV Hugo Lemoine.pdf");

    const ligne = await db.journalModification.findFirstOrThrow({
      where: { objet: "DOCUMENT", objetId: document.id },
    });
    expect(ligne.action).toBe("CREATION");
  });

  it("refuse un fichier dont le contenu ne correspond pas à l'extension", async () => {
    const candidat = await creerCandidatEnBase();
    const executableRenomme = new Uint8Array([0x4d, 0x5a, 0x90, 0x00]); // « MZ » : un .exe

    const refus = attendreEchec(
      await documents.deposerDocument(
        { candidatId: candidat.id, type: "CV" },
        fichier("cv.pdf", executableRenomme),
        contexteDe(null),
      ),
    );
    expect(refus.message).toContain("pas un vrai");
  });

  it("refuse un format non prévu, un fichier vide et un fichier trop gros", async () => {
    const candidat = await creerCandidatEnBase();
    const deposer = (f: ReturnType<typeof fichier>) =>
      documents.deposerDocument({ candidatId: candidat.id, type: "CV" }, f, contexteDe(null));

    expect(attendreEchec(await deposer(fichier("cv.exe"))).message).toContain("Format non accepté");
    expect(attendreEchec(await deposer(fichier("cv.pdf", new Uint8Array()))).message).toContain(
      "Aucun fichier",
    );
    expect(
      attendreEchec(
        await deposer({ nom: "cv.pdf", tailleOctets: documents.TAILLE_MAX_DOCUMENT + 1, contenu: PDF }),
      ).message,
    ).toContain("10 Mo");
  });

  it("refuse de joindre un document à un candidat anonymisé", async () => {
    const candidat = await creerCandidatEnBase();
    await db.candidat.update({ where: { id: candidat.id }, data: { anonymiseLe: new Date() } });

    attendreEchec(
      await documents.deposerDocument(
        { candidatId: candidat.id, type: "CV" },
        fichier("cv.pdf"),
        contexteDe(null),
      ),
    );
  });
});

describe("stockage local", () => {
  it("refuse une clé qui tenterait de sortir du dossier", async () => {
    const stockage = stockageLocal();

    await expect(stockage.lire("../../.env")).rejects.toThrow("invalide");
    await expect(stockage.lire("abc/../../secret.txt")).rejects.toThrow("invalide");
  });

  it("efface le dossier entier d'un candidat", async () => {
    const stockage = stockageLocal();
    const cle = await stockage.deposer({
      candidatId: "candidatdetest",
      documentId: "documentdetest",
      extension: ".pdf",
      nomDossier: "TEST Candidat",
      nomFichier: "cv.pdf",
      typeMime: "application/pdf",
      contenu: PDF,
    });

    await stockage.effacerDossier("candidatdetest", "TEST Candidat");

    expect(existsSync(path.join(racineDocuments(), cle))).toBe(false);
  });
});

describe("stockage SharePoint (faux serveur)", () => {
  /** Faux Graph : enregistre les requêtes et répond comme Microsoft. */
  function fauxGraph() {
    const requetes: { url: string; methode: string }[] = [];
    const repondre = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const adresse = String(url);
      requetes.push({ url: adresse, methode: init?.method ?? "GET" });

      if (adresse.startsWith("http://identite")) {
        return Response.json({ access_token: "jeton-de-test", expires_on: String(Date.now() / 1000 + 3600) });
      }
      if (adresse.endsWith(":/children")) return new Response(null, { status: 409 }); // dossier existant
      if (init?.method === "PUT") return Response.json({ id: "ELEMENT-SHAREPOINT-42" });
      if (init?.method === "DELETE") return new Response(null, { status: 204 });
      return new Response(PDF);
    });
    return { requetes, fetch: repondre as unknown as typeof fetch };
  }

  it("crée le dossier du candidat, envoie le fichier, et garde l'identifiant SharePoint", async () => {
    process.env.IDENTITY_ENDPOINT = "http://identite";
    process.env.IDENTITY_HEADER = "secret-plateforme";
    const graph = fauxGraph();
    const stockage = stockageSharePoint({ fetch: graph.fetch, driveId: "drive-test" });

    const cle = await stockage.deposer({
      candidatId: "c1234567890abcdef",
      documentId: "d1234567890abcdef",
      extension: ".pdf",
      nomDossier: "RIVIÈRE Camille",
      nomFichier: "CV: Camille?.pdf",
      typeMime: "application/pdf",
      contenu: PDF,
    });

    expect(cle).toBe("ELEMENT-SHAREPOINT-42");
    const [jeton, dossier, envoi] = graph.requetes;
    expect(jeton.url).toContain("resource=https%3A%2F%2Fgraph.microsoft.com");
    expect(dossier).toMatchObject({ methode: "POST" });
    expect(dossier.url).toContain("/drives/drive-test/root:/Candidats:/children");
    expect(envoi.methode).toBe("PUT");
    // Nom de dossier lisible, accentué, sans caractère interdit par SharePoint.
    expect(decodeURIComponent(envoi.url)).toContain("Candidats/RIVIÈRE Camille — 90abcdef/");
    expect(decodeURIComponent(envoi.url)).not.toContain("CV: Camille?");
  });

  it("refuse de fonctionner hors d'Azure, faute d'identité managée", async () => {
    delete process.env.IDENTITY_ENDPOINT;
    delete process.env.IDENTITY_HEADER;
    const stockage = stockageSharePoint({ fetch: fauxGraph().fetch, driveId: "drive-test" });

    await expect(stockage.lire("x")).rejects.toThrow("Identité managée indisponible");
  });

  it("corrige les noms que SharePoint refuserait", () => {
    expect(nomCompatibleSharePoint('CV: "Camille" <final>.pdf')).toBe("CV- -Camille- -final-.pdf");
    expect(nomCompatibleSharePoint("  .  ")).toBe("sans-nom");
  });
});
