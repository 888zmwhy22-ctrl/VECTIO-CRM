/**
 * Décision de Louis du 04/12/2026 (point I2 non tranché, option C) : le
 * générateur de dossiers de compétences est ÉTEINT en recette comme en
 * production ; les dossiers se font par son agent, sur son Mac, puis se
 * DÉPOSENT À LA MAIN sur la fiche candidat. Ce test tient la seconde moitié :
 * le dépôt ordinaire d'une pièce « Dossier de compétences » ne dépend pas de
 * l'interrupteur, se range comme les autres pièces et se voit sur la fiche.
 */

import { describe, expect, it } from "vitest";
import { fonctionActive } from "@/lib/interrupteurs";
import { TYPES_DOCUMENT_DEPOSABLES } from "@/lib/referentiels";
import { lireFicheCandidat } from "@/lib/services/candidats";
import { deposerDocument } from "@/lib/services/documents";
import { genererDossierCompetences } from "@/lib/services/dossier-competences";
import { docxAvecTexte, pdfAvecTexte } from "../cv/fabriquer-cv";
import { attendreReussite, contexteDUn, creerCandidatEnBase, creerUtilisateur } from "../outils";

describe("le dossier de compétences, déposé à la main", () => {
  it("le générateur est éteint en recette et en production", () => {
    expect(fonctionActive("DOSSIER_COMPETENCES", { ENVIRONNEMENT: "recette" })).toBe(false);
    expect(fonctionActive("DOSSIER_COMPETENCES", { ENVIRONNEMENT: "prod" })).toBe(false);
  });

  it("« Dossier de compétences » est une pièce du dépôt ordinaire", () => {
    expect(TYPES_DOCUMENT_DEPOSABLES.map((type) => type.valeur)).toContain("DOSSIER_COMPETENCES");
  });

  it("un .docx et un PDF se déposent, se rangent sous la fiche et s'affichent avec les autres pièces", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const candidat = await creerCandidatEnBase({ prenom: "Jeanne", nom: "Dossier", proprietaireId: bm.id });
    const docx = await docxAvecTexte(["Dossier de compétences", "J_DO — Chef de projet"]);
    const pdf = pdfAvecTexte(["Dossier de compétences", "J_DO — Chef de projet"]);

    const enWord = attendreReussite(
      await deposerDocument(
        { candidatId: candidat.id, type: "DOSSIER_COMPETENCES" },
        { nom: "Vectio dossier Chef de projet J_DO.docx", tailleOctets: docx.byteLength, contenu: docx },
        contexteDUn(bm),
      ),
    );
    const enPdf = attendreReussite(
      await deposerDocument(
        { candidatId: candidat.id, type: "DOSSIER_COMPETENCES" },
        { nom: "Vectio dossier Chef de projet J_DO.pdf", tailleOctets: pdf.byteLength, contenu: pdf },
        contexteDUn(bm),
      ),
    );

    // Rangés comme toute pièce déposée : sous la référence du candidat, pas
    // comme un document généré.
    for (const document of [enWord, enPdf]) {
      expect(document.type).toBe("DOSSIER_COMPETENCES");
      expect(document.modeleVersionId).toBeNull();
      expect(document.cheminClassement).toBeTruthy();
    }

    const fiche = attendreReussite(await lireFicheCandidat(candidat.id, {}, contexteDUn(bm)));
    const ids = fiche.documents.filter((document) => document.type === "DOSSIER_COMPETENCES").map((document) => document.id);
    expect(ids).toEqual(expect.arrayContaining([enWord.id, enPdf.id]));
  });

  it("sur le poste, rien ne change : le générateur reste allumé pour les tests", async () => {
    // Éteint par l'environnement de livraison seulement : le code reste.
    expect(fonctionActive("DOSSIER_COMPETENCES", {})).toBe(true);
    expect(typeof genererDossierCompetences).toBe("function");
  });
});
