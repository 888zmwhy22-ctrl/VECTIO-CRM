/**
 * Envoi des documents vers SharePoint (jour J) : contrôle avant, envoi
 * reprenable, contrôle après. La source est le VRAI stockage local (dossier
 * temporaire des tests) ; SharePoint est simulé en mémoire, et l'inventaire
 * réel est vérifié à part contre un faux serveur Graph.
 *
 * Chaque contrôle est éprouvé dans les deux sens : un fichier manquant, rangé
 * chez un autre candidat, d'une autre taille, ou déposé deux fois doit le
 * faire passer au rouge — un contrôle qui ne sait pas rougir ne prouve rien.
 */

import { rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import * as documents from "@/lib/services/documents";
import {
  controlerApresEnvoi,
  controlerAvantEnvoi,
  envoyerDocumentsVersSharePoint,
} from "@/lib/services/envoi-documents-sharepoint";
import type { DepotDocument, StockageDocuments, StockagesDuTransfert } from "@/lib/documents/stockage";
import { estCleLocale, racineDocuments, stockageLocal } from "@/lib/documents/stockage-local";
import {
  inventaireSharePoint,
  type DescriptionFichier,
  type InventaireDocuments,
} from "@/lib/documents/stockage-sharepoint";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  contexteDUn,
  creerCandidatEnBase,
  creerUtilisateur,
} from "../outils";

const PDF = new TextEncoder().encode("%PDF-1.7\nun CV de test");

/** Un SharePoint en mémoire, qu'un test peut abîmer pour voir le contrôle rougir. */
function fauxSharePoint() {
  const fichiers = new Map<string, DescriptionFichier>();
  let numero = 0;

  const cible: StockageDocuments = {
    deposer: vi.fn(async (depot: DepotDocument) => {
      numero += 1;
      const cle = `01SHAREPOINT${numero}`;
      // Même nom de dossier que le vrai adaptateur : « NOM Prénom — fin d'id ».
      fichiers.set(cle, {
        dossier: `${depot.nomDossier} — ${depot.candidatId.slice(-8)}`,
        taille: depot.contenu.byteLength,
      });
      return cle;
    }),
    lire: async () => new Uint8Array(),
    effacer: async () => undefined,
    effacerDossier: async () => undefined,
  };

  const inventaire: InventaireDocuments = {
    decrire: async (cle) => fichiers.get(cle) ?? null,
    compterFichiers: async () => fichiers.size,
  };

  const stockages: StockagesDuTransfert = { source: stockageLocal(), cible, inventaire };
  return { stockages, fichiers, deposer: cible.deposer as ReturnType<typeof vi.fn> };
}

/** Un candidat et un CV déposés comme sur le Mac : clé locale, fichier sur le disque. */
async function cvSurLeDisque(nom = "Lemoine") {
  const candidat = await creerCandidatEnBase({ nom });
  const document = attendreReussite(
    await documents.deposerDocument(
      { candidatId: candidat.id, type: "CV" },
      { nom: `CV ${nom}.pdf`, tailleOctets: PDF.byteLength, contenu: PDF },
      contexteDe(null),
    ),
  );
  expect(estCleLocale(document.cleStockage)).toBe(true);
  return { candidat, document };
}

const cheminLocal = (cle: string) => path.join(racineDocuments(), cle);

describe("contrôle avant", () => {
  it("compte les fiches et retrouve chaque fichier, archives comprises", async () => {
    await cvSurLeDisque("Lemoine");
    const { document } = await cvSurLeDisque("Rivière");
    attendreReussite(await documents.archiverDocument(document.id, contexteDe(null)));
    const { stockages } = fauxSharePoint();

    const avant = attendreReussite(await controlerAvantEnvoi(contexteDe(null), stockages));

    expect(avant).toMatchObject({ fiches: 2, clesLocales: 2, presents: 2, dejaEnvoyes: 0 });
    expect(avant.anomalies).toEqual([]);
  });

  it("ROUGE : un fichier manquant sur le disque est nommé", async () => {
    await cvSurLeDisque("Lemoine");
    const { document } = await cvSurLeDisque("Rivière");
    await rm(cheminLocal(document.cleStockage));
    const { stockages } = fauxSharePoint();

    const avant = attendreReussite(await controlerAvantEnvoi(contexteDe(null), stockages));

    expect(avant).toMatchObject({ fiches: 2, clesLocales: 2, presents: 1 });
    expect(avant.anomalies).toHaveLength(1);
    expect(avant.anomalies[0]).toMatchObject({ documentId: document.id, nomFichier: "CV Rivière.pdf" });
    expect(avant.anomalies[0].probleme).toContain("absent");
  });

  it("ROUGE : un fichier d'une autre taille que sa fiche est nommé", async () => {
    const { document } = await cvSurLeDisque();
    await writeFile(cheminLocal(document.cleStockage), PDF.slice(0, 5));
    const { stockages } = fauxSharePoint();

    const avant = attendreReussite(await controlerAvantEnvoi(contexteDe(null), stockages));

    expect(avant.presents).toBe(0);
    expect(avant.anomalies[0].probleme).toContain("Taille différente");
  });

  it("ne compte pas un fichier effacé par l'anonymisation", async () => {
    const { document } = await cvSurLeDisque();
    await db.document.update({ where: { id: document.id }, data: { fichierEffaceLe: new Date() } });
    const { stockages } = fauxSharePoint();

    const avant = attendreReussite(await controlerAvantEnvoi(contexteDe(null), stockages));

    expect(avant).toMatchObject({ fiches: 0, clesLocales: 0 });
  });
});

describe("envoi", () => {
  it("dépose chaque fichier dans le dossier de son candidat et remplace la clé", async () => {
    const { candidat, document } = await cvSurLeDisque("Lemoine");
    const { stockages, deposer } = fauxSharePoint();

    const bilan = attendreReussite(await envoyerDocumentsVersSharePoint(contexteDe(null), stockages));

    expect(bilan).toEqual({ envoyes: 1, restants: 0, anomalies: [] });
    expect(deposer).toHaveBeenCalledWith(
      expect.objectContaining({
        candidatId: candidat.id,
        documentId: document.id,
        extension: ".pdf",
        nomDossier: documents.nomDossierCandidat(candidat),
        nomFichier: "CV Lemoine.pdf",
        typeMime: "application/pdf",
      }),
    );
    const relu = await db.document.findUniqueOrThrow({ where: { id: document.id } });
    expect(relu.cleStockage).toBe("01SHAREPOINT1");
  });

  it("est idempotent : relancé, il n'envoie rien de plus", async () => {
    await cvSurLeDisque("Lemoine");
    await cvSurLeDisque("Rivière");
    const { stockages, deposer } = fauxSharePoint();

    attendreReussite(await envoyerDocumentsVersSharePoint(contexteDe(null), stockages));
    const second = attendreReussite(await envoyerDocumentsVersSharePoint(contexteDe(null), stockages));

    expect(second).toEqual({ envoyes: 0, restants: 0, anomalies: [] });
    expect(deposer).toHaveBeenCalledTimes(2);
  });

  it("travaille par lots, et le lot suivant reprend où le premier s'est arrêté", async () => {
    await cvSurLeDisque("Lemoine");
    await cvSurLeDisque("Rivière");
    await cvSurLeDisque("Durand");
    const { stockages } = fauxSharePoint();

    const premier = attendreReussite(await envoyerDocumentsVersSharePoint(contexteDe(null), stockages, 2));
    const second = attendreReussite(await envoyerDocumentsVersSharePoint(contexteDe(null), stockages, 2));

    expect(premier).toMatchObject({ envoyes: 2, restants: 1 });
    expect(second).toMatchObject({ envoyes: 1, restants: 0 });
  });

  it("n'envoie pas un fichier manquant : sa clé reste locale, et il est nommé", async () => {
    await cvSurLeDisque("Lemoine");
    const { document } = await cvSurLeDisque("Rivière");
    await rm(cheminLocal(document.cleStockage));
    const { stockages, deposer } = fauxSharePoint();

    const bilan = attendreReussite(await envoyerDocumentsVersSharePoint(contexteDe(null), stockages));

    expect(bilan).toMatchObject({ envoyes: 1, restants: 1 });
    expect(bilan.anomalies.map((a) => a.documentId)).toEqual([document.id]);
    expect(deposer).toHaveBeenCalledTimes(1);
    const relu = await db.document.findUniqueOrThrow({ where: { id: document.id } });
    expect(estCleLocale(relu.cleStockage)).toBe(true);
  });

  it("est réservé à qui porte la permission", async () => {
    await cvSurLeDisque();
    const recruteur = await creerUtilisateur("RECRUTEUR");
    const { stockages, deposer } = fauxSharePoint();

    const refus = attendreEchec(
      await envoyerDocumentsVersSharePoint(contexteDUn(recruteur), stockages),
    );
    expect(refus.code).toBe("DROIT");
    expect(attendreEchec(await controlerAvantEnvoi(contexteDUn(recruteur), stockages)).code).toBe("DROIT");
    expect(attendreEchec(await controlerApresEnvoi(contexteDUn(recruteur), stockages)).code).toBe("DROIT");
    expect(deposer).not.toHaveBeenCalled();
  });

  it("refuse d'envoyer tant que SharePoint n'est pas branché", async () => {
    const refus = attendreEchec(await envoyerDocumentsVersSharePoint(contexteDe(null), null));
    expect(refus.code).toBe("ETAT");
    expect(refus.message).toContain("7 bis");
  });
});

describe("contrôle après", () => {
  async function toutEnvoye() {
    const lemoine = await cvSurLeDisque("Lemoine");
    const riviere = await cvSurLeDisque("Rivière");
    const faux = fauxSharePoint();
    attendreReussite(await envoyerDocumentsVersSharePoint(contexteDe(null), faux.stockages));
    return { ...faux, lemoine, riviere };
  }

  it("est conforme quand tout est à sa place", async () => {
    const { stockages } = await toutEnvoye();

    const apres = attendreReussite(await controlerApresEnvoi(contexteDe(null), stockages));

    expect(apres).toEqual({
      fiches: 2,
      fichiersSharePoint: 2,
      clesLocales: 0,
      bienRanges: 2,
      anomalies: [],
      conforme: true,
    });
  });

  it("ROUGE : une clé encore locale", async () => {
    const { stockages } = await toutEnvoye();
    await cvSurLeDisque("Durand");

    const apres = attendreReussite(await controlerApresEnvoi(contexteDe(null), stockages));

    expect(apres).toMatchObject({ clesLocales: 1, conforme: false });
  });

  it("ROUGE : un fichier introuvable dans SharePoint", async () => {
    const { stockages, fichiers } = await toutEnvoye();
    fichiers.delete("01SHAREPOINT1");

    const apres = attendreReussite(await controlerApresEnvoi(contexteDe(null), stockages));

    expect(apres.conforme).toBe(false);
    expect(apres.anomalies[0].probleme).toContain("Introuvable");
  });

  it("ROUGE : un fichier rangé dans le dossier d'un autre candidat", async () => {
    const { stockages, fichiers } = await toutEnvoye();
    // Le CV de Lemoine se retrouve chez Rivière.
    const chezRiviere = fichiers.get("01SHAREPOINT2")!;
    fichiers.set("01SHAREPOINT1", { ...fichiers.get("01SHAREPOINT1")!, dossier: chezRiviere.dossier });

    const apres = attendreReussite(await controlerApresEnvoi(contexteDe(null), stockages));

    expect(apres).toMatchObject({ bienRanges: 1, conforme: false });
    expect(apres.anomalies[0].candidat).toContain("Lemoine");
    expect(apres.anomalies[0].probleme).toContain("autre candidat");
  });

  it("ROUGE : un fichier d'une autre taille que sa fiche", async () => {
    const { stockages, fichiers } = await toutEnvoye();
    fichiers.set("01SHAREPOINT2", { ...fichiers.get("01SHAREPOINT2")!, taille: 3 });

    const apres = attendreReussite(await controlerApresEnvoi(contexteDe(null), stockages));

    expect(apres.conforme).toBe(false);
    expect(apres.anomalies[0].probleme).toContain("Taille différente");
  });

  it("ROUGE : un fichier de trop dans la bibliothèque (envoi déposé deux fois)", async () => {
    const { stockages, fichiers } = await toutEnvoye();
    fichiers.set("01ORPHELIN", { ...fichiers.get("01SHAREPOINT1")! });

    const apres = attendreReussite(await controlerApresEnvoi(contexteDe(null), stockages));

    expect(apres).toMatchObject({ fichiersSharePoint: 3, bienRanges: 2, conforme: false });
  });
});

describe("inventaire de la bibliothèque SharePoint (faux serveur Graph)", () => {
  function fauxGraph(reponses: (adresse: string) => Response) {
    const adresses: string[] = [];
    const repondre = vi.fn(async (url: string | URL | Request) => {
      const adresse = String(url);
      adresses.push(adresse);
      if (adresse.startsWith("http://identite")) {
        return Response.json({ access_token: "jeton", expires_on: String(Date.now() / 1000 + 3600) });
      }
      return reponses(adresse);
    });
    return { adresses, fetch: repondre as unknown as typeof fetch };
  }

  function inventaire(reponses: (adresse: string) => Response) {
    process.env.IDENTITY_ENDPOINT = "http://identite";
    process.env.IDENTITY_HEADER = "secret-plateforme";
    const graph = fauxGraph(reponses);
    return { graph, inventaire: inventaireSharePoint({ fetch: graph.fetch, driveId: "drive-test" }) };
  }

  it("lit le dossier et la taille d'un fichier rangé chez son candidat", async () => {
    const { inventaire: inv } = inventaire(() =>
      Response.json({
        size: 1234,
        parentReference: {
          path: "/drives/drive-test/root:/Candidats/RIVI%C3%88RE%20Camille%20%E2%80%94%2090abcdef",
        },
      }),
    );

    expect(await inv.decrire("ELEMENT-1")).toEqual({
      dossier: "RIVIÈRE Camille — 90abcdef",
      taille: 1234,
    });
  });

  it("ne reconnaît aucun dossier de candidat à un fichier rangé ailleurs", async () => {
    const { inventaire: inv } = inventaire(() =>
      Response.json({ size: 10, parentReference: { path: "/drives/drive-test/root:/Divers/Sous" } }),
    );

    expect((await inv.decrire("ELEMENT-1"))?.dossier).toBeNull();
  });

  it("rend null pour un fichier qui n'existe pas", async () => {
    const { inventaire: inv } = inventaire(() => new Response(null, { status: 404 }));

    expect(await inv.decrire("ELEMENT-1")).toBeNull();
  });

  it("compte les fichiers de tous les dossiers, page après page", async () => {
    const suite = "https://graph.microsoft.com/v1.0/drives/drive-test/page-2";
    const { graph, inventaire: inv } = inventaire((adresse) =>
      adresse === suite
        ? Response.json({ value: [{ folder: { childCount: 1 } }] })
        : Response.json({
            value: [{ folder: { childCount: 2 } }, { folder: { childCount: 3 } }, { file: {} }],
            "@odata.nextLink": suite,
          }),
    );

    expect(await inv.compterFichiers()).toBe(7);
    expect(graph.adresses).toContain(suite);
    expect(decodeURIComponent(graph.adresses[1])).toContain("/drives/drive-test/root:/Candidats:/children");
  });
});
