/**
 * Le dossier de compétences (décisions de Louis du 02/12/2026, guide
 * `GUIDE_EXTRACTION.md`) : ne rien perdre, ne rien inventer ; l'ordre
 * chronologique ne change jamais, orienter vers un besoin ne fait que
 * remonter des lignes ; le trigramme remplace le nom, et un nom ou une
 * coordonnée resté dans le texte fait refuser ; la barre décorative n'est
 * jamais clonée ; EXPÉRIENCE ne saute de page que si la page 1 est pleine.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import PizZip from "pizzip";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  brouillonDuDossier,
  formationTientEnPage1,
  fuitesDIdentite,
  lireFormations,
  lireLangue,
  nomFichierDossier,
  orienterVersBesoin,
  recollerLignes,
  type Dossier,
} from "@/lib/dossier-competences";
import { analyserModeleDossier, construireDossier } from "@/lib/documents/dossier-docx";
import { texteDuDocx } from "@/lib/documents/docx";
import { deposerDocument } from "@/lib/services/documents";
import { deposerVersionModele } from "@/lib/services/documents-mission";
import { genererDossierCompetences, preparerDossierCompetences } from "@/lib/services/dossier-competences";
import { CV_CAMILLE_FERRAND } from "../cv/cv-dossier";
import { docxAvecTexte } from "../cv/fabriquer-cv";
import { attendreEchec, attendreReussite, contexteDUn, creerCandidatEnBase, creerUtilisateur } from "../outils";

const MAINTENANT = new Date("2026-12-03T10:00:00");
const CANDIDAT = { prenom: "Camille", nom: "Ferrand", titre: null, competences: null, anneesExperience: null };
const TEXTE = CV_CAMILLE_FERRAND.join("\n");

function modele(societe: "mistral" | "consulting"): Uint8Array {
  return new Uint8Array(readFileSync(path.join(process.cwd(), "modeles/dossier-competences", `${societe}-dossier-competences.docx`)));
}

const xmlDe = (contenu: Uint8Array) => new PizZip(contenu).file("word/document.xml")!.asText();
const compter = (texte: string, motif: RegExp) => (texte.match(motif) ?? []).length;

describe("le brouillon, lu dans le CV", () => {
  const dossier = brouillonDuDossier(TEXTE, CANDIDAT, MAINTENANT);

  it("anonyme : le trigramme, ni nom, ni email, ni téléphone", () => {
    expect(dossier.trigramme).toBe("C_FE");
    expect(fuitesDIdentite(dossier, { nom: "Ferrand", email: "camille.ferrand@exemple.test", telephone: "06 98 11 22 33" })).toEqual([]);
  });

  it("ne perd rien : chaque puce du CV est une mission, la phrase coupée est recollée", () => {
    const missions = dossier.experiences.flatMap((e) => e.missions);
    expect(missions).toContain("Conception des pipelines d'ingestion sous Airflow pour les ventes et les stocks.");
    for (const ligne of ["Modélisation dbt des tables de pilotage.", "Mise en place de la supervision des traitements.", "Requêtes SQL d'audit sur l'entrepôt Oracle."]) {
      expect(missions).toContain(ligne);
    }
    expect(dossier.experiences[0].contexte).toBe("refonte de la plateforme de données du groupe.");
    expect(dossier.experiences[0].environnement).toBe("GCP, BigQuery, Airflow, dbt");
  });

  it("chronologique, entreprises en majuscules, périodes en clair", () => {
    expect(dossier.experiences.map((e) => e.periode)).toEqual(["Depuis Mars 2022", "Janvier 2019 – Février 2022"]);
    expect(dossier.experiences[0].entreprise).toBe("FROMAGERIES IMAGINAIRES");
  });

  it("compétences par famille, et ce que le référentiel ne connaît pas reste", () => {
    expect(dossier.competences.some((ligne) => ligne.startsWith("Langages : ") && ligne.includes("Python"))).toBe(true);
    expect(dossier.competences.join(" ")).toContain("Looker Studio");
  });

  it("langues et formations : rien d'inventé, le niveau absent reste vide", () => {
    expect(dossier.langues).toEqual([
      { langue: "Anglais", niveau: "courant (C1)" },
      { langue: "Espagnol", niveau: null },
    ]);
    expect(lireLangue("Allemand (B2)")).toEqual({ langue: "Allemand", niveau: "B2" });
    expect(dossier.formations).toEqual([{ annee: "2018", diplome: "Master Informatique décisionnelle", etablissement: "Université Fictive de Lyon" }]);
    expect(lireFormations(["Université Fictive", "Master, Informatique · (2015 - 2017)"])).toEqual([
      { annee: "2017", diplome: "Master, Informatique", etablissement: "Université Fictive" },
    ]);
  });

  it("une sous-liste reste une puce par élément ; une suite de phrase se recolle", () => {
    expect(recollerLignes(["• Pipelines permettant :", "- l'ingestion,", "- la transformation"])).toEqual(["Pipelines permettant :", "l'ingestion,", "la transformation"]);
    expect(recollerLignes(["• Analyse des besoins", "et rédaction des spécifications."])).toEqual(["Analyse des besoins et rédaction des spécifications."]);
  });
});

describe("orienter vers un besoin", () => {
  const dossier = brouillonDuDossier(TEXTE, CANDIDAT, MAINTENANT);
  const oriente = orienterVersBesoin(dossier, "Data engineer Power BI\nSupervision des traitements");

  it("ne change que l'ordre : mêmes lignes, mêmes expériences, même chronologie", () => {
    expect(oriente.experiences.map((e) => e.periode)).toEqual(dossier.experiences.map((e) => e.periode));
    expect([...oriente.competences].sort()).toEqual([...dossier.competences].sort());
    oriente.experiences.forEach((e, i) => expect([...e.missions].sort()).toEqual([...dossier.experiences[i].missions].sort()));
  });

  it("remonte ce qui cite le besoin", () => {
    expect(oriente.experiences[0].missions[0]).toBe("Mise en place de la supervision des traitements.");
  });
});

describe("l'anonymat et la mise en page", () => {
  it("un nom resté dans une mission est trouvé", () => {
    const dossier = brouillonDuDossier(TEXTE, CANDIDAT, MAINTENANT);
    dossier.experiences[1].missions.push("Contact : Camille Ferrand");
    expect(fuitesDIdentite(dossier, { nom: "Ferrand", email: null, telephone: null })).toEqual(["l'expérience DÉVELOPPEUSE BI"]);
  });

  it("EXPÉRIENCE en page 2 seulement si la page 1 est pleine", () => {
    expect(formationTientEnPage1(["Python, SQL"], [{}], [{}])).toBe(true);
    expect(formationTientEnPage1(Array.from({ length: 12 }, () => "x".repeat(200)), [{}, {}, {}], [{}, {}, {}, {}])).toBe(false);
  });

  it("le nom du fichier porte le trigramme, jamais le nom", () => {
    expect(nomFichierDossier("Data Engineer / GCP", "C_FE")).toBe("Vectio dossier Data Engineer GCP C_FE.docx");
  });
});

describe("le modèle Word", () => {
  const dossier: Dossier = brouillonDuDossier(TEXTE, CANDIDAT, MAINTENANT);
  const pied = { bm_nom: "Sacha Martin", bm_telephone: "06 11 22 33 44", bm_email: "sacha@exemple.test" };

  it("les deux modèles livrés conviennent ; Consulting n'a pas de LANGUES, et c'est dit", () => {
    expect(analyserModeleDossier(modele("mistral"))).toEqual({ manques: [], signalements: [] });
    const consulting = analyserModeleDossier(modele("consulting"));
    expect(consulting.manques).toEqual([]);
    expect(consulting.signalements.join(" ")).toContain("LANGUES");
  });

  for (const societe of ["mistral", "consulting"] as const) {
    it(`${societe} : tout le dossier, la barre décorative une fois par rubrique, le BM en pied de page`, () => {
      const source = modele(societe);
      const sortie = construireDossier(source, dossier, pied);
      const texte = texteDuDocx(sortie);
      expect(texte).toContain("C_FE");
      expect(texte).not.toMatch(/Ferrand|X_XX|Mission\n|Période — ENTREPRISE/);
      for (const mission of dossier.experiences.flatMap((e) => e.missions)) expect(texte).toContain(mission);
      expect(texte).toContain("Environnement technique : GCP, BigQuery, Airflow, dbt");
      // Autant de dessins qu'avant : la barre n'est jamais clonée.
      expect(compter(xmlDe(sortie), /<w:drawing>/g)).toBe(compter(xmlDe(source), /<w:drawing>/g));
      expect(compter(xmlDe(sortie), /<w:pageBreakBefore\/>/g)).toBe(1);
      const pieds = Object.keys(new PizZip(sortie).files).filter((nom) => /word\/footer\d*\.xml/.test(nom));
      const textePied = pieds.map((nom) => new PizZip(sortie).file(nom)!.asText()).join("");
      expect(textePied).toContain("Sacha Martin");
      expect(textePied).toContain("06 11 22 33 44 / sacha@exemple.test");
    });
  }

  it("une accolade du CV est du texte, pas un champ", () => {
    const avecAccolade = { ...dossier, competences: ["Templates {{ jinja }}"] };
    expect(texteDuDocx(construireDossier(modele("mistral"), avecAccolade, pied))).toContain("Templates {{ jinja }}");
  });
});

describe("le service", () => {
  async function scene() {
    const code = `s${String(Date.now()).slice(-9)}${Math.floor(Math.random() * 1000)}`;
    await db.societe.create({ data: { code, nom: `VECTIO ${code.toUpperCase()}` } });
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    const bm = await creerUtilisateur("MANAGER");
    const candidat = await creerCandidatEnBase({ prenom: "Camille", nom: "Ferrand", proprietaireId: bm.id });
    const cv = await docxAvecTexte(CV_CAMILLE_FERRAND);
    attendreReussite(await deposerDocument({ candidatId: candidat.id, type: "CV" }, { nom: "cv.docx", tailleOctets: cv.byteLength, contenu: cv }, contexteDUn(bm)));
    return { code, fondateur, bm, candidat };
  }

  it("prépare depuis le CV de la fiche, puis génère dans le dossier du candidat, sous trigramme", async () => {
    const { code, fondateur, bm, candidat } = await scene();
    const preparation = attendreReussite(await preparerDossierCompetences({ candidatId: candidat.id }, contexteDUn(bm), MAINTENANT));
    expect(preparation.dossier.trigramme).toBe("C_FE");
    expect(preparation.ceQueLeCrmNeFaitPas.length).toBeGreaterThan(0);

    const demande = { candidatId: candidat.id, entite: code, intitule: "Data Engineer", dossier: preparation.dossier };
    expect(attendreEchec(await genererDossierCompetences(demande, contexteDUn(bm))).message).toContain("Aucun modèle");

    attendreReussite(
      await deposerVersionModele({ type: "DOSSIER_COMPETENCES", entite: code }, { nom: "m.docx", tailleOctets: modele("mistral").byteLength, contenu: modele("mistral") }, contexteDUn(fondateur)),
    );
    // L'écran ne décide pas du trigramme.
    const { document } = attendreReussite(await genererDossierCompetences({ ...demande, dossier: { ...preparation.dossier, trigramme: "Camille" } }, contexteDUn(bm)));
    expect(document.type).toBe("DOSSIER_COMPETENCES");
    expect(document.nomFichier).toBe("Vectio dossier Data Engineer C_FE.docx");
    expect(document.modeleVersionId).not.toBeNull();
    expect(document.candidatId).toBe(candidat.id);
  });

  it("refuse un nom resté dans le texte, et un CV absent se dit", async () => {
    const { code, fondateur, bm, candidat } = await scene();
    attendreReussite(
      await deposerVersionModele({ type: "DOSSIER_COMPETENCES", entite: code }, { nom: "m.docx", tailleOctets: modele("mistral").byteLength, contenu: modele("mistral") }, contexteDUn(fondateur)),
    );
    const preparation = attendreReussite(await preparerDossierCompetences({ candidatId: candidat.id }, contexteDUn(bm), MAINTENANT));
    const fuite = { ...preparation.dossier, poste: "Data Engineer — Camille FERRAND" };
    expect(attendreEchec(await genererDossierCompetences({ candidatId: candidat.id, entite: code, intitule: "Data", dossier: fuite }, contexteDUn(bm))).message).toContain("trigramme");

    const sansCv = await creerCandidatEnBase({ prenom: "Noé", nom: "Sans", proprietaireId: bm.id });
    expect(attendreEchec(await preparerDossierCompetences({ candidatId: sansCv.id }, contexteDUn(bm), MAINTENANT)).message).toContain("Aucun CV");
  });

  it("un modèle de dossier sans ses lignes d'exemple est refusé au dépôt", async () => {
    const { code, fondateur } = await scene();
    const zip = new PizZip(modele("mistral"));
    zip.file("word/document.xml", zip.file("word/document.xml")!.asText().replace(/>FORMATION</, ">PARCOURS<"));
    const abime = zip.generate({ type: "uint8array" });
    const refus = attendreEchec(await deposerVersionModele({ type: "DOSSIER_COMPETENCES", entite: code }, { nom: "m.docx", tailleOctets: abime.byteLength, contenu: abime }, contexteDUn(fondateur)));
    expect(refus.message).toContain("FORMATION");
  });
});
