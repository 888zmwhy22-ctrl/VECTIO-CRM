/**
 * Import de CV en masse (18/12/2026). Le sourcing éclair sur un paquet de
 * fichiers : chaque CV seul, dans sa transaction, chaque cas NOMMÉ au bilan.
 * Les CV sont fictifs, fabriqués ici (`tests/cv/fabriquer-cv.ts`).
 */
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { importerUnCv, refusDuLot, type LigneImportCv } from "@/lib/services/import-cv";
import { lireDocument } from "@/lib/services/documents";
import { attendreReussite, contexteDUn, creerCandidatEnBase, creerUtilisateur } from "../outils";
import { docxAvecTexte, pdfAvecTexte, pdfSansTexte } from "../cv/fabriquer-cv";
import type { Contexte } from "@/lib/services/contexte";

const MAINTENANT = new Date(2026, 11, 18, 10, 0);
const CHOIX = { entite: "mistral", source: "VIVIER_INTERNE", sourceParId: "" };

let rang = 0;
// Des LETTRES seulement : un nom lu dans un CV n'a pas de chiffres.
const unique = () =>
  `${Date.now()}${(rang += 1)}`.replace(/\d/g, (chiffre) => "abcdefghij"[Number(chiffre)]);

function cvDe(prenom: string, nom: string, coordonnees: { email?: string; telephone?: string } = {}, nomFichier?: string) {
  const lignes = [
    `${prenom} ${nom.toUpperCase()}`,
    "Ingénieur DevOps",
    "44000 Nantes",
    [coordonnees.email, coordonnees.telephone].filter(Boolean).join(" - "),
    "6 ans d'expérience",
    "Compétences : Kubernetes, Terraform, AWS",
  ].filter((ligne) => ligne !== "");
  const contenu = pdfAvecTexte(lignes);
  return { nom: nomFichier ?? `CV_${prenom}_${nom}.pdf`, tailleOctets: contenu.byteLength, contenu };
}

async function importer(fichiers: ReturnType<typeof cvDe>[], contexte: Contexte): Promise<LigneImportCv[]> {
  const lignes: LigneImportCv[] = [];
  for (const fichier of fichiers) lignes.push(attendreReussite(await importerUnCv(CHOIX, fichier, contexte, MAINTENANT)));
  return lignes;
}

async function fondateur() {
  const utilisateur = await creerUtilisateur("FOUNDER");
  return { utilisateur, contexte: contexteDUn(utilisateur) };
}

describe("importer des CV en masse", () => {
  it("4 CV dont un déjà en base (même email) : 1 reconnu, 3 créés, chacun nommé", async () => {
    const { contexte } = await fondateur();
    const u = unique();
    const existant = await creerCandidatEnBase({ prenom: "Zoé", nom: `Connue${u}`, email: `zoe.${u}@exemple.test` });
    const lignes = await importer(
      [
        cvDe("Zoé", `Connue${u}`, { email: `zoe.${u}@exemple.test` }),
        cvDe("Léa", `Nouvelle${u}`, { email: `lea.${u}@exemple.test` }),
        cvDe("Hugo", `Nouveau${u}`, { email: `hugo.${u}@exemple.test` }),
        cvDe("Inès", `Nouvelle${u}`, { email: `ines.${u}@exemple.test` }),
      ],
      contexte,
    );
    expect(lignes.map((ligne) => ligne.issue)).toEqual(["CV_ATTACHE", "CREEE", "CREEE", "CREEE"]);
    expect(lignes[0].candidatId).toBe(existant.id);
    for (const ligne of lignes) expect(ligne.fichier).toMatch(/^CV_/);
    // Créées par la porte du sourcing : source, société, « Sourcé par » choisis une fois.
    const creees = await db.candidat.findMany({
      orderBy: { prenom: "asc" },
      where: { id: { in: lignes.slice(1).map((ligne) => ligne.candidatId as string) } },
    });
    expect(creees).toHaveLength(3);
    for (const fiche of creees) {
      expect(fiche.source).toBe("VIVIER_INTERNE");
      expect(fiche.entite).toBe("mistral");
      expect(fiche.sourceParId).toBe(contexte.utilisateurId);
    }
    // Relancer le même lot ne recrée rien : l'email reconnaît chacun.
    const relance = await importer([cvDe("Léa", `Nouvelle${u}`, { email: `lea.${u}@exemple.test` })], contexte);
    expect(relance[0].issue).toBe("DEJA_CONNU");
    expect(await db.candidat.count({ where: { nom: `Nouvelle${u}`, prenom: "Léa" } })).toBe(1);
  });

  it("un champ déjà rempli sur une fiche existante n'est pas écrasé ; un champ vide est complété et journalisé", async () => {
    const { contexte } = await fondateur();
    const u = unique();
    const existant = await creerCandidatEnBase({ prenom: "Paul", nom: `Rempli${u}`, email: `paul.${u}@exemple.test` });
    await db.candidat.update({ where: { id: existant.id }, data: { titre: "Architecte cloud", localisation: null } });
    const [ligne] = await importer([cvDe("Paul", `Rempli${u}`, { email: `paul.${u}@exemple.test` })], contexte);
    const apres = await db.candidat.findUniqueOrThrow({ where: { id: existant.id } });
    expect(apres.titre).toBe("Architecte cloud");
    expect(apres.localisation).toBeTruthy();
    expect(ligne.champsCompletes).toContain("localisation");
    expect(ligne.champsCompletes).not.toContain("poste");
    const journal = await db.journalModification.count({ where: { objet: "CANDIDAT", objetId: existant.id, champ: "localisation" } });
    expect(journal).toBe(1);
  });

  it("le CV est attaché à la fiche et se lit depuis elle ; une fiche qui a déjà un CV n'en reçoit pas un second", async () => {
    const { contexte } = await fondateur();
    const u = unique();
    const existant = await creerCandidatEnBase({ prenom: "Nora", nom: `Piece${u}`, email: `nora.${u}@exemple.test` });
    const fichier = cvDe("Nora", `Piece${u}`, { email: `nora.${u}@exemple.test` });
    const [premier] = await importer([fichier], contexte);
    expect(premier.issue).toBe("CV_ATTACHE");
    const cvs = await db.document.findMany({ where: { candidatId: existant.id, type: "CV" }, orderBy: { creeLe: "asc" } });
    expect(cvs).toHaveLength(1);
    const lu = attendreReussite(await lireDocument(cvs[0].id, contexte));
    expect(lu.nomFichier).toBe(fichier.nom);
    expect(cvs[0].texteCv).toContain("Kubernetes");

    // Un champ redevenu vide : il est complété, MAIS le CV n'est pas doublé.
    await db.candidat.update({ where: { id: existant.id }, data: { localisation: null } });
    const [second] = await importer([fichier], contexte);
    expect(second.issue).toBe("COMPLETEE");
    expect(second.champsCompletes).toEqual(["localisation"]);
    expect(await db.document.count({ where: { candidatId: existant.id, type: "CV" } })).toBe(1);

    // Un CV nouveau : sa fiche naît avec lui.
    const [cree] = await importer([cvDe("Rémi", `Piece${u}`, { email: `remi.${u}@exemple.test` })], contexte);
    expect(await db.document.count({ where: { candidatId: cree.candidatId as string, type: "CV" } })).toBe(1);
  });

  // 18/12/2026 (import robuste) : un CV sans email, téléphone ni profil
  // n'est plus « recréable » — le même fichier retrouve sa fiche.
  it("un CV sans aucune clé est créé, et un second passage le RETROUVE (zéro doublon)", async () => {
    const { contexte } = await fondateur();
    const u = unique();
    const fichier = cvDe("Sans", `Cle${u}`);
    const [premier] = await importer([fichier], contexte);
    expect(premier).toMatchObject({ issue: "CREEE", sansEmail: true });
    const [second] = await importer([fichier], contexte);
    expect(second.issue).toBe("DEJA_CONNU");
    expect(second.candidatId).toBe(premier.candidatId);
    expect(await db.candidat.count({ where: { nom: `Cle${u}` } })).toBe(1);
  });

  it("un CV illisible SANS nom dans le nom du fichier est nommé en échec, et le lot continue", async () => {
    const { contexte } = await fondateur();
    const u = unique();
    const scanne = { nom: "CV_scanne.pdf", tailleOctets: pdfSansTexte().byteLength, contenu: pdfSansTexte() };
    const lignes = await importer([scanne as never, cvDe("Après", `Echec${u}`, { email: `apres.${u}@exemple.test` })], contexte);
    expect(lignes[0]).toMatchObject({ issue: "ECHEC", fichier: "CV_scanne.pdf" });
    expect(lignes[0].message).toMatch(/Aucun nom ni dans le nom du fichier ni dans le CV/);
    expect(lignes[1].issue).toBe("CREEE");
    expect(await db.document.count({ where: { nomFichier: "CV_scanne.pdf" } })).toBe(0);
  });

  it("la permission d'importer est exigée, et rien ne s'écrit en « voir comme »", async () => {
    const { utilisateur, contexte } = await fondateur();
    const u = unique();
    const fichier = cvDe("Refus", `Droit${u}`, { email: `refus.${u}@exemple.test` });
    const sans = { ...contexte, habilitation: { ...contexte.habilitation, permissions: new Set([...contexte.habilitation.permissions].filter((p) => p !== "RECRUTEMENT_IMPORTER")) } };
    expect((await importerUnCv(CHOIX, fichier, sans as Contexte, MAINTENANT)).succes).toBe(false);
    const observe = contexteDUn(utilisateur, { observateur: { utilisateurId: utilisateur.id, prenom: "O", nom: "B", depuisLe: MAINTENANT } });
    expect((await importerUnCv(CHOIX, fichier, observe, MAINTENANT)).succes).toBe(false);
    expect(await db.candidat.count({ where: { nom: `Droit${u}` } })).toBe(0);
  });

  it("un lot trop gros est refusé d'un bloc", () => {
    const petit = { nom: "a.pdf", tailleOctets: 1000, contenu: new Uint8Array(1) };
    expect(refusDuLot([])).toMatch(/Aucun/);
    expect(refusDuLot(Array.from({ length: 11 }, () => petit))).toMatch(/Au plus/);
    expect(refusDuLot([{ ...petit, tailleOctets: 13 * 1024 * 1024 }])).toMatch(/12 Mo/);
    expect(refusDuLot([petit])).toBeNull();
  });
});

describe("import robuste : le nom du fichier, zéro doublon (18/12/2026)", () => {
  const fichierDe = (nom: string, contenu: Uint8Array) => ({ nom, tailleOctets: contenu.byteLength, contenu });

  it("importer puis RÉ-importer les mêmes fichiers : aucun doublon, chaque fiche retrouvée", async () => {
    const { contexte } = await fondateur();
    const u = unique();
    const paquet = [
      cvDe("Alix", `Avecmail${u}`, { email: `alix.${u}@exemple.test` }, `AVECMAIL${u.toUpperCase()} Alix.pdf`),
      cvDe("Basile", `Sanscle${u}`, {}, `SANSCLE${u.toUpperCase()} Basile.pdf`),
      fichierDe(`SCANNE${u.toUpperCase()} Chloé.pdf`, pdfSansTexte()),
    ];
    const premier = await importer(paquet, contexte);
    expect(premier.map((l) => l.issue)).toEqual(["CREEE", "CREEE", "CREEE"]);
    const avant = await db.candidat.count();
    const second = await importer(paquet, contexte);
    expect(second.map((l) => l.issue)).toEqual(["DEJA_CONNU", "DEJA_CONNU", "DEJA_CONNU"]);
    expect(second.map((l) => l.candidatId)).toEqual(premier.map((l) => l.candidatId));
    expect(await db.candidat.count()).toBe(avant);
    // Un CV par fiche, jamais deux.
    for (const ligne of premier) expect(await db.document.count({ where: { candidatId: ligne.candidatId as string } })).toBe(1);
    // Le même contenu sous un autre nom de fichier : retrouvé par son empreinte.
    const [renomme] = await importer([{ ...paquet[1], nom: `autre-nom-${u}.pdf` }], contexte);
    expect(renomme.candidatId).toBe(premier[1].candidatId);
    expect(await db.candidat.count()).toBe(avant);
  });

  it("« DUPONT Jean.pdf » au texte illisible : fiche Jean Dupont, CV attaché", async () => {
    const { contexte } = await fondateur();
    const u = unique();
    const nom = `DUPONT${u.toUpperCase()} Jean.pdf`;
    const [ligne] = await importer([fichierDe(nom, pdfSansTexte())], contexte);
    expect(ligne.issue).toBe("CREEE");
    expect(ligne.message).toMatch(/illisible/);
    const fiche = await db.candidat.findUniqueOrThrow({ where: { id: ligne.candidatId as string } });
    expect([fiche.prenom, fiche.nom]).toEqual(["Jean", `Dupont${u}`]);
    const cvs = await db.document.findMany({ where: { candidatId: fiche.id, type: "CV" }, orderBy: { creeLe: "asc" } });
    expect(cvs.map((d) => d.nomFichier)).toEqual([nom]);
    expect(cvs[0].empreinteContenu).toMatch(/^[0-9a-f]{64}$/);
  });

  it("le nom du fichier PRIME sur un nom bidon lu dans le texte", async () => {
    const { contexte } = await fondateur();
    const u = unique();
    const contenu = pdfAvecTexte(["Centres d'intérêt", "Ingénieur DevOps", "Compétences : Kubernetes"]);
    const [ligne] = await importer([fichierDe(`MARTIN${u.toUpperCase()} Léa.pdf`, contenu)], contexte);
    const fiche = await db.candidat.findUniqueOrThrow({ where: { id: ligne.candidatId as string } });
    expect([fiche.prenom, fiche.nom]).toEqual(["Léa", `Martin${u}`]);
  });

  it("une fiche « Centres d'intérêt » du premier import, retrouvée par son fichier, prend le nom du fichier ; journalisé", async () => {
    const { contexte } = await fondateur();
    const u = unique();
    const nomFichier = `DUPONT${u.toUpperCase()} Jean.pdf`;
    const fichier = cvDe("Centres", "D'intérêt", {}, nomFichier);
    // Le premier import raté, rejoué tel quel : la fiche porte le CV sous ce nom.
    const ratee = await creerCandidatEnBase({ prenom: "Centres", nom: "D'intérêt" });
    await db.document.create({
      data: { candidatId: ratee.id, type: "CV", nomFichier, typeMime: "application/pdf", tailleOctets: 10, cleStockage: `essai/${u}` },
    });
    const [ligne] = await importer([fichier], contexte);
    expect(ligne.candidatId).toBe(ratee.id);
    expect(ligne.nomCorrige).toBe(`Centres D'intérêt → Jean Dupont${u}`);
    const apres = await db.candidat.findUniqueOrThrow({ where: { id: ratee.id } });
    expect([apres.prenom, apres.nom]).toEqual(["Jean", `Dupont${u}`]);
    expect(await db.journalModification.count({ where: { objet: "CANDIDAT", objetId: ratee.id, champ: "nom", nouvelleValeur: `Dupont${u}` } })).toBe(1);
    expect(await db.candidat.count({ where: { nom: `Dupont${u}` } })).toBe(1);
    expect(await db.document.count({ where: { candidatId: ratee.id } })).toBe(1);
  });

  it("dans l'autre sens : un nom renommé à la main, ou qui partage un mot avec le fichier, n'est jamais remplacé", async () => {
    const { contexte } = await fondateur();
    const u = unique();
    const preparer = async (prenom: string, nom: string, nomFichier: string) => {
      const fiche = await creerCandidatEnBase({ prenom, nom });
      await db.document.create({
        data: { candidatId: fiche.id, type: "CV", nomFichier, typeMime: "application/pdf", tailleOctets: 10, cleStockage: `essai/${unique()}` },
      });
      return fiche;
    };
    const tapee = await preparer("Jean-Pierre", `Durand${u}`, `DURAND${u.toUpperCase()} JP.pdf`);
    const renommee = await preparer("Bidule", "Machin", `ROUX${u.toUpperCase()} Anne.pdf`);
    await db.journalModification.create({
      data: { evenementId: unique(), objet: "CANDIDAT", objetId: renommee.id, action: "MODIFICATION", champ: "nom", ancienneValeur: "X", nouvelleValeur: "Machin" },
    });
    const lignes = await importer(
      [cvDe("Jp", `Durand${u}`, {}, `DURAND${u.toUpperCase()} JP.pdf`), cvDe("Anne", `Roux${u}`, {}, `ROUX${u.toUpperCase()} Anne.pdf`)],
      contexte,
    );
    expect(lignes.map((l) => l.nomCorrige)).toEqual([null, null]);
    expect((await db.candidat.findUniqueOrThrow({ where: { id: tapee.id } })).prenom).toBe("Jean-Pierre");
    expect((await db.candidat.findUniqueOrThrow({ where: { id: renommee.id } })).nom).toBe("Machin");
  });

  it("un email lu invalide est ignoré : la fiche se crée quand même", async () => {
    const { contexte } = await fondateur();
    const u = unique();
    const [ligne] = await importer([cvDe("Inès", `Mail${u}`, { email: `ines..mail${u}@exemple.test` }, `MAIL${u.toUpperCase()} Inès.pdf`)], contexte);
    expect(ligne.issue).toBe("CREEE");
    const fiche = await db.candidat.findUniqueOrThrow({ where: { id: ligne.candidatId as string } });
    expect(fiche.email).toBeNull();
    expect([fiche.prenom, fiche.nom]).toEqual(["Inès", `Mail${u}`]);
  });

  it("un faux « .pdf » qui est un vrai Word : repassé sous « .docx », fiche créée, CV attaché", async () => {
    const { contexte } = await fondateur();
    const u = unique();
    const contenu = await docxAvecTexte([`Paul FAUX${u.toUpperCase()}`, "Compétences : Kubernetes"]);
    const [ligne] = await importer([fichierDe(`FAUX${u.toUpperCase()} Paul.pdf`, contenu)], contexte);
    expect(ligne.issue).toBe("CREEE");
    const cvs = await db.document.findMany({ where: { candidatId: ligne.candidatId as string }, orderBy: { creeLe: "asc" } });
    expect(cvs.map((d) => d.nomFichier)).toEqual([`FAUX${u.toUpperCase()} Paul.docx`]);
    // Ré-importé sous son faux nom : retrouvé, pas recréé.
    const [encore] = await importer([fichierDe(`FAUX${u.toUpperCase()} Paul.pdf`, contenu)], contexte);
    expect(encore.candidatId).toBe(ligne.candidatId);
  });
});
