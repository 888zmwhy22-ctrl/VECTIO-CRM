/**
 * Un document se lit comme sa fiche parente — défaut B1 de l'audit du
 * 16/11/2026 : `/documents/[id]` servait n'importe quel fichier à qui était
 * connecté, alors que la fiche du même candidat répondait « introuvable ».
 *
 * Ce que ces tests tiennent :
 *   - pour CHAQUE type de document, la personne qui ne voit pas la fiche ne
 *     lit pas la pièce, et le refus est indiscernable d'une pièce inexistante ;
 *   - une pièce de MISSION suit la mission, même quand la personne redevient
 *     disponible et donc visible de tous ;
 *   - la fiche ne montre que les pièces qu'on peut ouvrir ;
 *   - le téléchargement d'un contrat ou d'un titre de séjour laisse une ligne
 *     au journal, au nom de qui regarde vraiment.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { racineDocuments } from "@/lib/documents/stockage-local";
import { TYPES_DOCUMENT_DEPOSABLES } from "@/lib/referentiels";
import { lireFicheCandidat } from "@/lib/services/candidats";
import { lireDocument, TYPES_TELECHARGEMENT_TRACE } from "@/lib/services/documents";
import {
  attendreEchec,
  attendreReussite,
  contexteDUn,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerMissionEnBase,
  creerUtilisateur,
  joindreDocument,
} from "../outils";

/** Une pièce en base ET sur le disque : un refus ne doit pas se confondre avec un fichier absent. */
async function piece(candidatId: string, type: string, missionId?: string) {
  const document = await joindreDocument(candidatId, type, missionId);
  const chemin = path.join(racineDocuments(), document.cleStockage);
  mkdirSync(path.dirname(chemin), { recursive: true });
  writeFileSync(chemin, `%PDF-1.7 ${type}`);
  return document;
}

/**
 * Un Business Manager qui suit un consultant en mission, et une Alternante
 * hors de sa pyramide : elle ne voit ni la mission ni le dossier.
 */
async function situation(statutMission = "EN_COURS") {
  const porteur = await creerUtilisateur("MANAGER", { prenom: "Camille" });
  const alternante = await creerUtilisateur("ALTERNANT", { prenom: "Lou" });
  const compte = await creerCompte(`Client ${porteur.id}`);
  const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: porteur.id });
  const candidat = await creerCandidatEnBase({ proprietaireId: porteur.id, statut: "CONSULTANT" });
  const mission = await creerMissionEnBase({
    candidatId: candidat.id,
    compteId: compte.id,
    besoinId: besoin.id,
    proprietaireId: porteur.id,
    statut: statutMission,
  });
  return { porteur, alternante, candidat, mission };
}

describe("B1 — un document se lit comme sa fiche parente", () => {
  // Les pièces RH (Q3b) suivent le dossier RH : `competences.test.ts`.
  for (const { valeur: type } of TYPES_DOCUMENT_DEPOSABLES) {
    it(`${type} : refusé sur la fiche, refusé sur la pièce — et indiscernable d'une pièce inexistante`, async () => {
      const { porteur, alternante, candidat, mission } = await situation();
      const pieceDeLaPersonne = await piece(candidat.id, type);
      const pieceDeLaMission = await piece(candidat.id, type, mission.id);

      // La fiche est refusée à l'Alternante…
      attendreEchec(await lireFicheCandidat(candidat.id, {}, contexteDUn(alternante)));

      // …donc ses pièces aussi, avec EXACTEMENT la réponse d'une adresse inventée.
      const inexistante = attendreEchec(await lireDocument("inexistant", contexteDUn(alternante)));
      for (const document of [pieceDeLaPersonne, pieceDeLaMission]) {
        const refus = attendreEchec(await lireDocument(document.id, contexteDUn(alternante)));
        expect(refus.code).toBe("INTROUVABLE");
        expect(refus.message).toBe(inexistante.message);
      }

      // Le témoin : celui qui suit le dossier les lit, le fichier existe bien.
      for (const document of [pieceDeLaPersonne, pieceDeLaMission]) {
        const lu = attendreReussite(await lireDocument(document.id, contexteDUn(porteur)));
        expect(new TextDecoder().decode(lu.contenu)).toBe(`%PDF-1.7 ${type}`);
      }
    });
  }

  it("une pièce de MISSION suit la mission, même quand la personne redevient disponible", async () => {
    const { porteur, alternante, candidat, mission } = await situation("TERMINEE");
    const cv = await piece(candidat.id, "CV");
    const ordre = await piece(candidat.id, "ORDRE_MISSION", mission.id);

    // Mission terminée : la personne revient au vivier commun, son CV aussi…
    attendreReussite(await lireDocument(cv.id, contexteDUn(alternante)));
    // …mais l'ordre de mission porte le client et le prix de l'affaire.
    expect(attendreEchec(await lireDocument(ordre.id, contexteDUn(alternante))).code).toBe("INTROUVABLE");
    attendreReussite(await lireDocument(ordre.id, contexteDUn(porteur)));

    // La fiche ne montre que ce qui s'ouvre : un lien affiché est un lien qui marche.
    const vueAlternante = attendreReussite(await lireFicheCandidat(candidat.id, {}, contexteDUn(alternante)));
    expect(vueAlternante.documents.map((d) => d.id)).toEqual([cv.id]);
    const vuePorteur = attendreReussite(await lireFicheCandidat(candidat.id, {}, contexteDUn(porteur)));
    expect(vuePorteur.documents.map((d) => d.id).sort()).toEqual([cv.id, ordre.id].sort());
  });

  it("le contrat et le titre de séjour laissent une ligne par téléchargement ; le CV, aucune", async () => {
    const { porteur, candidat } = await situation();
    expect([...TYPES_TELECHARGEMENT_TRACE].sort()).toEqual(["BILAN_SIGNE", "CONTRAT", "ENTRETIEN_PARCOURS_SIGNE", "TITRE_SEJOUR"]);

    const titre = await piece(candidat.id, "TITRE_SEJOUR");
    const contrat = await piece(candidat.id, "CONTRAT");
    const cv = await piece(candidat.id, "CV");

    for (const document of [titre, titre, contrat, cv]) {
      attendreReussite(await lireDocument(document.id, contexteDUn(porteur)));
    }

    const lignes = await db.journalModification.findMany({
      where: { objet: "DOCUMENT", action: "TELECHARGEMENT", objetId: { in: [titre.id, contrat.id, cv.id] } },
    });
    expect(lignes.filter((l) => l.objetId === titre.id)).toHaveLength(2);
    expect(lignes.filter((l) => l.objetId === contrat.id)).toHaveLength(1);
    expect(lignes.filter((l) => l.objetId === cv.id)).toHaveLength(0);
    expect(lignes.every((l) => l.auteurId === porteur.id)).toBe(true);
  });

  it("un refus ne laisse pas de ligne : rien n'est sorti", async () => {
    const { alternante, candidat } = await situation();
    const titre = await piece(candidat.id, "TITRE_SEJOUR");
    attendreEchec(await lireDocument(titre.id, contexteDUn(alternante)));
    expect(
      await db.journalModification.count({ where: { objetId: titre.id, action: "TELECHARGEMENT" } }),
    ).toBe(0);
  });

  it("en « voir comme », la ligne porte le nom de celui qui regarde vraiment", async () => {
    const { porteur, candidat } = await situation();
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER", { prenom: "Louis" });
    const titre = await piece(candidat.id, "TITRE_SEJOUR");

    const regardeCommePorteur = contexteDUn(porteur, {
      observateur: { traceId: "trace", utilisateurId: fondateur.id, prenom: "Louis", nom: "Martin", depuisLe: new Date() },
    });
    attendreReussite(await lireDocument(titre.id, regardeCommePorteur));

    const ligne = await db.journalModification.findFirstOrThrow({
      where: { objetId: titre.id, action: "TELECHARGEMENT" },
    });
    expect(ligne.auteurId).toBe(fondateur.id);
  });
});
