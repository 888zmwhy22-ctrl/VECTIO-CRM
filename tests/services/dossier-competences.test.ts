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
import { describe, expect, it, vi } from "vitest";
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
  ajusterAuxLimites,
} from "@/lib/dossier-competences";
import { analyserModeleDossier, construireDossier } from "@/lib/documents/dossier-docx";
import { texteDuDocx } from "@/lib/documents/docx";
import { deposerDocument } from "@/lib/services/documents";
import { deposerVersionModele } from "@/lib/services/documents-mission";
import { genererDossierCompetences, preparerDossierCompetences } from "@/lib/services/dossier-competences";
import { CV_CAMILLE_FERRAND, CV_JULIEN_MARCHETTI, CV_SARAH_LEVEQUE } from "../cv/cv-dossier";
import { stockageDocuments } from "@/lib/documents/stockage";
import { dossierDepuisClaude, intituleDuDossier, type DossierIa } from "@/lib/ia/dossier";
import { formationsEnTexte, languesEnTexte, lireFormationsEditees, lireLanguesEditees } from "@/lib/dossier-competences";
import { writeFileSync } from "node:fs";
import { docxAvecTexte, pdfAvecTexte, pdfSansTexte } from "../cv/fabriquer-cv";
import { EXPORT_LINKEDIN_FR } from "../cv/profils-linkedin";
import { lireTexteCv } from "@/lib/cv/lecture";
import JSZip from "jszip";
import { attendreEchec, attendreReussite, contexteDUn, creerCandidatEnBase, creerUtilisateur, enProduction } from "../outils";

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

describe("toutes les expériences, quelle que soit la mise en page (recette du 04/12/2026)", () => {
  const SANS_FICHE = { ...CANDIDAT, titre: null, competences: null, anneesExperience: null };
  const resume = (lignes: string[]) =>
    brouillonDuDossier(lignes.join("\n"), SANS_FICHE, MAINTENANT).experiences.map((e) => [e.periode, e.entreprise, e.titre, e.missions.length]);

  const JULIEN = [
    ["Depuis Septembre 2021", "MUTUELLE IMAGINAIRE DE L'OUEST", "Chef de projet MOA", 2],
    ["Mars 2017 – Août 2021", "ASSURANCES FICTIVES SA", "Business Analyst", 2],
    // Une année seule reste une année : aucun mois inventé.
    ["2013 – 2017", "CABINET CONSEIL EXEMPLE", "Consultant junior", 2],
  ];
  const SARAH = [
    ["Depuis Janvier 2022", "TRANSPORTS FICTIFS DU RHÔNE", "Lead développeuse", 2],
    ["Juin 2018 – Décembre 2021", "ÉDITEUR LOGICIEL EXEMPLE", "Développeuse Java", 2],
    ["Février 2018 – Mai 2018", "START-UP IMAGINAIRE", "Stagiaire développement", 1],
  ];

  it("les dates seules sur leur ligne, l'en-tête au-dessous", () => {
    expect(resume(CV_JULIEN_MARCHETTI)).toEqual(JULIEN);
    const premiere = brouillonDuDossier(CV_JULIEN_MARCHETTI.join("\n"), SANS_FICHE, MAINTENANT).experiences[0];
    expect(premiere.contexte).toBe("Projet : refonte de l'espace adhérent.");
    expect(premiere.environnement).toBe("Jira, Confluence, Salesforce");
  });

  it("l'intitulé et l'entreprise au-dessus des dates, contrat et durée écartés", () => {
    expect(resume(CV_SARAH_LEVEQUE)).toEqual(SARAH);
  });

  it("en PDF comme en Word, et un Word aux retours à la ligne internes", async () => {
    for (const [cv, attendu] of [[CV_JULIEN_MARCHETTI, JULIEN], [CV_SARAH_LEVEQUE, SARAH]] as const) {
      // La fabrique de PDF écrit en WinAnsi : tirets longs et puces y deviennent « ? ».
      const pdf = await lireTexteCv(pdfAvecTexte(cv.map((l) => l.replace(/[—–]/g, "-").replace(/^• /, "- "))), ".pdf");
      expect(resume(pdf.texte.split("\n"))).toEqual(attendu);
      const word = await lireTexteCv(await docxAvecTexte([...cv]), ".docx");
      expect(resume(word.texte.split("\n"))).toEqual(attendu);
    }
    // Maj + Entrée dans Word : un seul paragraphe, des sauts de ligne. La
    // lecture brute les collait (« Lead développeuseTransports… »).
    const zip = await JSZip.loadAsync(await docxAvecTexte(["x"]));
    const echapper = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");
    const runs = CV_SARAH_LEVEQUE.map((l) => `<w:r><w:t xml:space="preserve">${echapper(l)}</w:t></w:r>`).join("<w:r><w:br/></w:r>");
    zip.file(
      "word/document.xml",
      `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p>${runs}</w:p></w:body></w:document>`,
    );
    const souple = await lireTexteCv(await zip.generateAsync({ type: "uint8array" }), ".docx");
    expect(resume(souple.texte.split("\n"))).toEqual(SARAH);
  });

  it("un CV en deux colonnes : l'intitulé égaré sous LANGUES devient le poste, pas une langue ; une formation datée en tête perd son tiret", () => {
    const lignes = [...CV_SARAH_LEVEQUE, "2012 — Master Informatique", "Université Fictive", "LANGUES", "Anglais : courant", "Développeuse Full Stack Java"];
    const dossier = brouillonDuDossier(lignes.join("\n"), SANS_FICHE, MAINTENANT);
    // La lecture du CV a déjà un intitulé (le poste actuel) : il prime.
    expect(dossier.poste).toBe("Lead développeuse");
    // Sans lui, l'intitulé égaré sert de poste.
    const sansIntitule = lignes.filter((l) => l !== "Lead développeuse");
    expect(brouillonDuDossier(sansIntitule.join("\n"), SANS_FICHE, MAINTENANT).poste).not.toBe("");
    expect(dossier.langues).toEqual([{ langue: "Anglais", niveau: "courant" }]);
    expect(dossier.formations.find((f) => f.annee === "2012")?.diplome).toBe("Master Informatique");
    // L'ancienneté collée à l'intitulé a son propre champ.
    expect(brouillonDuDossier(lignes.join("\n"), { ...SANS_FICHE, titre: "Chef de projet MOA — 12 ans d'expérience" }, MAINTENANT).poste).toBe("Chef de projet MOA");
    // L'intitulé saisi sur la fiche prime toujours.
    expect(brouillonDuDossier(lignes.join("\n"), { ...SANS_FICHE, titre: "Tech lead" }, MAINTENANT).poste).toBe("Tech lead");
  });

  it("un export LinkedIn garde sa lecture : toutes ses expériences", async () => {
    const lu = await lireTexteCv(pdfAvecTexte(EXPORT_LINKEDIN_FR), ".pdf");
    expect(resume(lu.texte.split("\n")).map(([periode, entreprise]) => `${periode} · ${entreprise}`)).toEqual([
      "Depuis Mars 2024 · ORBIS ÉNERGIE",
      "Janvier 2023 – Février 2024 · BANQUE MÉRIDIENNE",
      "Avril 2021 – Décembre 2022 · BANQUE MÉRIDIENNE",
      "Novembre 2020 – Mars 2021 · BANQUE MÉRIDIENNE",
      "Février 2016 – Juillet 2016 · ATELIER NUMÉRIQUE",
    ]);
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
    expect(fuitesDIdentite(dossier, { nom: "Ferrand", email: null, telephone: null })).toEqual(["l'expérience BANQUE FICTIVE DU CENTRE"]);
  });

  it("EXPÉRIENCE en page 2 seulement si la page 1 est pleine", () => {
    expect(formationTientEnPage1(["Python, SQL"], [{}], [{}])).toBe(true);
    expect(formationTientEnPage1(Array.from({ length: 12 }, () => "x".repeat(200)), [{}, {}, {}], [{}, {}, {}, {}])).toBe(false);
  });

  it("le nom du fichier : TRIGRAMME_BESOIN, majuscules, sans accent ni espace ; sans besoin, le trigramme seul", () => {
    expect(nomFichierDossier("L_DU", "DevOps")).toBe("L_DU_DEVOPS.docx");
    expect(nomFichierDossier("C_FE", "Développeur / Data Engineer")).toBe("C_FE_DEVELOPPEUR-DATA-ENGINEER.docx");
    expect(nomFichierDossier("C_FE", null)).toBe("C_FE.docx");
    // Jamais un nom, ni une espace, ni un accent.
    expect(nomFichierDossier("C_FE", "Ingénieur réseau sécurité très expérimenté et polyvalent")).not.toMatch(/[ éè]/);
    expect(nomFichierDossier("C_FE", "Ingénieur réseau sécurité très expérimenté et polyvalent").length).toBeLessThanOrEqual(
      "C_FE_".length + 30 + ".docx".length,
    );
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
    // Lot I : sans besoin, le trigramme seul ; l'intitulé de l'écran est ignoré.
    expect(document.nomFichier).toBe("C_FE.docx");
    expect(document.modeleVersionId).not.toBeNull();
    expect(document.candidatId).toBe(candidat.id);
  });

  it("correctif du 08/12 : ce qu'un brouillon contient passe la génération ; un refus nomme son champ", async () => {
    const { code, fondateur, bm, candidat } = await scene();
    attendreReussite(
      await deposerVersionModele({ type: "DOSSIER_COMPETENCES", entite: code }, { nom: "m.docx", tailleOctets: modele("mistral").byteLength, contenu: modele("mistral") }, contexteDUn(fondateur)),
    );
    const preparation = attendreReussite(await preparerDossierCompetences({ candidatId: candidat.id }, contexteDUn(bm), MAINTENANT));
    // Ce que Claude rend couramment : une année en période, une langue sans
    // niveau, un long contexte — tout ramené aux limites, puis généré.
    const brouillon = {
      ...preparation.dossier,
      langues: [{ langue: "Anglais", niveau: null }],
      formations: [{ annee: "2015 - 2018", diplome: "Master Big Data", etablissement: "Université de Lyon" }],
      experiences: [{ ...preparation.dossier.experiences[0], periode: "2022 - Présent", contexte: "Contexte. ".repeat(500) }],
    };
    const { dossier, coupes } = ajusterAuxLimites(brouillon);
    expect(coupes).toEqual(["Expérience 1, contexte : raccourci à 3000 caractères."]);
    attendreReussite(await genererDossierCompetences({ candidatId: candidat.id, entite: code, intitule: "Data Engineer", dossier }, contexteDUn(bm)));

    // Une saisie trop longue du BM est refusée, et le message NOMME le champ.
    const trop = { ...dossier, formations: [{ annee: "x".repeat(41), diplome: "Master", etablissement: null }] };
    const refus = attendreEchec(await genererDossierCompetences({ candidatId: candidat.id, entite: code, intitule: "Data", dossier: trop }, contexteDUn(bm)));
    expect(refus.erreurs).toHaveProperty(["dossier.formations.0.annee"]);
    expect(refus.message).toBe("Certains champs sont invalides : Formation 1 › Année (40 caractères au plus).");
  });

  it("lot H, trois CV : un brouillon de Claude aux valeurs qui faisaient refuser va jusqu'au Word, après l'éditeur", async () => {
    for (const [cvLignes, prenom, nom, trigramme] of [
      [CV_CAMILLE_FERRAND, "Camille", "Ferrand", "C_FE"],
      [CV_JULIEN_MARCHETTI, "Julien", "Marchetti", "J_MA"],
      [CV_SARAH_LEVEQUE, "Sarah", "Leveque", "S_LE"],
    ] as const) {
      const code = `s${String(Date.now()).slice(-9)}${Math.floor(Math.random() * 1000)}`;
      await db.societe.create({ data: { code, nom: `VECTIO ${code.toUpperCase()}` } });
      const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
      const bm = await creerUtilisateur("MANAGER");
      const candidat = await creerCandidatEnBase({ prenom, nom, proprietaireId: bm.id });
      const cv = await docxAvecTexte(cvLignes);
      attendreReussite(await deposerDocument({ candidatId: candidat.id, type: "CV" }, { nom: "cv.docx", tailleOctets: cv.byteLength, contenu: cv }, contexteDUn(bm)));
      attendreReussite(
        await deposerVersionModele({ type: "DOSSIER_COMPETENCES", entite: code }, { nom: "m.docx", tailleOctets: modele("mistral").byteLength, contenu: modele("mistral") }, contexteDUn(fondateur)),
      );
      const lu = attendreReussite(await preparerDossierCompetences({ candidatId: candidat.id }, contexteDUn(bm), MAINTENANT)).dossier;

      // Ce que Claude rend, sur le contenu du CV, avec chaque forme qui
      // dépassait une limite ou cassait l'aller-retour de l'éditeur.
      const ia: DossierIa = {
        intitule: "Data Engineer senior pour la refonte de la plateforme de données et de la supervision des traitements",
        poste: `${lu.poste ?? "Consultant"}\nsenior`,
        anneesExperience: "8 ans d'expérience",
        competences: [...lu.competences, `Langages : ${"Python, SQL, ".repeat(80)}`],
        langues: [
          { langue: "Anglais (lu, écrit, parlé)", niveau: "Courant — certifié TOEIC 945 en 2019, pratique quotidienne en contexte international", niveauEstime: false },
          { langue: "Espagnol", niveau: null, niveauEstime: true },
        ],
        formations: [
          { annee: "Depuis septembre 2015 jusqu'en juin 2018, en alternance", diplome: "Master | Big Data\net IA", etablissement: "Université | Fictive" },
          ...lu.formations.map((f) => ({ annee: f.annee, diplome: f.diplome, etablissement: f.etablissement })),
        ],
        experiences: lu.experiences.map((e, i) => ({
          periode: i === 0 ? "Depuis septembre 2023 (mission prolongée à la demande du client)" : e.periode,
          entreprise: `${e.entreprise}${i === 0 ? " — via un cabinet de conseil partenaire pour le compte du groupe".repeat(3) : ""}`,
          titre: `${e.titre}\n${"Lead ".repeat(i === 0 ? 50 : 0)}`,
          contexte: i === 0 ? `${e.contexte ?? "Projet"}\n${"Refonte. ".repeat(200)}` : e.contexte,
          missions: e.missions,
        })),
        pitch: "",
        remarques: [],
      };
      const { dossier: ajuste, coupes } = ajusterAuxLimites(dossierDepuisClaude(ia, trigramme));
      expect(coupes.length).toBeGreaterThan(0);
      // L'éditeur : langues et formations repassent par leur texte.
      const edite = {
        ...ajuste,
        langues: lireLanguesEditees(languesEnTexte(ajuste)),
        formations: lireFormationsEditees(formationsEnTexte(ajuste)),
      };
      expect(edite.langues).toEqual(ajuste.langues);
      expect(edite.formations).toEqual(ajuste.formations);

      const intitule = intituleDuDossier(null, ia.intitule, ia.poste);
      const { document } = attendreReussite(await genererDossierCompetences({ candidatId: candidat.id, entite: code, intitule, dossier: edite }, contexteDUn(bm)));
      const word = new Uint8Array(await stockageDocuments().lire(document.cleStockage!));
      const texte = texteDuDocx(word);
      expect(texte).toContain(trigramme);
      expect(texte).toContain("Anglais (lu / écrit / parlé)");
      expect(texte).not.toContain(nom);
      expect(texte).not.toContain(nom.toUpperCase());
      if (process.env.DOSSIERS_SORTIE) writeFileSync(path.join(process.env.DOSSIERS_SORTIE, document.nomFichier), word);
    }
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

    // Un PDF scanné ne donne pas un dossier vide : le refus dit pourquoi et quoi faire.
    const scanne = await creerCandidatEnBase({ prenom: "Paul", nom: "Image", proprietaireId: bm.id });
    const image = pdfSansTexte();
    attendreReussite(await deposerDocument({ candidatId: scanne.id, type: "CV" }, { nom: "scan.pdf", tailleOctets: image.byteLength, contenu: image }, contexteDUn(bm)));
    const refus = attendreEchec(await preparerDossierCompetences({ candidatId: scanne.id }, contexteDUn(bm), MAINTENANT)).message;
    expect(refus).toContain("PDF scanné");
    expect(refus).toContain("Déposez sur la fiche le CV en Word");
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

describe("en production, la case « Dossier de compétences » d'Administration › IA suffit (08/12/2026)", () => {
  it("interrupteur éteint : sans la case, ni modèle ni dossier ; avec elle, le dossier s'ouvre ; ses fichiers attendent SharePoint", async () => {
    const code = `s${String(Date.now()).slice(-9)}${Math.floor(Math.random() * 1000)}`;
    await db.societe.create({ data: { code, nom: `VECTIO ${code.toUpperCase()}` } });
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    const bm = await creerUtilisateur("MANAGER");
    const candidat = await creerCandidatEnBase({ prenom: "Camille", nom: "Ferrand", proprietaireId: bm.id });
    const cv = await docxAvecTexte(CV_CAMILLE_FERRAND);
    attendreReussite(await deposerDocument({ candidatId: candidat.id, type: "CV" }, { nom: "cv.docx", tailleOctets: cv.byteLength, contenu: cv }, contexteDUn(bm)));
    const depot = () =>
      deposerVersionModele({ type: "DOSSIER_COMPETENCES", entite: code }, { nom: "m.docx", tailleOctets: modele("mistral").byteLength, contenu: modele("mistral") }, contexteDUn(fondateur));

    vi.stubEnv("IA_FOURNISSEUR", "claude");
    vi.stubEnv("CLE_API_ANTHROPIC", "cle-de-test");
    try {
      await enProduction(async () => {
        // Sans la case : fermé, par l'interrupteur — avant même le fichier.
        expect(attendreEchec(await depot()).message).not.toContain("SharePoint");
        attendreEchec(await preparerDossierCompetences({ candidatId: candidat.id }, contexteDUn(bm), MAINTENANT));

        // Avec la case : ouvert. Le dossier se prépare ; tout FICHIER (modèle
        // compris) attend SharePoint en production (règle 13, audit I8), et le
        // refus le dit.
        await db.parametresPilotage.upsert({ where: { id: "GENERAL" }, create: { id: "GENERAL", claudeDossierActif: true }, update: { claudeDossierActif: true } });
        attendreReussite(await preparerDossierCompetences({ candidatId: candidat.id }, contexteDUn(bm), MAINTENANT));
        expect(attendreEchec(await depot()).message).toContain("SharePoint");
      });
    } finally {
      vi.unstubAllEnvs();
      await db.parametresPilotage.update({ where: { id: "GENERAL" }, data: { claudeDossierActif: false } });
    }
  });
});
