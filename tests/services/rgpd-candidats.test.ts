/**
 * RGPD des candidats, À LA MAIN : calcul de l'échéance, listes de l'écran de
 * conservation, renouvellement et prolongation, anonymisation complète et
 * réservée à l'ADMIN — et la preuve qu'aucun autre chemin n'anonymise ni
 * n'efface.
 */

import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { etatConservation, finDeConservation } from "@/lib/conservation";
import { formaterDate } from "@/lib/utils";
import { racineDocuments } from "@/lib/documents/stockage-local";
import * as rgpd from "@/lib/services/rgpd-candidats";
import * as candidats from "@/lib/services/candidats";
import * as documents from "@/lib/services/documents";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  contexteDuCode,
  creerCandidatEnBase,
  creerCompte,
  creerUtilisateur,
} from "../outils";

const MAINTENANT = new Date("2026-10-15T10:00:00Z");
const ADMIN = contexteDe(null, { ...contexteDuCode("COSMIC_FOUNDER") });

function ilYA(mois: number) {
  const date = new Date(MAINTENANT);
  date.setMonth(date.getMonth() - mois);
  return date;
}

const base = {
  dateCollecte: ilYA(30),
  dernierContactLe: null,
  consentementLe: null,
  conservationJusquau: null,
  consultantDepuisLe: null,
  anonymiseLe: null,
};

describe("calcul de l'échéance de conservation", () => {
  it("part du dernier contact, ou de la collecte pour un candidat jamais contacté", () => {
    expect(finDeConservation(base)).toEqual(new Date(ilYA(6)));
    expect(finDeConservation({ ...base, dernierContactLe: ilYA(10) })?.getTime()).toBe(
      new Date(ilYA(-14)).getTime(),
    );
  });

  it("repart d'un consentement plus récent, et cède à une prolongation plus lointaine", () => {
    expect(etatConservation({ ...base, consentementLe: ilYA(1) }, MAINTENANT)).toBe("EN_COURS");
    expect(
      etatConservation({ ...base, conservationJusquau: new Date("2027-06-01") }, MAINTENANT),
    ).toBe("EN_COURS");
    expect(etatConservation(base, MAINTENANT)).toBe("ECHUE");
  });

  it("ne concerne ni un consultant, ni une fiche déjà anonymisée", () => {
    expect(finDeConservation({ ...base, consultantDepuisLe: ilYA(1) })).toBeNull();
    expect(finDeConservation({ ...base, anonymiseLe: ilYA(1) })).toBeNull();
  });
});

describe("écran de conservation", () => {
  it("liste les échus et les échéances proches, pour un ADMIN seulement", async () => {
    const echu = await creerCandidatEnBase();
    await db.candidat.update({ where: { id: echu.id }, data: { dateCollecte: ilYA(25) } });
    const bientot = await creerCandidatEnBase();
    await db.candidat.update({ where: { id: bientot.id }, data: { dateCollecte: ilYA(23) } });
    const recent = await creerCandidatEnBase();

    const listes = attendreReussite(await rgpd.listerConservation(ADMIN, MAINTENANT));
    expect(listes.echus.map((ligne) => ligne.id)).toEqual([echu.id]);
    expect(listes.bientot.map((ligne) => ligne.id)).toEqual([bientot.id]);
    expect([...listes.echus, ...listes.bientot].some((ligne) => ligne.id === recent.id)).toBe(false);

    // Toutes les habilitations livrées, SAUF celle qui porte GERER_RGPD.
    for (const code of ["DIRECTEUR", "RESPONSABLE", "MANAGER", "RECRUTEUR", "ALTERNANT"]) {
      attendreEchec(
        await rgpd.listerConservation(contexteDe(null, contexteDuCode(code)), MAINTENANT),
      );
    }
  });
});

describe("renouveler, prolonger", () => {
  it("un consentement renouvelé repart pour 24 mois, et se journalise", async () => {
    const candidat = await creerCandidatEnBase();
    // LA COLLECTE EST VIEILLIE EXPRÈS : le point de départ est le plus récent
    // du dernier contact (ou de la collecte) et du consentement. Avec une
    // fiche créée aujourd'hui, c'est la collecte qui gagnait, et ce test
    // n'attendait pas 24 mois après le consentement mais 24 mois après le jour
    // où on le lançait — il est passé au rouge tout seul au changement de mois.
    await db.candidat.update({
      where: { id: candidat.id },
      data: { dateCollecte: new Date("2024-01-15T00:00:00.000Z") },
    });

    attendreReussite(
      await rgpd.renouvelerConsentement(
        candidat.id,
        { consentementLe: "2026-10-01", consentementMoyen: "Réponse à notre email" },
        ADMIN,
      ),
    );

    const apres = await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } });
    // Comparé en heure de Paris, pas en UTC : minuit du 1er octobre vaut
    // 22 heures le 30 septembre en temps universel, et un `toISOString`
    // tronqué aurait annoncé septembre — faux d'un mois, pour une donnée
    // qu'on présente à la CNIL.
    expect(formaterDate(finDeConservation(apres))).toBe("1 oct. 2028");
    expect(
      await db.journalModification.count({ where: { objetId: candidat.id, champ: "consentementLe" } }),
    ).toBe(1);
  });

  it("refuse un consentement daté du futur, ou sans moyen", async () => {
    const candidat = await creerCandidatEnBase();
    attendreEchec(
      await rgpd.renouvelerConsentement(candidat.id, { consentementLe: "2099-01-01", consentementMoyen: "Email" }, ADMIN),
    );
    attendreEchec(await rgpd.renouvelerConsentement(candidat.id, { consentementLe: "2026-10-01" }, ADMIN));
  });

  it("exige un motif, et une date au-delà de l'échéance actuelle", async () => {
    const candidat = await creerCandidatEnBase();

    const sansMotif = attendreEchec(
      await rgpd.prolongerConservation(candidat.id, { conservationJusquau: "2099-01-01", conservationMotif: "" }, ADMIN),
    );
    expect(sansMotif.erreurs?.conservationMotif).toBeDefined();

    // Collecté aujourd'hui : l'échéance est dans 24 mois, 2027 n'est pas plus loin.
    const tropTot = attendreEchec(
      await rgpd.prolongerConservation(
        candidat.id,
        { conservationJusquau: "2027-01-01", conservationMotif: "Process en cours chez un client" },
        ADMIN,
      ),
    );
    expect(tropTot.message).toMatch(/rien à prolonger/);

    attendreReussite(
      await rgpd.prolongerConservation(
        candidat.id,
        { conservationJusquau: "2030-01-01", conservationMotif: "Process en cours chez un client" },
        ADMIN,
      ),
    );
  });

  it("refuse de prolonger une fiche archivée (lecture seule)", async () => {
    const candidat = await creerCandidatEnBase();
    await db.candidat.update({ where: { id: candidat.id }, data: { archiveLe: new Date() } });

    const refus = attendreEchec(
      await rgpd.prolongerConservation(
        candidat.id,
        { conservationJusquau: "2030-01-01", conservationMotif: "Process en cours chez un client" },
        ADMIN,
      ),
    );
    expect(refus.message).toMatch(/archivé/);
  });
});

/** Un candidat avec tout ce que l'anonymisation doit traiter. */
async function candidatComplet() {
  const recruteur = await creerUtilisateur("RECRUTEUR");
  const candidat = await creerCandidatEnBase({
    prenom: "Léa",
    nom: "Fontaine",
    email: "lea@exemple.test",
    telephone: "06 12 34 56 78",
    linkedinUrl: "https://www.linkedin.com/in/lea-fontaine",
    competences: "Spark, ancienne de Nova Retail",
    localisation: "Lyon",
    proprietaireId: recruteur.id,
  });
  await db.candidat.update({ where: { id: candidat.id }, data: { notes: "Très bon contact" } });

  const document = attendreReussite(
    await documents.deposerDocument(
      { candidatId: candidat.id, type: "CV" },
      { nom: "CV Léa Fontaine.pdf", tailleOctets: 20, contenu: new TextEncoder().encode("%PDF-1.7\nfaux CV") },
      contexteDe(recruteur.id),
    ),
  );
  const activite = await db.activite.create({
    data: { type: "APPEL", sujet: "Appel avec Léa", compteRendu: "Elle quitte Nova Retail", candidatId: candidat.id },
  });
  const tache = await db.tache.create({
    data: { titre: "Rappeler Léa", description: "Après son préavis", echeanceLe: MAINTENANT, candidatId: candidat.id },
  });
  const entretien = await db.entretien.create({
    data: {
      candidatId: candidat.id,
      niveau: 1,
      dateEntretien: MAINTENANT,
      compteRendu: "Léa a un excellent niveau",
      avis: "GO",
    },
  });
  const compte = await creerCompte();
  const besoin = await db.besoin.create({ data: { titre: "Data Engineer", compteId: compte.id } });
  const positionnement = await db.positionnement.create({
    data: { besoinId: besoin.id, candidatId: candidat.id, notes: "Léa connaît le manager" },
  });
  await db.journalModification.createMany({
    data: [
      { evenementId: "e1", objet: "CANDIDAT", objetId: candidat.id, action: "MODIFICATION", champ: "email", ancienneValeur: "lea.perso@exemple.test", nouvelleValeur: "lea@exemple.test" },
      { evenementId: "e2", objet: "ACTIVITE", objetId: activite.id, action: "MODIFICATION", champ: "sujet", ancienneValeur: "Appel Léa", nouvelleValeur: "Appel avec Léa" },
    ],
  });

  return { candidat, document, activite, tache, entretien, positionnement };
}

describe("anonymisation", () => {
  it("efface l'identité, les textes libres, les fichiers et les valeurs du journal — et garde le reste", async () => {
    const { candidat, document, activite, tache, entretien, positionnement } = await candidatComplet();
    const cheminFichier = path.join(racineDocuments(), document.cleStockage);
    expect(existsSync(cheminFichier)).toBe(true);

    attendreReussite(await rgpd.anonymiserCandidat(candidat.id, ADMIN, MAINTENANT));

    const apres = await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } });
    expect(apres).toMatchObject({
      prenom: rgpd.PRENOM_ANONYME,
      nom: rgpd.NOM_ANONYME,
      email: null,
      telephone: null,
      linkedinUrl: null,
      competences: null,
      localisation: null,
      notes: null,
      cleTelephone: null,
      cleLinkedin: null,
      cleNom: "",
      anonymiseLe: MAINTENANT,
      // Ce qui fait les chiffres du recrutement reste.
      etape: candidat.etape,
      statut: candidat.statut,
      source: candidat.source,
    });

    expect(await db.activite.findUniqueOrThrow({ where: { id: activite.id } })).toMatchObject({
      sujet: "Échange anonymisé",
      compteRendu: null,
    });
    expect(await db.tache.findUniqueOrThrow({ where: { id: tache.id } })).toMatchObject({ description: null });
    expect((await db.entretien.findUniqueOrThrow({ where: { id: entretien.id } })).compteRendu).not.toContain("Léa");
    expect((await db.entretien.findUniqueOrThrow({ where: { id: entretien.id } })).avis).toBe("GO");
    expect((await db.positionnement.findUniqueOrThrow({ where: { id: positionnement.id } })).notes).toBeNull();

    // Le fichier a disparu du disque ; la fiche Document reste, sans nom.
    expect(existsSync(cheminFichier)).toBe(false);
    expect(await db.document.findUniqueOrThrow({ where: { id: document.id } })).toMatchObject({
      nomFichier: "document-anonymise",
      fichierEffaceLe: MAINTENANT,
      // Lot « Recherche de profils par l'IA » : le texte lu part avec le fichier.
      texteCv: null,
      // Import CV robuste : l'empreinte du fichier aussi.
      empreinteContenu: null,
    });
    // Refusé pour l'anonymisation, pas pour un droit : le lecteur est fondateur.
    expect(attendreEchec(await documents.lireDocument(document.id, contexteDe("lecteur-rgpd"))).message).toContain(
      "effacé",
    );

    // Le journal garde QUI et QUAND, plus jamais QUOI.
    const valeurs = await db.journalModification.findMany({
      where: { objetId: { in: [candidat.id, activite.id] }, champ: { not: null } },
    });
    expect(valeurs.length).toBeGreaterThan(0);
    expect(valeurs.every((ligne) => ligne.ancienneValeur === null && ligne.nouvelleValeur === null)).toBe(true);
    expect(
      await db.journalModification.count({ where: { objetId: candidat.id, action: "ANONYMISATION" } }),
    ).toBe(1);

    // Plus rien ne « ressemble » à la personne : elle peut revenir, comme une inconnue.
    const doublons = attendreReussite(
      await candidats.chercherDoublonsCandidat({
        email: "lea@exemple.test",
        telephone: "0612345678",
        prenom: "Léa",
        nom: "Fontaine",
      }, contexteDe(null)),
    );
    expect(doublons).toEqual([]);
  });

  it("est réservée à l'ADMIN", async () => {
    const candidat = await creerCandidatEnBase();
    for (const code of ["DIRECTEUR", "RESPONSABLE", "MANAGER", "RECRUTEUR", "ALTERNANT"]) {
      attendreEchec(
        await rgpd.anonymiserCandidat(candidat.id, contexteDe(null, contexteDuCode(code))),
      );
    }
    expect((await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } })).anonymiseLe).toBeNull();
  });

  it("refuse un consultant : ses données relèvent du contrat de travail", async () => {
    const candidat = await creerCandidatEnBase();
    await db.candidat.update({ where: { id: candidat.id }, data: { consultantDepuisLe: new Date() } });

    const refus = attendreEchec(await rgpd.anonymiserCandidat(candidat.id, ADMIN));
    expect(refus.message).toMatch(/consultant/);
  });

  it("est idempotente : la refaire ne change rien", async () => {
    const candidat = await creerCandidatEnBase();
    attendreReussite(await rgpd.anonymiserCandidat(candidat.id, ADMIN));
    const second = attendreReussite(await rgpd.anonymiserCandidat(candidat.id, ADMIN));

    expect(second.dejaAnonymise).toBe(true);
    expect(
      await db.journalModification.count({ where: { objetId: candidat.id, action: "ANONYMISATION" } }),
    ).toBe(1);
  });

  it("traite une sélection et dit pourquoi un candidat a été refusé", async () => {
    const a = await creerCandidatEnBase();
    const b = await creerCandidatEnBase();
    await db.candidat.update({ where: { id: b.id }, data: { statut: "CONSULTANT" } });

    const bilan = attendreReussite(await rgpd.anonymiserSelection({ ids: [a.id, b.id] }, ADMIN));
    expect(bilan.anonymises).toBe(1);
    expect(bilan.refus).toEqual([{ id: b.id, motif: expect.stringMatching(/consultant/) }]);
  });

  it("une fiche anonymisée ne se modifie plus", async () => {
    const candidat = await creerCandidatEnBase();
    attendreReussite(await rgpd.anonymiserCandidat(candidat.id, ADMIN));

    const refus = attendreEchec(
      await candidats.modifierCandidat(candidat.id, { prenom: "Léa", nom: "Fontaine" }, ADMIN),
    );
    expect(refus.message).toMatch(/anonymisé/);
  });
});

describe("aucun autre chemin n'anonymise ni n'efface", () => {
  it("archiver un candidat ne touche ni à ses données ni à ses fichiers", async () => {
    const { candidat, document } = await candidatComplet();

    attendreReussite(await candidats.archiverCandidat(candidat.id, ADMIN));

    const apres = await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } });
    expect(apres).toMatchObject({ prenom: "Léa", email: "lea@exemple.test", anonymiseLe: null });
    expect(existsSync(path.join(racineDocuments(), document.cleStockage))).toBe(true);
  });

  it("une conservation échue n'est jamais traitée toute seule", async () => {
    const candidat = await creerCandidatEnBase({ email: "ancien@exemple.test" });
    await db.candidat.update({ where: { id: candidat.id }, data: { dateCollecte: ilYA(40) } });

    // Lire l'écran, la fiche ou les listes ne déclenche rien.
    attendreReussite(await rgpd.listerConservation(ADMIN));

    const apres = await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } });
    expect(apres).toMatchObject({ email: "ancien@exemple.test", anonymiseLe: null });
  });
});
