/**
 * Lot « Pré-remplissage » : la lecture d'un export LinkedIn et des
 * expériences d'un CV classique. Fonctions pures : aucune base.
 */

import { describe, expect, it } from "vitest";
import { analyserExportLinkedin, estExportLinkedin } from "@/lib/cv/linkedin";
import { experiencesDuCv } from "@/lib/cv/experiences";
import { lirePeriode, lireDuree } from "@/lib/cv/periodes-cv";
import { lireProfil, typePieceDuProfil } from "@/lib/cv/profil";
import { CV_CLASSIQUE, EXPORT_LINKEDIN_EN, EXPORT_LINKEDIN_FR } from "./profils-linkedin";

const LE_2_DECEMBRE = new Date(2026, 11, 2, 10, 0);
const texte = (lignes: string[]) => lignes.join("\n");

describe("un export PDF LinkedIn", () => {
  it.each([
    ["français", EXPORT_LINKEDIN_FR],
    ["anglais", EXPORT_LINKEDIN_EN],
  ])("se reconnaît et se lit en %s", (_langue, lignes) => {
    expect(estExportLinkedin(texte(lignes))).toBe(true);
    const profil = analyserExportLinkedin(texte(lignes), LE_2_DECEMBRE);

    expect(profil).toMatchObject({
      prenom: "Camille",
      nom: "Renard-Lefort",
      // L'adresse coupée par la largeur de la colonne est recollée.
      email: "camille.renard-lefort@exemple-conseil.test",
      linkedinUrl: "https://www.linkedin.com/in/camille-renard-lefort-7b2c91",
      // Un titre sur deux lignes reste un seul titre ; le lieu est la ligne d'après.
      titre: "Lead Data Engineer chez Orbis Énergie | Spark, Azure, Python",
      localisation: "Lyon, Auvergne-Rhône-Alpes, France",
      // Les compétences s'arrêtent à la rubrique suivante (« Languages »).
      competences: ["Data Engineering", "Apache Spark", "Python"],
    });
  });

  it.each([
    ["français", EXPORT_LINKEDIN_FR],
    ["anglais", EXPORT_LINKEDIN_EN],
  ])("rend chaque poste, y compris ceux REGROUPÉS sous une entreprise (%s)", (_langue, lignes) => {
    const { experiences } = analyserExportLinkedin(texte(lignes), LE_2_DECEMBRE);

    expect(experiences.map((e) => [e.entreprise, e.role, e.debut, e.fin])).toEqual([
      ["Orbis Énergie", "Lead Data Engineer", "2024-03", null],
      // Le groupe « Banque Méridienne · 3 ans 4 mois » : les postes suivants
      // ne répètent pas l'entreprise — même après un pied de page.
      ["Banque Méridienne", "Data Engineer Senior", "2023-01", "2024-02"],
      ["Banque Méridienne", "Data Engineer", "2021-04", "2022-12"],
      ["Banque Méridienne", "Data Engineer Junior", "2020-11", "2021-03"],
      // Commencé AVANT le groupe : une autre entreprise, pas un quatrième poste.
      ["Atelier Numérique", "Développeuse Python (stage)", "2016-02", "2016-07"],
    ]);
    expect(experiences.every((e) => e.aVerifier === false)).toBe(true);
    expect(experiences[0].enCours).toBe(true);
  });

  it("le profil commun : le poste actuel, la ville, l'ancienneté, les compétences déclarées d'abord", () => {
    const profil = lireProfil(texte(EXPORT_LINKEDIN_FR), LE_2_DECEMBRE);

    expect(profil.origine).toBe("LINKEDIN");
    expect(profil.posteActuel).toEqual({ entreprise: "Orbis Énergie", role: "Lead Data Engineer" });
    expect(profil.champs.localisation).toBe("Lyon");
    // Février 2016 → décembre 2026 : dix ans pleins.
    expect(profil.champs.anneesExperience).toBe(10);
    expect(profil.champs.competences.slice(0, 3)).toEqual(["Data Engineering", "Apache Spark", "Python"]);
    // Le résumé n'est pas pris pour un nom, ni la rubrique des compétences.
    expect(profil.champs.prenom).toBe("Camille");
  });

  it("un CV qui CITE son profil LinkedIn n'est pas un export", () => {
    expect(estExportLinkedin(texte(CV_CLASSIQUE))).toBe(false);
    expect(estExportLinkedin("Julien Marchetti\nlinkedin.com/in/julien-marchetti\nExpérience\n2020 - 2022")).toBe(false);
  });
});

describe("les expériences d'un CV classique", () => {
  it("se lisent autour des périodes, et sont toutes « à vérifier »", () => {
    const experiences = experiencesDuCv(texte(CV_CLASSIQUE));

    expect(experiences.map((e) => [e.entreprise, e.role, e.debut, e.fin, e.enCours])).toEqual([
      ["Assurances du Rhône", "Chef de projet MOA", "2021-03", null, true],
      ["Cabinet Alpin Conseil", "Consultant fonctionnel", "2017-01", "2021-12", false],
    ]);
    expect(experiences.every((e) => e.aVerifier)).toBe(true);
  });

  it("la formation n'est pas une expérience, et une ligne sans entreprise n'est pas proposée", () => {
    const experiences = experiencesDuCv(
      texte(["Master Data – Université fictive – 2015 - 2017", "2018 - 2020", "Data Engineer chez Société Fictive, 2020 - 2022"]),
    );
    expect(experiences.map((e) => e.entreprise)).toEqual(["Société Fictive"]);
  });

  it("le profil commun d'un CV : origine CV, le poste en cours", () => {
    const profil = lireProfil(texte(CV_CLASSIQUE), LE_2_DECEMBRE);
    expect(profil.origine).toBe("CV");
    expect(profil.champs).toMatchObject({ prenom: "Julien", nom: "Marchetti", localisation: "Lyon" });
    expect(profil.posteActuel).toEqual({ entreprise: "Assurances du Rhône", role: "Chef de projet MOA" });
  });
});

describe("les périodes", () => {
  it("lit les écritures courantes, en français et en anglais", () => {
    expect(lirePeriode("septembre 2026 - Present")).toMatchObject({ debut: { annee: 2026, mois: 9 }, fin: null, enCours: true });
    expect(lirePeriode("April 2025 - July 2026")).toMatchObject({ debut: { annee: 2025, mois: 4 }, fin: { annee: 2026, mois: 7 } });
    expect(lirePeriode("03/2021 – aujourd'hui")).toMatchObject({ debut: { annee: 2021, mois: 3 }, enCours: true });
    expect(lirePeriode("de 2017 à 2019")).toMatchObject({ debut: { annee: 2017, mois: 1 }, fin: { annee: 2019, mois: 12 } });
    expect(lirePeriode("Depuis mars 2022")).toMatchObject({ debut: { annee: 2022, mois: 3 }, enCours: true });
  });

  it("refuse ce qui n'est pas une période : une année seule, une fin avant le début", () => {
    expect(lirePeriode("Certification obtenue en 2019")).toBeNull();
    expect(lirePeriode("2021 - 2019")).toBeNull();
    expect(lirePeriode("13/2020 - 2021")).toBeNull();
  });

  it("lit une durée LinkedIn seule sur sa ligne", () => {
    expect(lireDuree("2 ans 8 mois")).toBe(32);
    expect(lireDuree("1 year")).toBe(12);
    expect(lireDuree("10 months")).toBe(10);
    expect(lireDuree("Sales Account Manager")).toBeNull();
  });
});

describe("où se range le fichier d'un candidat (décision du 02/12/2026)", () => {
  it("un export LinkedIn devient le CV s'il n'y en a pas, sinon une pièce « Profil LinkedIn »", () => {
    expect(typePieceDuProfil("LINKEDIN", false)).toBe("CV");
    expect(typePieceDuProfil("LINKEDIN", true)).toBe("PROFIL_LINKEDIN");
    expect(typePieceDuProfil("CV", true)).toBe("CV");
  });
});
