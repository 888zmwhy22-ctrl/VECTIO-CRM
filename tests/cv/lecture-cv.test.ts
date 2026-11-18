/**
 * Lot 10e — lecture d'un CV SUR PLACE, et ce qu'on en tire. Tous les CV sont
 * fabriqués ici, fictifs (`fabriquer-cv.ts`) : aucun vrai CV dans le dépôt.
 * Une seule exception, fictive elle aussi : `fichiers/cv-exporte-par-un-navigateur.pdf`
 * (lot 3b), un CV imprimé en PDF par un navigateur — polices intégrées,
 * tableau, accents, deux pages —, pour éprouver `unpdf` sur un PDF réel.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { lireTexteCv } from "@/lib/cv/lecture";
import { ajouterCompetences, analyserTexteCv, competencesDuTexte } from "@/lib/cv/extraction";
import { cleEmail } from "@/lib/dedoublonnage";
import { genreDeSaisie } from "@/lib/services/sourcing";
import { lireTypeContrat } from "@/lib/import/moteur-import-candidats";
import { CONTRATS_PROPOSABLES, TYPES_CONTRAT, remunerationDe, remunerationDuContrat } from "@/lib/referentiels";
import { natureDuContrat } from "@/lib/services/indicateurs";
import { dureeLisible, echeanceInformation, etatInformationRgpd, remplirModele } from "@/lib/information-rgpd";
import { CV_KEVIN_WEBER, docxAvecTexte, pdfAvecTexte, pdfSansTexte } from "./fabriquer-cv";

describe("lire un CV sur place", () => {
  it("lit le texte d'un PDF, et en tire les champs", async () => {
    const { issue, texte } = await lireTexteCv(pdfAvecTexte(CV_KEVIN_WEBER), ".pdf");
    expect(issue).toBe("LU");

    const champs = analyserTexteCv(texte);
    expect(champs).toMatchObject({
      prenom: "Kevin",
      nom: "Weber",
      email: "kevin.weber@exemple.test",
      telephone: "06 98 76 54 32",
      linkedinUrl: "https://linkedin.com/in/kevin-weber-exemple",
      titre: "Ingénieur DevOps",
      localisation: "Nantes",
      anneesExperience: 6,
    });
    expect(champs.competences).toEqual(
      expect.arrayContaining(["Kubernetes", "Terraform", "AWS", "GitLab CI", "Python", "Docker", "Ansible"]),
    );
  });

  it("lit le texte d'un .docx", async () => {
    const { issue, texte } = await lireTexteCv(await docxAvecTexte(CV_KEVIN_WEBER), ".docx");
    expect(issue).toBe("LU");
    expect(analyserTexteCv(texte).email).toBe("kevin.weber@exemple.test");
  });

  it("un PDF scanné, sans texte, est dit SCANNÉ — pas de reconnaissance de caractères", async () => {
    expect(await lireTexteCv(pdfSansTexte(), ".pdf")).toEqual({ issue: "SCANNE", texte: "" });
  });

  it("un fichier abîmé ou un format non lu ne fait pas échouer : les champs se saisissent", async () => {
    expect((await lireTexteCv(new Uint8Array([0x25, 0x50, 0x44, 0x46, 1, 2, 3]), ".pdf")).issue).toBe("NON_LU");
    expect((await lireTexteCv(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]), ".doc")).issue).toBe("NON_LU");
  });

  it("lit un PDF de 4 Mo, et ne vide pas le tampon de l'appelant", async () => {
    const gros = pdfAvecTexte(CV_KEVIN_WEBER, { remplissage: 4 * 1024 * 1024 });
    expect(gros.byteLength).toBeGreaterThan(4 * 1024 * 1024);
    const avant = gros.byteLength;

    const { issue, texte } = await lireTexteCv(gros, ".pdf");
    expect(issue).toBe("LU");
    expect(analyserTexteCv(texte).nom).toBe("Weber");
    // Le même tampon sera rangé dans le dossier du candidat : pdf.js ne doit
    // pas l'avoir « transféré ».
    expect(gros.byteLength).toBe(avant);
  });

  it("retrouve le nom dans l'email quand les premières lignes n'en donnent pas", () => {
    const champs = analyserTexteCv("CURRICULUM VITAE\nDéveloppeur Java\nsofia.benamar@exemple.test");
    expect([champs.prenom, champs.nom]).toEqual(["Sofia", "Benamar"]);
  });

  it("reconnaît « 06.98.76.54.32 » et « +33 (0)6 98 76 54 32 »", () => {
    expect(analyserTexteCv("Tél. 06.98.76.54.32").telephone).toBe("06.98.76.54.32");
    expect(analyserTexteCv("Tel : +33 (0)6 98 76 54 32").telephone).toBe("+33 (0)6 98 76 54 32");
  });
});

describe("les compétences du référentiel", () => {
  it("compare des mots ENTIERS : Java n'est pas JavaScript, Go n'est pas Google, C n'est pas C++", () => {
    expect(competencesDuTexte("JavaScript et Google Analytics")).toEqual(["JavaScript"]);
    expect(competencesDuTexte("Java, Go, C++")).toEqual(["Java", "Go", "C++"]);
    // « go » en minuscules est un mot courant : le libellé court exige sa majuscule.
    expect(competencesDuTexte("prêt à go live")).toEqual([]);
  });

  it("ramène un synonyme à son libellé, sans accents ni majuscules", () => {
    expect(competencesDuTexte("K8S, gcp, Intégration continue")).toEqual(["Kubernetes", "Google Cloud", "CI/CD"]);
  });

  it("ne prend pas les mots courants du français pour des compétences", () => {
    expect(competencesDuTexte("tableau de bord, chef de cuisine, en vue de")).toEqual([]);
  });

  it("AJOUTE sans réécrire : le texte saisi reste mot pour mot, seules les nouvelles s'ajoutent", () => {
    expect(ajouterCompetences("python avancé, AWS (certifié)", ["AWS", "Python", "Terraform"])).toBe(
      "python avancé, AWS (certifié), Terraform",
    );
    expect(ajouterCompetences(null, ["Terraform"])).toBe("Terraform");
    expect(ajouterCompetences("  ", [])).toBeNull();
    expect(ajouterCompetences("Java", ["Java"])).toBe("Java");
  });
});

describe("la saisie du champ unique, et sa clé", () => {
  it("devine un email, un téléphone, un profil, un nom", () => {
    expect(genreDeSaisie("Julie.Martin@EXEMPLE.test")).toBe("EMAIL");
    expect(genreDeSaisie("+33 6 12 34 56 78")).toBe("TELEPHONE");
    expect(genreDeSaisie("06.12.34.56.78")).toBe("TELEPHONE");
    expect(genreDeSaisie("linkedin.com/in/julie")).toBe("LINKEDIN");
    expect(genreDeSaisie("élodie MARTIN")).toBe("NOM");
    expect(genreDeSaisie("0612")).toBe("NOM");
    expect(genreDeSaisie("a")).toBe("VIDE");
  });

  it("cleEmail : minuscules, sans espaces ni « mailto: », sans toucher la valeur stockée", () => {
    expect(cleEmail("  Mailto:Jean.Dupont@X.FR ")).toBe("jean.dupont@x.fr");
    expect(cleEmail("<jean@x.fr>,")).toBe("jean@x.fr");
    expect(cleEmail("jean.dupont@")).toBeNull();
    expect(cleEmail(null)).toBeNull();
  });
});

describe("le portage, partout où le contrat décide", () => {
  it("chaque type de contrat dit comment il se paie", () => {
    // L'exhaustivité est garantie à la compilation (`never`) ; ce test garde
    // la décision métier : le portage se paie au TJM.
    expect(Object.fromEntries(TYPES_CONTRAT.map((type) => [type.valeur, remunerationDuContrat(type.valeur)]))).toEqual({
      SALARIE: "SALAIRE",
      FREELANCE: "TJM",
      PORTAGE: "TJM",
      LES_DEUX: "LES_DEUX",
    });
    expect(remunerationDe("INCONNU")).toBeNull();
    expect(CONTRATS_PROPOSABLES.map((type) => type.valeur)).toEqual(["SALARIE", "FREELANCE", "PORTAGE"]);
  });

  it("un porté compte avec les freelances dans les ETP", () => {
    expect(natureDuContrat({ propositionContrat: "PORTAGE", typeContrat: null })).toBe("FREELANCE");
    expect(natureDuContrat({ propositionContrat: null, typeContrat: "LES_DEUX" })).toBeNull();
  });

  it("l'import reconnaît le portage, sans en faire « ouvert aux deux »", () => {
    expect(lireTypeContrat("Portage salarial")).toBe("PORTAGE");
    expect(lireTypeContrat("CDI ou portage")).toBe("LES_DEUX");
    expect(lireTypeContrat("Freelance")).toBe("FREELANCE");
  });
});

describe("l'information RGPD (article 14)", () => {
  it("est due un mois après la collecte, et l'état se calcule à l'affichage", () => {
    const collecte = new Date(2026, 10, 13, 10);
    const echeance = echeanceInformation(collecte);
    expect(echeance).toEqual(new Date(2026, 11, 13, 10));

    const fiche = { informationRgpdAvantLe: echeance, informationRgpdEnvoyeeLe: null };
    expect(etatInformationRgpd(fiche, new Date(2026, 11, 1))).toBe("A_ENVOYER");
    expect(etatInformationRgpd(fiche, new Date(2026, 11, 14))).toBe("EN_RETARD");
    expect(etatInformationRgpd({ ...fiche, informationRgpdEnvoyeeLe: new Date() })).toBe("ENVOYEE");
    // Une fiche antérieure au sourcing n'a pas d'échéance : pas d'alerte en masse.
    expect(etatInformationRgpd({ informationRgpdAvantLe: null, informationRgpdEnvoyeeLe: null })).toBe("NON_CONCERNE");
  });

  it("remplit le modèle, et laisse visible un repère inconnu plutôt qu'un trou", () => {
    const texte = remplirModele("{{prenom}} — {{source}} — {{duree}} — {{contact}} — {{societe}}", {
      prenom: "Kevin",
      nom: "Weber",
      source: "LinkedIn",
      contact: "rgpd@exemple.test",
      expediteur: "Louis",
    });
    expect(texte).toBe(`Kevin — LinkedIn — ${dureeLisible()} — rgpd@exemple.test — {{societe}}`);
    expect(dureeLisible(24)).toBe("2 ans");
  });
});

describe("unpdf sur un PDF réel, dans la version de Node du projet (lot 3b)", () => {
  /**
   * `unpdf` 2.1.0 déclare exiger Node 24, le projet tourne en Node 22. Il
   * remplace lui-même les fonctions récentes dont l'extraction de texte a
   * besoin ; celles qui lui manqueraient ne servent qu'aux formulaires XFA,
   * aux signatures dessinées et aux polices d'un navigateur. Ce test le
   * vérifie sur un VRAI PDF exporté, à chaque intégration : si une mise à jour
   * de la bibliothèque cassait la lecture en Node 22, il deviendrait rouge.
   */
  it("lit un CV exporté par un navigateur : deux pages, tableau, accents", async () => {
    const octets = new Uint8Array(readFileSync(path.join(__dirname, "fichiers", "cv-exporte-par-un-navigateur.pdf")));
    const { issue, texte } = await lireTexteCv(octets, ".pdf");
    expect(issue).toBe("LU");
    for (const attendu of ["Kévin Weber", "Ingénieur DevOps senior", "kevin.weber@exemple.fr", "Kubernetes", "« certifié »", "Œuvres, ça, déjà, naïf"]) {
      expect(texte, attendu).toContain(attendu);
    }
    const champs = analyserTexteCv(texte);
    expect(champs.email).toBe("kevin.weber@exemple.fr");
  });
});

