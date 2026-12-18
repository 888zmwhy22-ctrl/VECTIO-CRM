/**
 * Le nom d'un candidat lu dans le nom du fichier de son CV (18/12/2026) :
 * convention « NOM(S) Prénom.ext », mots parasites retirés, un intitulé de
 * poste n'est pas un nom. Fonctions pures.
 */
import { describe, expect, it } from "vitest";
import { nomDuFichier, nomsConcordent, variantesDuNomDeFichier } from "@/lib/cv/nom-du-fichier";

describe("nomDuFichier", () => {
  it.each([
    ["DUPONT Jean.pdf", "Jean", "Dupont"],
    ["dupont jean.pdf", "Jean", "Dupont"],
    ["Jean DUPONT - CV 2024 v2.pdf", "Jean", "Dupont"],
    ["DE LA FONTAINE Jean-Pierre.docx", "Jean-Pierre", "De La Fontaine"],
    ["BEN SALAH Mohamed (1).pdf", "Mohamed", "Ben Salah"],
    ["CV_DURAND_Anne.pdf", "Anne", "Durand"],
    // macOS envoie les accents décomposés (NFD).
    ["Jose\u0301 GARCI\u0301A.pdf", "José", "García"],
  ])("« %s » → %s %s", (fichier, prenom, nom) => {
    expect(nomDuFichier(fichier)).toEqual({ prenom, nom });
  });

  it("le texte du CV oriente un nom de fichier sans majuscules, s'il porte les mêmes mots", () => {
    expect(nomDuFichier("CV_Zoé_Connue.pdf", { prenom: "Zoé", nom: "Connue" })).toEqual({ prenom: "Zoé", nom: "Connue" });
    expect(nomDuFichier("CV_Zoé_Connue.pdf", { prenom: "Centres", nom: "D'intérêt" })).toEqual({ prenom: "Connue", nom: "Zoé" });
  });

  it.each(["CV.pdf", "Ingénieur DevOps.pdf", "scan_0001.pdf", "a b c d e f.pdf"])("« %s » ne dit aucun nom", (fichier) => {
    expect(nomDuFichier(fichier)).toBeNull();
  });
});

describe("nomsConcordent", () => {
  it("un mot partagé suffit ; aucun mot partagé, c'est une mauvaise lecture", () => {
    expect(nomsConcordent({ prenom: "Jean-Pierre", nom: "Dupont" }, { prenom: "Jp", nom: "Dupont" })).toBe(true);
    expect(nomsConcordent({ prenom: "Centres", nom: "D'intérêt" }, { prenom: "Jean", nom: "Dupont" })).toBe(false);
    expect(nomsConcordent({ prenom: "jean", nom: "DUPONT" }, { prenom: "Jean", nom: "Dupont" })).toBe(true);
  });
});

it("variantesDuNomDeFichier : les écritures NFC et NFD d'un même nom", () => {
  const variantes = variantesDuNomDeFichier("Jose\u0301.pdf");
  expect(variantes).toContain("José.pdf");
  expect(variantes).toContain("Jose\u0301.pdf");
});
