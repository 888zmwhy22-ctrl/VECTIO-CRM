/**
 * Correctif du 08/12/2026 (recette, CV de O_EL) : « Générer le dossier »
 * refusait un champ produit par Claude. Quel champ, on ne peut plus le dire —
 * ni le refus ni la sortie de Claude ne sont gardés (règle 23). Ce test prouve
 * donc la propriété elle-même : QUOI QUE CLAUDE RENDE dans son schéma, le
 * chemin de l'écran — conversion, limites, aller-retour de l'éditeur — produit
 * un dossier que la génération accepte, sans rien mélanger d'un champ à
 * l'autre.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  ajusterAuxLimites,
  formationsEnTexte,
  languesEnTexte,
  lireFormationsEditees,
  lireLanguesEditees,
  type Dossier,
} from "@/lib/dossier-competences";
import { dossierDepuisClaude, intituleDuDossier, type DossierIa } from "@/lib/ia/dossier";
import { schemaGeneration } from "@/lib/services/dossier-competences";

/** Des textes qui cherchent la faille : séparateurs de l'éditeur, blancs, longueurs extrêmes. */
const morceau = fc.constantFrom("a", "É", " ", ",", "|", "\n", "\t", "2015 - 2018", "Anglais (lu, écrit)", "C++", "  ", "é", "🙂", "…");
const texte = fc.oneof(
  { weight: 4, arbitrary: fc.array(morceau, { maxLength: 30 }).map((m) => m.join("")) },
  { weight: 1, arbitrary: fc.string({ maxLength: 200 }) },
  { weight: 1, arbitrary: fc.integer({ min: 0, max: 6000 }).map((n) => "x".repeat(n)) },
);
const facultatif = fc.option(texte, { nil: null });

const sortieClaude: fc.Arbitrary<DossierIa> = fc.record({
  intitule: texte,
  poste: texte,
  anneesExperience: facultatif,
  competences: fc.array(texte, { maxLength: 12 }),
  langues: fc.array(fc.record({ langue: texte, niveau: facultatif, niveauEstime: fc.boolean() }), { maxLength: 5 }),
  formations: fc.array(fc.record({ annee: facultatif, diplome: texte, etablissement: facultatif }), { maxLength: 5 }),
  experiences: fc.array(
    fc.record({ periode: texte, entreprise: texte, titre: texte, contexte: facultatif, missions: fc.array(texte, { maxLength: 8 }) }),
    { maxLength: 5 },
  ),
  pitch: texte,
  remarques: fc.array(texte, { maxLength: 3 }),
});

/** Exactement ce que fait l'écran : le brouillon, puis ce que l'éditeur renvoie sans qu'on y touche. */
function cheminDeLEcran(ia: DossierIa, titreBesoin: string | null) {
  const { dossier } = ajusterAuxLimites(dossierDepuisClaude(ia, "O_EL"));
  const renvoye: Omit<Dossier, "trigramme"> = {
    poste: dossier.poste,
    anneesExperience: dossier.anneesExperience,
    competences: dossier.competences.map((c) => c.trim()).filter(Boolean),
    langues: lireLanguesEditees(languesEnTexte(dossier)),
    formations: lireFormationsEditees(formationsEnTexte(dossier)),
    experiences: dossier.experiences.map((e) => ({ ...e, missions: e.missions.map((m) => m.trim()).filter(Boolean) })),
  };
  return { dossier, renvoye, intitule: intituleDuDossier(titreBesoin, ia.intitule, dossier.poste) };
}

describe("ce que Claude rend passe toujours la génération", () => {
  it("quelle que soit la sortie, au premier clic sur « Générer »", () => {
    fc.assert(
      fc.property(sortieClaude, fc.option(texte, { nil: null }), (ia, titreBesoin) => {
        const { renvoye, intitule } = cheminDeLEcran(ia, titreBesoin);
        const analyse = schemaGeneration.safeParse({ candidatId: "c", entite: "MISTRAL", intitule, dossier: renvoye });
        if (!analyse.success) throw new Error(JSON.stringify(analyse.error.issues.map((i) => i.path.join("."))));
      }),
      { numRuns: 3000 },
    );
  });

  it("l'aller-retour de l'éditeur ne mélange rien : une langue reste une langue, une année une année", () => {
    fc.assert(
      fc.property(sortieClaude, (ia) => {
        const { dossier, renvoye } = cheminDeLEcran(ia, null);
        expect(renvoye.langues).toEqual(dossier.langues);
        expect(renvoye.formations).toEqual(dossier.formations);
      }),
      { numRuns: 2000 },
    );
  });

  it("les cas vus ou plausibles en recette", () => {
    const ia: DossierIa = {
      intitule: "Data Engineer",
      poste: "Data Engineer",
      anneesExperience: "8 ans d'expérience",
      competences: ["Python, SQL"],
      langues: [{ langue: "Anglais (lu, écrit, parlé)", niveau: "Courant, TOEIC 950", niveauEstime: false }],
      formations: [{ annee: "Depuis 2023", diplome: "Master | Big Data\nOption IA", etablissement: "Université\nParis" }],
      experiences: [],
      pitch: "",
      remarques: [],
    };
    const titreLong = "Data Engineer senior GCP / BigQuery / dbt pour la refonte de la plateforme de données du client — mission longue";
    const { dossier, renvoye, intitule } = cheminDeLEcran(ia, titreLong);
    expect(dossier.formations[0]).toEqual({ annee: "Depuis 2023", diplome: "Master / Big Data Option IA", etablissement: "Université Paris" });
    expect(dossier.langues[0]).toEqual({ langue: "Anglais (lu / écrit / parlé)", niveau: "Courant, TOEIC 950" });
    expect(schemaGeneration.safeParse({ candidatId: "c", entite: "MISTRAL", intitule, dossier: renvoye }).success).toBe(true);
  });
});
