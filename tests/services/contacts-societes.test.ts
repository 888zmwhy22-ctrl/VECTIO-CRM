/**
 * =============================================================================
 *  Un contact appartient à UNE OU PLUSIEURS sociétés (11/12/2026)
 * =============================================================================
 *  La liaison `contacts_societes` décide de qui voit un contact ; sa colonne
 *  `entite`, dépréciée, n'est plus jamais lue pour le cloisonnement. Chaque
 *  règle est éprouvée dans les deux sens : ce qui s'ouvre, et ce qui reste
 *  fermé.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { executerImport } from "@/lib/import/moteur-import";
import { contactVisible, filtreContacts, SOCIETES_DU_CONTACT } from "@/lib/perimetre";
import {
  creerContact,
  lireFicheContact,
  listerContacts,
  modifierContact,
  modifierSocietesContact,
} from "@/lib/services/contacts";
import { estDansSonPerimetre } from "@/lib/services/droits";
import { exporterContacts } from "@/lib/services/exports-listes";
import { exigerDroitSurFiche, perimetreDe } from "@/lib/services/perimetre";
import { selectionnerProspects } from "@/lib/services/prospection";
import { FILTRES_PAR_DEFAUT } from "@/lib/filtres-prospection";
import { TOUTES_LES_SOCIETES } from "@/lib/filtres-contacts";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  contexteDUn,
  creerUtilisateur,
  rattacherA,
  societesDe,
} from "../outils";

let n = 0;
const unique = () => `${Date.now()}-${++n}`;

/**
 * Le décor : un Founder au Groupe ; Marc, Directeur Mistral seulement ; Sofia,
 * Directrice Consulting seulement — tous deux de portée large, pour que seule
 * la SOCIÉTÉ les sépare. Un compte par société.
 */
async function decor() {
  const founder = await creerUtilisateur("COSMIC_FOUNDER", { prenom: "Louis" });
  const marc = await creerUtilisateur("DIRECTEUR", { prenom: "Marc", responsableId: founder.id });
  await rattacherA(marc.id, "mistral");
  const sofia = await creerUtilisateur("DIRECTEUR", { prenom: "Sofia", responsableId: founder.id });
  await rattacherA(sofia.id, "consulting");
  const compteMistral = await db.compte.create({ data: { nom: `Méridien ${unique()}`, entite: "mistral", proprietaireId: founder.id } });
  const compteConsulting = await db.compte.create({ data: { nom: `Atlas ${unique()}`, entite: "consulting", proprietaireId: founder.id } });
  return {
    founder,
    marc,
    sofia,
    compteMistral,
    compteConsulting,
    ctxFounder: contexteDUn(founder),
    ctxMarc: contexteDUn(marc, { societes: societesDe("mistral"), entite: "mistral" }),
    ctxSofia: contexteDUn(sofia, { societes: societesDe("consulting"), entite: "consulting" }),
  };
}

/** Un contact du Founder (porté par lui), avec les sociétés données. */
async function contactAvec(compteId: string, proprietaireId: string, societes: string[]) {
  return db.contact.create({
    data: {
      prenom: "Claire",
      nom: `Duo ${unique()}`,
      email: `c-${unique()}@exemple.test`,
      compteId,
      proprietaireId,
      // `entite` reste remplie (NOT NULL) mais ne doit RIEN décider : on y met
      // exprès une valeur qui contredirait la liaison.
      entite: "mistral",
      societes: { create: societes.map((societeCode) => ({ societeCode })) },
    },
  });
}

describe("la visibilité suit les sociétés du contact", () => {
  it("un contact {Mistral, Consulting} est dans la liste Mistral ET dans la liste Consulting", async () => {
    const d = await decor();
    const duo = await contactAvec(d.compteMistral.id, d.founder.id, ["mistral", "consulting"]);

    const mistral = await listerContacts({ recherche: duo.nom, societe: "mistral" }, d.ctxFounder);
    const consulting = await listerContacts({ recherche: duo.nom, societe: "consulting" }, d.ctxFounder);
    expect(mistral.lignes.map((c) => c.id)).toContain(duo.id);
    expect(consulting.lignes.map((c) => c.id)).toContain(duo.id);

    // Et chaque société le LIT : un Directeur de l'une, une Directrice de l'autre.
    attendreReussite(await lireFicheContact(duo.id, {}, d.ctxMarc));
    attendreReussite(await lireFicheContact(duo.id, {}, d.ctxSofia));
  });

  it("un contact {Mistral} n'est pas dans la liste Consulting, et une lectrice Consulting ne le voit pas", async () => {
    const d = await decor();
    // Porté au compte CONSULTING : c'est bien la liaison qui décide, pas le compte.
    const seul = await contactAvec(d.compteConsulting.id, d.founder.id, ["mistral"]);

    const consulting = await listerContacts({ recherche: seul.nom, societe: "consulting" }, d.ctxFounder);
    expect(consulting.lignes.map((c) => c.id)).not.toContain(seul.id);
    const mistral = await listerContacts({ recherche: seul.nom, societe: "mistral" }, d.ctxFounder);
    expect(mistral.lignes.map((c) => c.id)).toContain(seul.id);

    // Sofia ne le voit ni dans sa liste (même « Les deux »), ni sur sa fiche.
    const sesContacts = await listerContacts({ recherche: seul.nom, societe: TOUTES_LES_SOCIETES }, d.ctxSofia);
    expect(sesContacts.lignes.map((c) => c.id)).not.toContain(seul.id);
    attendreEchec(await lireFicheContact(seul.id, {}, d.ctxSofia));
    // Marc, si.
    attendreReussite(await lireFicheContact(seul.id, {}, d.ctxMarc));
  });

  it("le filtre Société prend la société ACTIVE par défaut, et « Les deux » lève le filtre", async () => {
    const d = await decor();
    const m = await contactAvec(d.compteMistral.id, d.founder.id, ["mistral"]);
    const c = await contactAvec(d.compteConsulting.id, d.founder.id, ["consulting"]);
    const recherche = "Duo";

    const ctxConsulting = { ...d.ctxFounder, entite: "consulting" as const };
    const parDefaut = (await listerContacts({ recherche }, ctxConsulting)).lignes.map((x) => x.id);
    expect(parDefaut).toContain(c.id);
    expect(parDefaut).not.toContain(m.id);

    const lesDeux = (await listerContacts({ recherche, societe: TOUTES_LES_SOCIETES }, ctxConsulting)).lignes.map((x) => x.id);
    expect(lesDeux).toEqual(expect.arrayContaining([c.id, m.id]));

    // Le Mode appel lit le même filtre (`selectionnerProspects`).
    const appel = await selectionnerProspects({ ...FILTRES_PAR_DEFAUT, recherche: m.nom }, ctxConsulting);
    expect(appel.ordre).not.toContain(m.id);
    const appelLesDeux = await selectionnerProspects({ ...FILTRES_PAR_DEFAUT, recherche: m.nom, societe: TOUTES_LES_SOCIETES }, ctxConsulting);
    expect(appelLesDeux.ordre).toContain(m.id);
  });
});

describe("la clause SQL et son jumeau en mémoire disent la même chose", () => {
  it("filtreContacts et contactVisible retiennent les mêmes contacts, pour chaque lecteur", async () => {
    const d = await decor();
    const bm = await creerUtilisateur("MANAGER", { prenom: "Inès", responsableId: d.marc.id });
    await rattacherA(bm.id, "mistral");
    const ctxBm = contexteDUn(bm, { societes: societesDe("mistral") });

    const marque = `Jumeau${unique()}`;
    const jeux: [string, string, string[]][] = [
      [d.compteMistral.id, d.founder.id, ["mistral"]],
      [d.compteMistral.id, d.founder.id, ["consulting"]],
      [d.compteConsulting.id, d.founder.id, ["mistral", "consulting"]],
      [d.compteConsulting.id, d.sofia.id, ["consulting"]],
      [d.compteMistral.id, d.marc.id, ["mistral"]],
      [d.compteMistral.id, bm.id, ["consulting"]],
      [d.compteMistral.id, bm.id, ["mistral", "consulting"]],
    ];
    for (const [compteId, proprietaireId, societes] of jeux) {
      await db.contact.create({
        data: {
          prenom: "J",
          nom: marque,
          compteId,
          proprietaireId,
          entite: "mistral",
          societes: { create: societes.map((societeCode) => ({ societeCode })) },
        },
      });
    }

    for (const contexte of [d.ctxFounder, d.ctxMarc, d.ctxSofia, ctxBm]) {
      const perimetre = await perimetreDe(contexte);
      const parSql = await db.contact.findMany({ where: { nom: marque, ...filtreContacts(perimetre) }, select: { id: true } });
      const tous = await db.contact.findMany({
        where: { nom: marque },
        select: { id: true, proprietaireId: true, compteId: true, ...SOCIETES_DU_CONTACT },
      });
      const enMemoire = tous.filter((contact) => contactVisible(perimetre, contact)).map((c) => c.id);
      expect(parSql.map((c) => c.id).sort()).toEqual(enMemoire.sort());
    }
  });
});

describe("l'export des contacts", () => {
  // 21/12/2026 : « Code postal » et « Département » viennent APRÈS, sans
  // décaler les colonnes d'avant — « Sociétés » reste la dixième.
  it("porte les sociétés du contact, triées, en dixième colonne (rien ne se décale)", async () => {
    const d = await decor();
    const duo = await contactAvec(d.compteMistral.id, d.founder.id, ["mistral", "consulting"]);
    const tableau = attendreReussite(
      await exporterContacts({ recherche: duo.nom, societe: TOUTES_LES_SOCIETES }, d.ctxFounder),
    );
    const rang = tableau.colonnes.findIndex((colonne) => colonne.libelle === "Sociétés");
    expect(rang).toBe(9);
    expect(tableau.lignes).toHaveLength(1);
    expect(tableau.lignes[0][rang]).toBe("consulting, mistral");
  });
});

describe("FAIL-CLOSED : un contact se juge sur ses sociétés, jamais sur `entite`", () => {
  it("un contact relu SANS ses sociétés est refusé, même si `entite` l'ouvrirait", async () => {
    const d = await decor();
    const contact = await contactAvec(d.compteMistral.id, d.marc.id, ["mistral"]);
    const perimetre = await perimetreDe(d.ctxMarc);

    const sansSocietes = await db.contact.findUniqueOrThrow({ where: { id: contact.id } });
    expect(sansSocietes.entite).toBe("mistral");
    expect(estDansSonPerimetre(perimetre, sansSocietes, "CONTACT")).toBe(false);

    const avecSocietes = await db.contact.findUniqueOrThrow({ where: { id: contact.id }, include: SOCIETES_DU_CONTACT });
    expect(estDansSonPerimetre(perimetre, avecSocietes, "CONTACT")).toBe(true);
    expect(await exigerDroitSurFiche(d.ctxMarc, "modifier", "CONTACT", avecSocietes)).toBeNull();
    // Les autres objets lisent toujours leur `entite` : l'aiguillage est par TYPE.
    expect(estDansSonPerimetre(perimetre, { proprietaireId: d.marc.id, entite: "mistral" }, "BESOIN")).toBe(true);
  });

  it("`entite` à Mistral ne rouvre pas un contact {Consulting} à un lecteur Mistral", async () => {
    const d = await decor();
    const contact = await contactAvec(d.compteMistral.id, d.founder.id, ["consulting"]);
    attendreEchec(await lireFicheContact(contact.id, {}, d.ctxMarc));
  });
});

describe("changer les sociétés d'un contact", () => {
  it("on n'ajoute qu'une société que l'on porte ; le Founder (Groupe) peut tout, journal en liste triée", async () => {
    const d = await decor();
    const contact = await contactAvec(d.compteMistral.id, d.marc.id, ["mistral"]);

    const refus = attendreEchec(await modifierSocietesContact(contact.id, { societes: ["mistral", "consulting"] }, d.ctxMarc));
    expect(refus.code).toBe("DROIT");
    expect(refus.message).toMatch(/seul un collègue de cette société/);

    const fait = attendreReussite(await modifierSocietesContact(contact.id, { societes: ["consulting", "mistral"] }, d.ctxFounder));
    expect(fait.societes).toEqual(["consulting", "mistral"]);
    const ligne = await db.journalModification.findFirstOrThrow({
      where: { objet: "CONTACT", objetId: contact.id, champ: "societesContact" },
    });
    expect([ligne.ancienneValeur, ligne.nouvelleValeur]).toEqual(["mistral", "consulting, mistral"]);

    // Marc ne retire pas Consulting, qu'il ne porte pas : il couperait Sofia.
    attendreEchec(await modifierSocietesContact(contact.id, { societes: ["mistral"] }, d.ctxMarc));
    // Il peut retirer Mistral, la sienne.
    attendreReussite(await modifierSocietesContact(contact.id, { societes: ["consulting"] }, d.ctxMarc));
    const relu = await db.contactSociete.findMany({ where: { contactId: contact.id } });
    expect(relu.map((l) => l.societeCode)).toEqual(["consulting"]);
  });

  it("au moins une société ; jamais le Groupe ; ni en « voir comme », ni sur une fiche archivée", async () => {
    const d = await decor();
    const contact = await contactAvec(d.compteMistral.id, d.marc.id, ["mistral"]);

    attendreEchec(await modifierSocietesContact(contact.id, { societes: [] }, d.ctxFounder));
    attendreEchec(await modifierSocietesContact(contact.id, { societes: ["groupe"] }, d.ctxFounder));

    const regarde = contexteDUn(d.founder, {
      observateur: { utilisateurId: d.sofia.id, prenom: "S", nom: "D", depuisLe: new Date() },
    });
    attendreEchec(await modifierSocietesContact(contact.id, { societes: ["mistral", "consulting"] }, regarde));

    await db.contact.update({ where: { id: contact.id }, data: { archiveLe: new Date() } });
    attendreEchec(await modifierSocietesContact(contact.id, { societes: ["mistral", "consulting"] }, d.ctxFounder));
    const relu = await db.contactSociete.findMany({ where: { contactId: contact.id } });
    expect(relu.map((l) => l.societeCode)).toEqual(["mistral"]);
  });

  it("changer le compte d'un contact NE TOUCHE PAS à ses sociétés (décision 3)", async () => {
    const d = await decor();
    const contact = await contactAvec(d.compteMistral.id, d.founder.id, ["mistral"]);
    attendreReussite(
      await modifierContact(
        contact.id,
        {
          prenom: contact.prenom,
          nom: contact.nom,
          email: contact.email,
          statut: contact.statut,
          source: contact.source,
          compteId: d.compteConsulting.id,
        },
        d.ctxFounder,
      ),
    );
    const relu = await db.contact.findUniqueOrThrow({ where: { id: contact.id }, include: SOCIETES_DU_CONTACT });
    expect(relu.compteId).toBe(d.compteConsulting.id);
    expect(relu.societes.map((s) => s.societeCode)).toEqual(["mistral"]);
  });
});

describe("à la naissance d'un contact", () => {
  it("par défaut la société de son compte ; demandées, celles que l'on porte", async () => {
    const d = await decor();
    const parDefaut = attendreReussite(
      await creerContact({ prenom: "Nora", nom: `Neuf ${unique()}`, compteId: d.compteConsulting.id }, d.ctxFounder),
    );
    const lu = await db.contactSociete.findMany({ where: { contactId: parDefaut.id } });
    expect(lu.map((l) => l.societeCode)).toEqual(["consulting"]);

    const deux = attendreReussite(
      await creerContact(
        { prenom: "Nora", nom: `Deux ${unique()}`, compteId: d.compteMistral.id, societes: ["mistral", "consulting"] },
        d.ctxFounder,
      ),
    );
    const lus = await db.contactSociete.findMany({ where: { contactId: deux.id }, orderBy: { societeCode: "asc" } });
    expect(lus.map((l) => l.societeCode)).toEqual(["consulting", "mistral"]);

    // Marc ne fait pas naître un contact chez Consulting de son propre chef.
    attendreEchec(
      await creerContact(
        { prenom: "Nora", nom: `Refus ${unique()}`, compteId: d.compteMistral.id, societes: ["consulting"] },
        d.ctxMarc,
      ),
    );
  });
});

describe("un import ne remplace jamais les sociétés choisies (règle 5)", () => {
  const correspondance = { 0: "prenom", 1: "nom", 2: "email", 3: "entreprise" };
  async function importer(lignes: string[][]) {
    const lot = await db.importBatch.create({ data: { nomFichier: "essai.xlsx", tailleOctets: 1 } });
    return executerImport({ batchId: lot.id, lignes, correspondance, contexte: contexteDe(null, { origine: "IMPORT" }) });
  }

  it("un jeu posé à la main reste ; un contact sans société en reçoit une", async () => {
    const d = await decor();
    // Choisie à la main : Consulting SEULE, sur un compte Mistral — l'import
    // ne doit pas y ajouter la société du compte.
    const choisi = await contactAvec(d.compteMistral.id, d.founder.id, ["consulting"]);
    const nu = await db.contact.create({
      data: { prenom: "Paul", nom: `Nu ${unique()}`, email: `nu-${unique()}@exemple.test`, compteId: d.compteMistral.id, entite: "mistral" },
    });

    await importer([
      [choisi.prenom, choisi.nom, choisi.email!, d.compteMistral.nom],
      [nu.prenom, nu.nom, nu.email!, d.compteMistral.nom],
    ]);

    const societesChoisi = await db.contactSociete.findMany({ where: { contactId: choisi.id }, orderBy: { societeCode: "asc" } });
    expect(societesChoisi.map((l) => l.societeCode)).toEqual(["consulting"]);
    const societesNu = await db.contactSociete.findMany({ where: { contactId: nu.id } });
    expect(societesNu.map((l) => l.societeCode)).toEqual(["mistral"]);
  });
});
