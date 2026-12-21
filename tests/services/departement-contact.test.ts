/**
 * =============================================================================
 *  Le département d'un contact (21/12/2026, lot « Territoires », partie A)
 * =============================================================================
 *  Son code postal propre s'il en a un, sinon celui du siège de son compte —
 *  et la région suit le même repli. La règle s'écrit deux fois (mémoire et
 *  SQL) : les deux sont confrontées. Le filtre vaut dans le Mode appel et
 *  dans l'onglet Contacts ; l'import ne remplace jamais un code saisi.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { FILTRES_PAR_DEFAUT, lireFiltresBase, versRequete, type FiltresBase } from "@/lib/filtres-prospection";
import { filtresContactsDeLAdresse, parametresDeVue } from "@/lib/filtres-contacts";
import { executerImport } from "@/lib/import/moteur-import";
import {
  clauseDepartementsContact,
  clauseRegionsContact,
  codePostalDansUnTexte,
  codePostalImporte,
  DEPARTEMENTS,
  departementDuContact,
  REGIONS,
  regionDuContact,
} from "@/lib/regions";
import { listerContacts, modifierChampContact } from "@/lib/services/contacts";
import * as prospection from "@/lib/services/prospection";
import { attendreEchec, attendreReussite, contexteDe, contexteDUn, creerCompte, creerContact, creerUtilisateur, unique } from "../outils";

const filtres = (surcharge: Partial<FiltresBase> = {}): FiltresBase => ({ ...FILTRES_PAR_DEFAUT, ...surcharge });

async function compteA(codePostal: string | null, ville: string | null = null) {
  const compte = await creerCompte(`Dep ${unique()}`);
  return db.compte.update({ where: { id: compte.id }, data: { codePostal, ville } });
}

describe("departementDuContact (pur)", () => {
  it("prend le code postal du contact s'il en a un", () => {
    expect(departementDuContact({ codePostal: "31000" }, { codePostal: "75008" })).toBe("31");
    expect(regionDuContact({ codePostal: "31000" }, { codePostal: "75008" })).toBe("OCC");
  });

  it("se replie sur le siège du compte sans code postal propre", () => {
    expect(departementDuContact({ codePostal: null }, { codePostal: "75008" })).toBe("75");
    expect(departementDuContact({ codePostal: "" }, { codePostal: "25000" })).toBe("25");
    expect(regionDuContact({ codePostal: null }, { codePostal: null, ville: "Toulouse" })).toBe("OCC");
    // La ville donne une région, jamais un département.
    expect(departementDuContact({ codePostal: null }, { codePostal: null, ville: "Toulouse" })).toBeNull();
  });

  it("un code propre hors métropole ne retombe PAS sur le compte", () => {
    expect(departementDuContact({ codePostal: "97400" }, { codePostal: "75008" })).toBeNull();
    expect(regionDuContact({ codePostal: "97400" }, { codePostal: "75008" })).toBeNull();
  });

  it("sans rien de lisible, aucun département", () => {
    expect(departementDuContact(null, null)).toBeNull();
    expect(departementDuContact({ codePostal: null }, { codePostal: null })).toBeNull();
  });

  it("lit un code postal dans un texte seulement sans ambiguïté", () => {
    expect(codePostalDansUnTexte("31000 Toulouse")).toBe("31000");
    expect(codePostalDansUnTexte("Toulouse (31 000)")).toBe("31000");
    expect(codePostalDansUnTexte("Toulouse")).toBeNull();
    expect(codePostalDansUnTexte("31000 ou 75008")).toBeNull();
    expect(codePostalDansUnTexte("98000 Monaco")).toBeNull();
    expect(codePostalImporte("1000")).toBe("01000");
    expect(codePostalImporte("31 000")).toBe("31000");
    expect(codePostalImporte("Toulouse")).toBeNull();
  });
});

describe("la clause SQL et la règle en mémoire", () => {
  it("disent la même chose, pour chaque département et chaque région", async () => {
    const cas: [string | null, string | null, string | null][] = [
      ["31000", "75008", null],
      [null, "75008", null],
      ["", "25000", null],
      [null, null, "Toulouse"],
      ["97400", "75008", null],
      [null, null, null],
      ["01000", "31500", "Paris"],
      [null, "20000", null],
    ];
    const contacts = [];
    for (const [cpContact, cpCompte, ville] of cas) {
      const compte = await compteA(cpCompte, ville);
      const contact = await creerContact({ nom: `Geo${unique()}`, codePostal: cpContact, compteId: compte.id });
      contacts.push({ ...contact, compte });
    }
    const sansCompte = await creerContact({ nom: `Geo${unique()}`, codePostal: "69001" });
    contacts.push({ ...sansCompte, compte: null });
    const ids = contacts.map((c) => c.id);

    for (const { valeur } of DEPARTEMENTS) {
      const parSql = new Set(
        (await db.contact.findMany({ where: { AND: [{ id: { in: ids } }, clauseDepartementsContact([valeur])] }, select: { id: true } })).map((c) => c.id),
      );
      const enMemoire = new Set(contacts.filter((c) => departementDuContact(c, c.compte) === valeur).map((c) => c.id));
      expect([valeur, parSql]).toEqual([valeur, enMemoire]);
    }
    for (const { valeur } of REGIONS) {
      const parSql = new Set(
        (await db.contact.findMany({ where: { AND: [{ id: { in: ids } }, clauseRegionsContact([valeur])] }, select: { id: true } })).map((c) => c.id),
      );
      const enMemoire = new Set(contacts.filter((c) => regionDuContact(c, c.compte) === valeur).map((c) => c.id));
      expect([valeur, parSql]).toEqual([valeur, enMemoire]);
    }
  });
});

describe("le filtre Département", () => {
  it("se lit et s'écrit dans l'adresse, valeurs inconnues ignorées", () => {
    const lus = lireFiltresBase({ dep: ["31", "81", "99"] });
    expect(lus.departements).toEqual(["31", "81"]);
    expect(versRequete(lus)).toBe("dep=31&dep=81");
    const contacts = filtresContactsDeLAdresse({ dep: ["81", "31", "XX"] });
    expect(contacts.departements).toEqual(["31", "81"]);
    expect(parametresDeVue(contacts)).toBe("dep=31&dep=81");
  });

  it("restreint le Mode appel et l'onglet Contacts, avec le repli sur le compte", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const marque = `Dep${unique()}`;
    const siegeParis = await compteA("75008");
    const propre = await creerContact({ nom: marque, telephone: "0601020304", proprietaireId: bm.id, codePostal: "31000", compteId: siegeParis.id });
    const replie = await creerContact({ nom: marque, telephone: "0601020305", proprietaireId: bm.id, compteId: (await compteA("31200")).id });
    const parisien = await creerContact({ nom: marque, telephone: "0601020306", proprietaireId: bm.id, compteId: siegeParis.id });
    const ctx = contexteDUn(bm);

    const ordre = async (departements: string[], regions: FiltresBase["regions"] = []) =>
      new Set((await prospection.selectionnerProspects(filtres({ recherche: marque, departements, regions }), ctx)).ordre);
    expect(await ordre(["31"])).toEqual(new Set([propre.id, replie.id]));
    expect(await ordre(["75"])).toEqual(new Set([parisien.id]));
    expect(await ordre([])).toEqual(new Set([propre.id, replie.id, parisien.id]));
    // Région et département s'ajoutent.
    expect(await ordre(["75"], ["OCC"])).toEqual(new Set());

    const liste = async (departements: string[]) =>
      new Set((await listerContacts({ recherche: marque, departements, societe: "toutes" }, ctx)).lignes.map((c) => c.id));
    expect(await liste(["31"])).toEqual(new Set([propre.id, replie.id]));
    expect(await liste(["75"])).toEqual(new Set([parisien.id]));
  });
});

describe("le code postal se saisit sur place", () => {
  it("cinq chiffres, espaces retirés ; autre chose est refusé", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const contact = await creerContact({ nom: `Cp${unique()}`, proprietaireId: bm.id });
    attendreReussite(await modifierChampContact(contact.id, { champ: "codePostal", valeur: "31 000" }, contexteDUn(bm)));
    expect((await db.contact.findUniqueOrThrow({ where: { id: contact.id } })).codePostal).toBe("31000");
    attendreEchec(await modifierChampContact(contact.id, { champ: "codePostal", valeur: "Toulouse" }, contexteDUn(bm)));
    const trace = await db.journalModification.findFirst({ where: { objet: "CONTACT", objetId: contact.id, champ: "codePostal" } });
    expect(trace?.nouvelleValeur).toBe("31000");
  });
});

describe("l'import du code postal", () => {
  async function importer(lignes: string[][], correspondance: Record<number, string>, qui: string) {
    const lot = await db.importBatch.create({ data: { nomFichier: "cp.xlsx", tailleOctets: 1 } });
    return executerImport({ batchId: lot.id, lignes, correspondance, entite: "mistral", contexte: contexteDe(qui, { origine: "IMPORT" }) });
  }

  it("remplit un code vide, ne remplace jamais un code saisi, laisse vide ce qui n'est pas fiable", async () => {
    const qui = await creerUtilisateur("MANAGER");
    const m = unique().toLowerCase();
    const colonnes = { 0: "compte.nom", 1: "prenom", 2: "nom", 3: "email", 4: "codePostal", 5: "localisation" };
    await importer(
      [
        ["Cp SA", "Léa", "Un", `lea${m}@cp.test`, "1000", ""],
        ["Cp SA", "Hugo", "Deux", `hugo${m}@cp.test`, "", "31000 Toulouse"],
        ["Cp SA", "Nina", "Trois", `nina${m}@cp.test`, "", "Toulouse"],
      ],
      colonnes,
      qui.id,
    );
    const cp = async (email: string) => (await db.contact.findUniqueOrThrow({ where: { email } })).codePostal;
    expect(await cp(`lea${m}@cp.test`)).toBe("01000");
    expect(await cp(`hugo${m}@cp.test`)).toBe("31000");
    expect(await cp(`nina${m}@cp.test`)).toBeNull();

    // Saisi à la main, puis réimporté avec un autre code : il reste.
    await db.contact.update({ where: { email: `lea${m}@cp.test` }, data: { codePostal: "69001" } });
    await importer([["Cp SA", "Léa", "Un", `lea${m}@cp.test`, "75008", ""], ["Cp SA", "Nina", "Trois", `nina${m}@cp.test`, "81000", ""]], colonnes, qui.id);
    expect(await cp(`lea${m}@cp.test`)).toBe("69001");
    // Vide, il se remplit (règle 5).
    expect(await cp(`nina${m}@cp.test`)).toBe("81000");
  });
});
