/**
 * L'aide à l'appel (décisions de Louis du 02/12/2026) : le panneau « Pour
 * accrocher » ne dit que des faits du CRM, dans le périmètre de qui appelle.
 * L'opposition se compte partout et ne se nomme que dans le périmètre ; une
 * référence n'est nommée que citable ; le prénom d'un consultant ne sort que
 * pour une mission visible chez le compte appelé ; jamais un chiffre.
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { choisirReference, cleNaf, composerPhrases, MODELES_ACCROCHE_PAR_DEFAUT, referenceManquante } from "@/lib/aide-appel";
import { lireAideAppel, modifierModelesAccroche } from "@/lib/services/aide-appel";
import { declarerReferenceCitable } from "@/lib/services/comptes";
import {
  attendreEchec,
  attendreReussite,
  contexteDUn,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerContact,
  creerMissionEnBase,
  creerUtilisateur,
  porteLeNombre,
} from "../outils";

let numero = 0;
const unique = () => `${Date.now()}-${++numero}`;

describe("le choix et la composition (fonctions pures)", () => {
  it("une référence n'est nommée que citable ; sinon « un acteur de votre secteur »", () => {
    expect(choisirReference([], "Banque")).toBeNull();
    expect(choisirReference([{ nom: "Crédit Est", citable: false, memeNaf: true }], "Banque")).toMatchObject({
      texte: "un acteur de votre secteur (Banque)",
      cites: [],
      autres: 1,
    });
    expect(
      choisirReference(
        [
          { nom: "Zeta", citable: true, memeNaf: false },
          { nom: "Alpha", citable: true, memeNaf: true },
          { nom: "Beta", citable: false, memeNaf: true },
        ],
        null,
      ),
    ).toMatchObject({ texte: "Alpha, Zeta", autres: 1, appui: "NAF" });
  });

  it("les phrases suivent leurs appuis ; la générique seulement sans rien d'autre", () => {
    const sansRien = { compte: "Novalys", consultant: null, collegue: null, signal: null, reference: null, secteur: null, clientDepuis: null, note: null };
    expect(composerPhrases(MODELES_ACCROCHE_PAR_DEFAUT, sansRien)).toEqual([
      expect.objectContaining({ appui: expect.stringContaining("générique") }),
    ]);
    const phrases = composerPhrases(MODELES_ACCROCHE_PAR_DEFAUT, {
      ...sansRien,
      consultant: { prenom: "Julien", poste: "Data Engineer" },
      signal: { texte: "Recrute 3 data engineers", le: "28/11" },
      clientDepuis: "mars 2025",
    });
    expect(phrases.map((p) => p.texte)).toEqual([
      expect.stringContaining("Julien est chez vous comme Data Engineer"),
      expect.stringContaining("Recrute 3 data engineers"),
      expect.stringContaining("depuis mars 2025"),
    ]);
  });

  it("« 62.02A » et « 6202a » sont le même code NAF", () => {
    expect(cleNaf("62.02A")).toBe(cleNaf("6202a"));
    expect(cleNaf("informatique")).toBeNull();
  });
});

async function scene() {
  const moi = await creerUtilisateur("MANAGER", { prenom: "Moi" });
  const autre = await creerUtilisateur("MANAGER", { prenom: "Autre" });
  const naf = "62.02A";
  const appele = await db.compte.update({ where: { id: (await creerCompte(`Novalys ${unique()}`)).id }, data: { codeNaf: naf, proprietaireId: moi.id } });
  const contact = await creerContact({ email: `c-${unique()}@novalys.fr`, compteId: appele.id, proprietaireId: moi.id });
  await creerContact({ prenom: "Yves", nom: "Opposé", email: `y-${unique()}@novalys.fr`, compteId: appele.id, proprietaireId: moi.id, optOut: true });
  await creerContact({ email: `z-${unique()}@novalys.fr`, compteId: appele.id, proprietaireId: autre.id, optOut: true });

  const citable = await db.compte.update({
    where: { id: (await creerCompte(`Crédit Est ${unique()}`)).id },
    data: { codeNaf: "6202A", dejaClientAvantCrm: true, referenceCitable: true },
  });
  await db.compte.update({ where: { id: (await creerCompte(`Banque Discrète ${unique()}`)).id }, data: { codeNaf: naf, dejaClientAvantCrm: true } });

  // Une mission à moi, en cours chez le compte appelé ; une autre, hors de mon périmètre.
  const julien = await creerCandidatEnBase({ prenom: "Julien", proprietaireId: moi.id });
  const besoin = await creerBesoinEnBase({ compteId: appele.id, proprietaireId: moi.id, titre: "Data Engineer — socle client" });
  await creerMissionEnBase({ candidatId: julien.id, compteId: appele.id, besoinId: besoin.id, proprietaireId: moi.id, tjmVendu: 777 });
  await db.candidat.update({ where: { id: julien.id }, data: { statut: "CONSULTANT" } });
  await db.experienceCandidat.create({ data: { candidatId: julien.id, compteId: appele.id, entreprise: appele.nom, debut: "2020-01" } });
  const cache = await creerCandidatEnBase({ prenom: "Caché", proprietaireId: autre.id });
  const besoinAutre = await creerBesoinEnBase({ compteId: appele.id, proprietaireId: autre.id });
  await creerMissionEnBase({ candidatId: cache.id, compteId: appele.id, besoinId: besoinAutre.id, proprietaireId: autre.id });
  return { moi, autre, appele, contact, citable };
}

describe("le panneau « Pour accrocher »", () => {
  it("dit l'opposition d'abord, nomme la référence citable, le prénom visible, et aucun chiffre", async () => {
    const { moi, contact, citable } = await scene();
    const aide = attendreReussite(await lireAideAppel(contact.id, contexteDUn(moi)));

    expect(aide.opposition).toEqual({ contact: false, nommes: ["Yves Opposé"], horsPerimetre: 1 });
    expect(aide.reference).toMatchObject({ texte: citable.nom, appui: "NAF", autres: 1 });
    expect(aide.histoire?.missions).toEqual([expect.objectContaining({ consultant: "Julien", poste: "Data Engineer" })]);
    expect(aide.histoire?.missionsHorsPerimetre).toBe(1);
    expect(aide.phrases[0].texte).toContain("Julien est chez vous");
    const tout = JSON.stringify(aide);
    expect(tout).not.toContain("Caché");
    // Le consultant n'est cité que par son prénom, dans l'historique.
    expect(aide.personnes?.anciens ?? []).toEqual([]);
    // Le TJM vendu (777) n'est nulle part : ni comme nombre, ni dans une phrase.
    expect(porteLeNombre(aide, 777)).toBe(false);
    expect(tout).not.toMatch(/tjm|marge|cout/i);
  });

  it("une référence décochée n'est plus nommée", async () => {
    const { moi, contact, citable } = await scene();
    await db.compte.update({ where: { id: citable.id }, data: { referenceCitable: false } });
    const aide = attendreReussite(await lireAideAppel(contact.id, contexteDUn(moi)));
    expect(aide.reference?.texte).toBe("un acteur de votre secteur");
    expect(JSON.stringify(aide)).not.toContain(citable.nom);
    // La rubrique dit pourquoi le nom est masqué, et comment le montrer.
    expect(aide.referenceManquante).toContain("Référence citable");
  });

  it("« Un acteur de votre secteur » vide dit quelle donnée manque (recette du 04/12/2026)", async () => {
    const { moi, contact, appele } = await scene();
    expect(attendreReussite(await lireAideAppel(contact.id, contexteDUn(moi))).referenceManquante).toBeNull();
    await db.compte.update({ where: { id: appele.id }, data: { codeNaf: null, secteur: null } });
    const aide = attendreReussite(await lireAideAppel(contact.id, contexteDUn(moi)));
    expect(aide.reference).toBeNull();
    expect(aide.referenceManquante).toContain("ni code NAF ni secteur");

    expect(referenceManquante({ aUnCompte: true, naf: "62.02A", secteur: null, reference: null })).toContain("même code NAF");
    expect(referenceManquante({ aUnCompte: true, naf: null, secteur: "banque", reference: null })).toContain("pas de code NAF");
    expect(referenceManquante({ aUnCompte: false, naf: null, secteur: null, reference: null })).toContain("aucun compte");
  });

  it("un contact opposé : seule l'opposition, rien pour accrocher", async () => {
    const { moi, appele } = await scene();
    const oppose = await creerContact({ email: `o-${unique()}@novalys.fr`, compteId: appele.id, proprietaireId: moi.id, optOut: true });
    const aide = attendreReussite(await lireAideAppel(oppose.id, contexteDUn(moi)));
    expect(aide.opposition?.contact).toBe(true);
    expect(aide).toMatchObject({ reference: null, referenceManquante: null, histoire: null, personnes: null, signaux: [], phrases: [] });
  });

  it("un contact hors de mon périmètre est introuvable", async () => {
    const { autre, contact } = await scene();
    expect(attendreEchec(await lireAideAppel(contact.id, contexteDUn(autre))).code).toBe("INTROUVABLE");
  });
});

describe("la case « référence citable »", () => {
  it("le porteur la coche, journalisé ; un pair sans permission ne peut pas ; un prospect ne peut pas l'être", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const pair = await creerUtilisateur("MANAGER");
    const client = await db.compte.update({ where: { id: (await creerCompte(`Client ${unique()}`)).id }, data: { proprietaireId: moi.id, dejaClientAvantCrm: true } });

    attendreReussite(await declarerReferenceCitable(client.id, { referenceCitable: true }, contexteDUn(moi)));
    expect(await db.journalModification.count({ where: { objetId: client.id, champ: "referenceCitable" } })).toBe(1);
    expect(attendreEchec(await declarerReferenceCitable(client.id, { referenceCitable: false }, contexteDUn(pair))).code).toBe("DROIT");

    const prospect = await db.compte.update({ where: { id: (await creerCompte(`Prospect ${unique()}`)).id }, data: { proprietaireId: moi.id } });
    expect(attendreEchec(await declarerReferenceCitable(prospect.id, { referenceCitable: true }, contexteDUn(moi))).message).toContain("Seul un compte client");
  });

  it("un Founder la coche sur un compte qu'il ne porte pas", async () => {
    const founder = await creerUtilisateur("FOUNDER");
    const client = await db.compte.update({ where: { id: (await creerCompte(`Client ${unique()}`)).id }, data: { dejaClientAvantCrm: true } });
    const modifie = attendreReussite(await declarerReferenceCitable(client.id, { referenceCitable: true }, contexteDUn(founder)));
    expect(modifie.referenceCitable).toBe(true);
  });
});

describe("les phrases d'accroche", () => {
  it("se règlent avec la permission, journalisées ; sans elle, refus", async () => {
    const founder = await creerUtilisateur("COSMIC_FOUNDER");
    const manager = await creerUtilisateur("MANAGER");
    const phrases = { ...MODELES_ACCROCHE_PAR_DEFAUT, phraseGenerique: `« Où en sont vos projets ? » ${unique()}` };
    expect(attendreEchec(await modifierModelesAccroche(phrases, contexteDUn(manager))).code).toBe("DROIT");
    const lu = attendreReussite(await modifierModelesAccroche(phrases, contexteDUn(founder)));
    expect(lu.phraseGenerique).toBe(phrases.phraseGenerique);
    expect(await db.journalModification.count({ where: { objet: "MODELE_ACCROCHE", champ: "phraseGenerique" } })).toBeGreaterThan(0);
  });
});
