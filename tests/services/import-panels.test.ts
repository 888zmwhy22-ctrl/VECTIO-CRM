/**
 * Correctif « import des panels de prospection » (25/11/2026).
 *
 * Les panels MISTRAL et CONSULTING portent leur suivi dans une colonne « S »
 * et dans la couleur des lignes, leurs Business Managers en initiales, et
 * leurs numéros FullEnrich sous des formes que le moteur ne lisait pas. Ces
 * tests tiennent les décisions de Louis du 25/11/2026.
 */

import os from "node:os";
import path from "node:path";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { executerImport } from "@/lib/import/moteur-import";
import { lireFichier } from "@/lib/import/lecteur-fichier";
import { NON_ATTRIBUE } from "@/lib/import/champs-importables";
import {
  ETIQUETTE_EXTERNE,
  ETIQUETTE_HORS_CIBLE,
  ETIQUETTE_PRESTATION_CONSTATEE,
  classerLigne,
  correspondAuxInitiales,
  lireNumeros,
} from "@/lib/import/suivi-prospection";
import * as imports from "@/lib/services/imports";
import { attendreEchec, attendreReussite, contexteDe, creerUtilisateur } from "../outils";

// Colonnes du panel : BM, entreprise, prénom, nom, S, mobile, email.
const PANEL = { 0: "proprietaire", 1: "compte.nom", 2: "prenom", 3: "nom", 4: "suivi", 5: "mobile", 6: "email" };
const BLEU = "FF00B0F0";
const ROUGE = "FFFF0000";

async function importer(
  lignes: string[][],
  options: { fonds?: (string | null)[][]; listeId?: string; entite?: string; utilisateurId?: string | null } = {},
) {
  const lot = await db.importBatch.create({ data: { nomFichier: "panel.xlsx", tailleOctets: 1 } });
  return executerImport({
    batchId: lot.id,
    lignes,
    correspondance: PANEL,
    fonds: options.fonds,
    listeId: options.listeId,
    entite: options.entite ?? "mistral",
    contexte: contexteDe(options.utilisateurId ?? null, { origine: "IMPORT" }),
  });
}

const ligne = (s: string, autres: Partial<{ bm: string; cie: string; prenom: string; nom: string; mobile: string; email: string }> = {}) => [
  autres.bm ?? "",
  autres.cie ?? "Nova Retail",
  autres.prenom ?? "Léa",
  autres.nom ?? "Fontaine",
  s,
  autres.mobile ?? "",
  autres.email ?? "",
];

describe("le classement d'une ligne — la colonne prime, la couleur ensuite", () => {
  it("lit la colonne S sans casse", () => {
    expect(classerLigne("rdv", ROUGE)).toEqual({ code: "RDV", parCouleur: false });
  });
  it("ne lit la couleur que si S est vide, et le dit", () => {
    expect(classerLigne("", BLEU)).toEqual({ code: "RDV", parCouleur: true });
  });
  it("ignore une valeur inconnue et la couleur « ligne sélectionnée »", () => {
    expect(classerLigne("DUMONT", null)).toBeNull();
    expect(classerLigne(null, "FF08F1FF")).toBeNull();
  });
});

describe("les numéros FullEnrich", () => {
  it("lit le « x » comme un enrichissement sans résultat, pas comme un numéro", () => {
    expect(lireNumeros("x")).toMatchObject({ mobile: null, sansResultat: true });
  });
  it("sépare « Perso » et « Pro »", () => {
    expect(lireNumeros("Perso : 06 11 22 33 44\nPro : 07.55.66.77.88")).toMatchObject({
      mobile: "07.55.66.77.88",
      mobilePerso: "06 11 22 33 44",
      autres: [],
      separes: true,
    });
  });
  it("garde le premier numéro sans étiquette, et les autres pour les notes", () => {
    expect(lireNumeros("+33611223344\n\n+33755667788")).toMatchObject({
      mobile: "+33611223344",
      autres: ["+33755667788"],
      separes: false,
    });
  });
  it("ne fabrique rien d'un « Pro : » vide", () => {
    expect(lireNumeros("PERSO : 06 11 22 33 44 & PRO :")).toMatchObject({
      mobile: null,
      mobilePerso: "06 11 22 33 44",
      autres: [],
    });
  });
  it("ne retient pas un même numéro deux fois", () => {
    expect(lireNumeros("06 11 22 33 44\n06 11 22 33 44")).toMatchObject({ mobile: "06 11 22 33 44", autres: [] });
  });
});

describe("le suivi du panel dans les fiches", () => {
  it("pose le statut d'un contact créé, par la colonne comme par la couleur", async () => {
    const qui = await creerUtilisateur("MANAGER");
    const bilan = await importer(
      [ligne("ECHANGE", { email: "lea@nova.test" }), ligne("", { prenom: "Hugo", email: "hugo@nova.test" })],
      { fonds: [[], [null, BLEU]], utilisateurId: qui.id },
    );
    const lea = await db.contact.findUniqueOrThrow({ where: { email: "lea@nova.test" } });
    const hugo = await db.contact.findUniqueOrThrow({ where: { email: "hugo@nova.test" } });
    // 22/12/2026 : ECHANGE fait « Contacté » ; un RDV (ici par sa couleur) est
    // consigné en P+, qui fait « Rencontré » (règle 85).
    expect(lea.statut).toBe("CONTACTE");
    expect(hugo.statut).toBe("RENCONTRE");
    expect(bilan.rapport).toContainEqual({ libelle: "Dont lignes classées par leur seule couleur", nombre: 1 });
  });

  it("règle 5 : ne remplace pas un statut déjà travaillé, mais complète un « À contacter »", async () => {
    const travaille = await db.contact.create({
      data: { prenom: "Léa", nom: "Fontaine", email: "lea@nova.test", statut: "NRP", societes: { create: [{ societeCode: "mistral" }] } },
    });
    const neuf = await db.contact.create({ data: { prenom: "Hugo", nom: "Lemoine", email: "hugo@nova.test", societes: { create: [{ societeCode: "mistral" }] } } });
    await importer([ligne("X", { email: "lea@nova.test" }), ligne("X", { email: "hugo@nova.test" })]);
    expect((await db.contact.findUniqueOrThrow({ where: { id: travaille.id } })).statut).toBe("NRP");
    expect((await db.contact.findUniqueOrThrow({ where: { id: neuf.id } })).statut).toBe("PAS_INTERESSE");
  });

  it("DANGER pose l'opposition, même sur une fiche travaillée, et tient le contact hors de la liste", async () => {
    const liste = await db.liste.create({ data: { nom: "Panel" } });
    const existant = await db.contact.create({
      data: { prenom: "Léa", nom: "Fontaine", email: "lea@nova.test", statut: "EN_DISCUSSION", societes: { create: [{ societeCode: "mistral" }] } },
    });
    const bilan = await importer(
      [ligne("DANGER", { email: "lea@nova.test" }), ligne("DANGER", { prenom: "Hugo", email: "hugo@nova.test" })],
      { listeId: liste.id },
    );

    const lea = await db.contact.findUniqueOrThrow({ where: { id: existant.id } });
    const hugo = await db.contact.findUniqueOrThrow({ where: { email: "hugo@nova.test" } });
    expect(lea).toMatchObject({ optOut: true, statut: "EN_DISCUSSION" });
    expect(lea.optOutLe).not.toBeNull();
    expect(hugo.optOut).toBe(true);
    expect(await db.contactDansListe.count({ where: { listeId: liste.id } })).toBe(0);
    expect(bilan.rapport).toContainEqual({ libelle: "Oppositions au démarchage posées", nombre: 2 });
  });

  it("EXTERNE étiquette le contact et son compte, sans toucher au statut, et le journal le garde", async () => {
    await importer([ligne("EXTERNE", { email: "lea@nova.test" })]);
    const lea = await db.contact.findUniqueOrThrow({
      where: { email: "lea@nova.test" },
      include: { tags: { include: { tag: true } }, compte: { include: { tags: { include: { tag: true } } } } },
    });
    expect(lea.statut).toBe("A_CONTACTER");
    expect(lea.tags.map(({ tag }) => tag.nom)).toEqual([ETIQUETTE_EXTERNE]);
    expect(lea.compte?.tags.map(({ tag }) => tag.nom)).toEqual([ETIQUETTE_PRESTATION_CONSTATEE]);

    const traces = await db.journalModification.findMany({ where: { champ: "etiquettes" } });
    expect(traces.map((t) => t.objet).sort()).toEqual(["COMPTE", "CONTACT"]);

    // Réimporter ne pose rien deux fois.
    await importer([ligne("EXTERNE", { email: "lea@nova.test" })]);
    expect(await db.tagSurContact.count()).toBe(1);
    expect(await db.journalModification.count({ where: { champ: "etiquettes" } })).toBe(2);
  });

  it("HS : « Pas intéressé » et l'étiquette « Hors cible »", async () => {
    await importer([ligne("HS", { email: "lea@nova.test" })]);
    const lea = await db.contact.findUniqueOrThrow({
      where: { email: "lea@nova.test" },
      include: { tags: { include: { tag: true } } },
    });
    expect(lea.statut).toBe("PAS_INTERESSE");
    expect(lea.tags.map(({ tag }) => tag.nom)).toEqual([ETIQUETTE_HORS_CIBLE]);
  });
});

describe("les numéros dans la fiche", () => {
  it("garde la trace d'un FullEnrich sans résultat, sépare perso et pro, met le reste en notes", async () => {
    await importer([
      ligne("", { email: "a@nova.test", mobile: "x" }),
      ligne("", { prenom: "B", email: "b@nova.test", mobile: "Perso : 06 11 22 33 44\nPro : 07 55 66 77 88" }),
      ligne("", { prenom: "C", email: "c@nova.test", mobile: "+33611223344\n\n+33755667788" }),
    ]);
    const [a, b, c] = await Promise.all(
      ["a", "b", "c"].map((x) => db.contact.findUniqueOrThrow({ where: { email: `${x}@nova.test` } })),
    );
    expect(a.mobile).toBeNull();
    expect(a.enrichiSansResultatLe).not.toBeNull();
    expect(b).toMatchObject({ mobile: "07 55 66 77 88", mobilePerso: "06 11 22 33 44" });
    expect(c.mobile).toBe("+33611223344");
    expect(c.notes).toContain("+33755667788");
  });
});

describe("les Business Managers du fichier", () => {
  it("suit la correspondance mémorisée, et laisse sans porteur ce qui doit l'être", async () => {
    const louis = await creerUtilisateur("MANAGER", { prenom: "Louis" });
    const parti = await creerUtilisateur("MANAGER", { prenom: "Antoine" });
    await db.utilisateur.update({ where: { id: parti.id }, data: { actif: false } });
    await db.correspondanceResponsableImport.createMany({
      data: [
        { code: "ldb", libelle: "LDB", utilisateurId: louis.id },
        { code: "nicolas", libelle: "Nicolas", utilisateurId: null },
        { code: "ace", libelle: "ACE", utilisateurId: parti.id },
      ],
    });
    const moi = await creerUtilisateur("MANAGER", { prenom: "Moi" });

    const bilan = await importer(
      [
        ligne("", { bm: "LDB", email: "a@nova.test" }),
        ligne("", { bm: "Nicolas", prenom: "B", email: "b@nova.test" }),
        ligne("", { bm: "ACE", prenom: "C", email: "c@nova.test" }),
        ligne("", { bm: "ZZZ", prenom: "D", email: "d@nova.test" }),
        ligne("", { prenom: "E", email: "e@nova.test" }),
      ],
      { utilisateurId: moi.id },
    );

    const porteur = async (x: string) =>
      (await db.contact.findUniqueOrThrow({ where: { email: `${x}@nova.test` } })).proprietaireId;
    expect(await porteur("a")).toBe(louis.id);
    expect(await porteur("b")).toBeNull();
    expect(await porteur("c")).toBeNull();
    expect(await porteur("d")).toBeNull();
    // Une cellule vide, sans « Attribuer à » : personne — jamais qui importe
    // (décision de Louis du 18/12/2026).
    expect(await porteur("e")).toBeNull();
    expect(moi.id).not.toBeNull();
    expect(bilan.rapport).toContainEqual({
      libelle: "Fiches sans porteur après l'import",
      nombre: 4,
      detail: "Nicolas, ACE, ZZZ",
    });
    expect(bilan.avertissements.join(" ")).toMatch(/« ACE » — collaborateur absent ou inactif/);
  });
});

describe("la société de l'import", () => {
  it("fait naître les comptes dans la société choisie et nomme ceux d'une autre", async () => {
    await db.compte.create({ data: { nom: "Thales", entite: "mistral" } });
    const bilan = await importer(
      [ligne("", { cie: "Thales", email: "a@thales.test" }), ligne("", { cie: "Devialet", prenom: "B", email: "b@devialet.test" })],
      { entite: "consulting" },
    );
    expect((await db.compte.findFirstOrThrow({ where: { nom: "Devialet" } })).entite).toBe("consulting");
    // Le contact suit la société de son compte (règle 32).
    expect((await db.contact.findUniqueOrThrow({ where: { email: "a@thales.test" } })).entite).toBe("mistral");
    expect(bilan.avertissements.join(" ")).toMatch(/autre société que celle choisie.*Thales/);
  });

  it("le service exige une société, refuse le Groupe, et mémorise la correspondance des BM", async () => {
    const moi = await creerUtilisateur("COSMIC_FOUNDER");
    const louis = await creerUtilisateur("MANAGER", { prenom: "Louis" });
    const contexte = contexteDe(moi.id, { origine: "IMPORT" });
    const csv = new TextEncoder().encode(["BM,First Name,Last Name,Company", "LDB,Léa,Fontaine,Nova"].join("\n"));
    const fichier = () => ({
      nom: "panel.csv",
      tailleOctets: csv.byteLength,
      contenu: csv.buffer.slice(csv.byteOffset, csv.byteOffset + csv.byteLength),
    });

    const analyse = attendreReussite(await imports.analyserFichier(fichier(), contexte));
    expect(analyse.valeursDistinctes[0]).toEqual([{ valeur: "LDB", lignes: 1 }]);
    expect(analyse.propositionsResponsables.LDB).toEqual({ utilisateurId: null, source: "AUCUNE" });

    const base = { batchId: analyse.batchId, correspondance: analyse.correspondanceProposee };
    expect(attendreEchec(await imports.confirmerImport(base, contexte)).message).toMatch(/Choisissez la société/);
    expect(attendreEchec(await imports.confirmerImport({ ...base, entite: "groupe" }, contexte)).message).toMatch(
      /Groupe ne porte aucune affaire/,
    );
    expect(
      attendreEchec(
        await imports.confirmerImport(
          { ...base, entite: "mistral", correspondancesResponsables: [{ valeur: "LDB", choix: "inconnu" }] },
          contexte,
        ),
      ).message,
    ).toMatch(/collaborateur inconnu ou inactif/);

    const bilan = attendreReussite(
      await imports.confirmerImport(
        { ...base, entite: "mistral", correspondancesResponsables: [{ valeur: "LDB", choix: louis.id }] },
        contexte,
      ),
    );
    expect(bilan.fichesCreees).toBe(1);
    expect((await db.contact.findFirstOrThrow()).proprietaireId).toBe(louis.id);
    const lot = await db.importBatch.findUniqueOrThrow({ where: { id: analyse.batchId } });
    expect(JSON.parse(lot.bilanJson ?? "{}").rapport.length).toBeGreaterThan(0);

    // Au fichier suivant, la correspondance est proposée comme mémorisée.
    const suivante = attendreReussite(await imports.analyserFichier(fichier(), contexte));
    expect(suivante.propositionsResponsables.LDB).toEqual({ utilisateurId: louis.id, source: "MEMORISEE" });

    // « Non attribué » se mémorise aussi.
    attendreReussite(
      await imports.confirmerImport(
        {
          batchId: suivante.batchId,
          correspondance: suivante.correspondanceProposee,
          entite: "mistral",
          correspondancesResponsables: [{ valeur: "LDB", choix: NON_ATTRIBUE }],
        },
        contexte,
      ),
    );
    expect((await db.correspondanceResponsableImport.findUniqueOrThrow({ where: { code: "ldb" } })).utilisateurId).toBeNull();
  });
});

describe("le lecteur de fichier rend la couleur des cellules", () => {
  it("lit un fond uni en ARGB, et rien pour une cellule sans fond", async () => {
    const classeur = new ExcelJS.Workbook();
    const feuille = classeur.addWorksheet("LEAD");
    feuille.addRow(["COMPANY NAME", "FIRST NAME"]);
    feuille.addRow(["Nova", "Léa"]);
    feuille.addRow(["Orion", "Hugo"]);
    feuille.getCell("A2").fill = { type: "pattern", pattern: "solid", fgColor: { argb: BLEU } };
    const dossier = await mkdtemp(path.join(os.tmpdir(), "vectio-panel-"));
    const chemin = path.join(dossier, "panel.xlsx");
    await writeFile(chemin, Buffer.from(await classeur.xlsx.writeBuffer()));
    expect((await readFile(chemin)).byteLength).toBeGreaterThan(0);

    const lu = await lireFichier(chemin);
    expect(lu.fonds).toEqual([
      [BLEU, null],
      [null, null],
    ]);
  });
});

describe("les initiales des Business Managers (recette du 25/11/2026)", () => {
  it("reconnaît des initiales : prénom, puis début et lettres du nom dans l'ordre", () => {
    expect(correspondAuxInitiales("LDB", "Louis", "Dubarry")).toBe(true);
    expect(correspondAuxInitiales("ldb", "Louis", "Dubarry")).toBe(true);
    expect(correspondAuxInitiales("GCH", "Gaëtan", "Chevalier")).toBe(true);
    expect(correspondAuxInitiales("JFM", "Jean-François", "Martin")).toBe(true);
    expect(correspondAuxInitiales("LDB", "Louis", "Martin")).toBe(false);
    expect(correspondAuxInitiales("LBD", "Louis", "Dubarry")).toBe(false);
    expect(correspondAuxInitiales("Nicolas", "Nicolas", "Durand")).toBe(false);
  });

  async function analyserPanel(contexte: ReturnType<typeof contexteDe>, bm = "LDB") {
    const csv = new TextEncoder().encode(["BM,First Name,Last Name,Company", `${bm},Léa,Fontaine,Nova`].join("\n"));
    return attendreReussite(
      await imports.analyserFichier(
        { nom: "panel.csv", tailleOctets: csv.byteLength, contenu: csv.buffer.slice(csv.byteOffset, csv.byteOffset + csv.byteLength) },
        contexte,
      ),
    );
  }

  it("propose à l'analyse le seul collaborateur actif dont ce sont les initiales", async () => {
    const louis = await creerUtilisateur("COSMIC_FOUNDER", { prenom: "Louis" });
    await db.utilisateur.update({ where: { id: louis.id }, data: { nom: "Dubarry" } });
    const analyse = await analyserPanel(contexteDe(louis.id, { origine: "IMPORT" }));
    expect(analyse.propositionsResponsables.LDB).toEqual({ utilisateurId: louis.id, source: "INITIALES" });
  });

  it("ne propose personne quand deux collaborateurs correspondent", async () => {
    for (const nom of ["Dubarry", "Delbos"]) {
      const u = await creerUtilisateur("MANAGER", { prenom: "Louis" });
      await db.utilisateur.update({ where: { id: u.id }, data: { nom } });
    }
    const analyse = await analyserPanel(contexteDe(null, { origine: "IMPORT" }));
    expect(analyse.propositionsResponsables.LDB).toEqual({ utilisateurId: null, source: "AUCUNE" });
  });

  it("refuse l'import tant qu'une valeur de la colonne BM n'a pas de choix, et l'accepte ensuite", async () => {
    const moi = await creerUtilisateur("COSMIC_FOUNDER");
    const contexte = contexteDe(moi.id, { origine: "IMPORT" });
    const analyse = await analyserPanel(contexte, "SCA");
    const base = { batchId: analyse.batchId, correspondance: analyse.correspondanceProposee, entite: "mistral" };

    const refus = attendreEchec(await imports.confirmerImport(base, contexte));
    expect(refus.message).toMatch(/Business Manager du fichier.*SCA/);
    expect(await db.contact.count()).toBe(0);

    attendreReussite(
      await imports.confirmerImport({ ...base, correspondancesResponsables: [{ valeur: "SCA", choix: NON_ATTRIBUE }] }, contexte),
    );
    expect((await db.contact.findFirstOrThrow()).proprietaireId).toBeNull();
  });
});

describe("le réimport donne un porteur aux fiches qui n'en ont pas (recette du 26/11/2026)", () => {
  it("remplit un porteur vide d'après la colonne BM, ne remplace jamais un porteur existant", async () => {
    const louis = await creerUtilisateur("MANAGER", { prenom: "Louis" });
    const autre = await creerUtilisateur("MANAGER", { prenom: "Claire" });
    const moi = await creerUtilisateur("MANAGER", { prenom: "Moi" });
    await db.correspondanceResponsableImport.create({ data: { code: "ldb", libelle: "LDB", utilisateurId: louis.id } });
    const orpheline = await db.contact.create({ data: { prenom: "A", nom: "Orpheline", email: "a@nova.test", societes: { create: [{ societeCode: "mistral" }] } } });
    const portee = await db.contact.create({
      data: { prenom: "B", nom: "Portee", email: "b@nova.test", proprietaireId: autre.id, societes: { create: [{ societeCode: "mistral" }] } },
    });
    const sansBm = await db.contact.create({ data: { prenom: "C", nom: "SansBm", email: "c@nova.test", societes: { create: [{ societeCode: "mistral" }] } } });

    const bilan = await importer(
      [
        ligne("", { bm: "LDB", prenom: "A", nom: "Orpheline", email: "a@nova.test" }),
        ligne("", { bm: "LDB", prenom: "B", nom: "Portee", email: "b@nova.test" }),
        ligne("", { prenom: "C", nom: "SansBm", email: "c@nova.test" }),
      ],
      { utilisateurId: moi.id },
    );

    const porteur = async (id: string) => (await db.contact.findUniqueOrThrow({ where: { id } })).proprietaireId;
    expect(await porteur(orpheline.id)).toBe(louis.id);
    expect(await porteur(portee.id)).toBe(autre.id);
    // Sans BM dans la ligne ni option « Attribuer à », personne n'est désigné :
    // la fiche n'est pas donnée en silence à qui importe.
    expect(await porteur(sansBm.id)).toBeNull();

    expect(bilan.rapport).toContainEqual({ libelle: "Porteurs donnés à des fiches qui n'en avaient pas", nombre: 1 });
    expect(bilan.rapport).toContainEqual({ libelle: "Fiches sans porteur après l'import", nombre: 1, detail: undefined });
    // Le changement de porteur laisse sa trace au journal (règle 9).
    const trace = await db.journalModification.findFirst({
      where: { objetId: orpheline.id, champ: "proprietaireId" },
    });
    expect(trace?.nouvelleValeur).toBe(louis.id);
  });

  it("l'option « Attribuer à » de l'écran désigne aussi le porteur d'une fiche sans porteur", async () => {
    const choisie = await creerUtilisateur("MANAGER", { prenom: "Sophie" });
    const orpheline = await db.contact.create({ data: { prenom: "A", nom: "Orpheline", email: "a@nova.test", societes: { create: [{ societeCode: "mistral" }] } } });
    const lot = await db.importBatch.create({ data: { nomFichier: "panel.xlsx", tailleOctets: 1 } });
    await executerImport({
      batchId: lot.id,
      lignes: [ligne("", { prenom: "A", nom: "Orpheline", email: "a@nova.test" })],
      correspondance: PANEL,
      proprietaireId: choisie.id,
      entite: "mistral",
      contexte: contexteDe(null, { origine: "IMPORT" }),
    });
    expect((await db.contact.findUniqueOrThrow({ where: { id: orpheline.id } })).proprietaireId).toBe(choisie.id);
  });
});
