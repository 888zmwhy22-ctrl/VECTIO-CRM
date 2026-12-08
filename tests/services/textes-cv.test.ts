/**
 * Lot « Recherche de profils par l'IA » — le texte d'un CV : lu au dépôt,
 * ou après coup depuis Administration › IA, par qui en a la permission.
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { deposerDocument } from "@/lib/services/documents";
import { compterCvALire, lireLesCvDejaDeposes } from "@/lib/services/textes-cv";
import { docxAvecTexte } from "../cv/fabriquer-cv";
import { attendreEchec, attendreReussite, contexteDUn, creerCandidatEnBase, creerUtilisateur } from "../outils";

async function cvDepose(marque: string) {
  const bm = await creerUtilisateur("MANAGER");
  const candidat = await creerCandidatEnBase({ proprietaireId: bm.id });
  const fichier = await docxAvecTexte(["Data engineer", `Expert ${marque} et Kafka depuis 2019`]);
  const document = attendreReussite(
    await deposerDocument({ candidatId: candidat.id, type: "CV" }, { nom: "cv.docx", tailleOctets: fichier.byteLength, contenu: fichier }, contexteDUn(bm)),
  );
  return { bm, document };
}

describe("le texte d'un CV", () => {
  it("se lit au dépôt", async () => {
    const marque = `zorg${Math.random().toString(36).slice(2, 8)}`;
    const { document } = await cvDepose(marque);
    expect((await db.document.findUniqueOrThrow({ where: { id: document.id } })).texteCv).toContain(marque);
  });

  it("se lit après coup, par lots, par qui porte ACTIVER_CLAUDE seulement", async () => {
    const marque = `zorg${Math.random().toString(36).slice(2, 8)}`;
    const { bm, document } = await cvDepose(marque);
    await db.document.update({ where: { id: document.id }, data: { texteCv: null } });
    expect(await compterCvALire()).toBeGreaterThan(0);

    attendreEchec(await lireLesCvDejaDeposes(contexteDUn(bm)));
    expect((await db.document.findUniqueOrThrow({ where: { id: document.id } })).texteCv).toBeNull();

    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    // Plusieurs passages si d'autres tests ont laissé des CV à lire.
    for (let i = 0; i < 20; i++) {
      const bilan = attendreReussite(await lireLesCvDejaDeposes(contexteDUn(fondateur)));
      if ((await db.document.findUniqueOrThrow({ where: { id: document.id } })).texteCv !== null || bilan.lus === 0) break;
    }
    expect((await db.document.findUniqueOrThrow({ where: { id: document.id } })).texteCv).toContain(marque);
  });
});
