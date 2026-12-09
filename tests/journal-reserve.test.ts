/**
 * Lot 13 — Le journal des modifications réservé au COSMIC FOUNDER (règle 53).
 * Qui porte la permission, qui lit le journal d'une fiche, ce que fait
 * l'interrupteur éteint, et ce qui reste visible (l'export RGPD).
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { HABILITATIONS_INITIALES } from "@/lib/habilitations-initiales";
import { randomUUID } from "node:crypto";
import { lireJournalReserve, voitLeJournal } from "@/lib/services/journal";
import { lireJournalDesActions } from "@/lib/services/reclamations";
import { exporterTracesAcces, listerTracesAcces } from "@/lib/services/traces-acces";
import { exporterDonneesPersonne } from "@/lib/services/export-personne";
import { attendreEchec, attendreReussite, contexteDUn, creerCandidatEnBase, creerCompte, creerUtilisateur, enProduction, porteToutLeCatalogue } from "./outils";

describe("VOIR_JOURNAL n'est porté que par le COSMIC FOUNDER et Admin CRM", () => {
  it("dans les habilitations livrées", () => {
    for (const habilitation of HABILITATIONS_INITIALES) {
      expect(habilitation.permissions.includes("VOIR_JOURNAL"), habilitation.code).toBe(porteToutLeCatalogue(habilitation));
    }
  });

  it("par la règle elle-même : Admin CRM lit, Founder et Business Manager non", () => {
    expect(voitLeJournal(contexteDUn({ id: "x", code: "ADMIN_CRM" }))).toBe(true);
    expect(voitLeJournal(contexteDUn({ id: "x", code: "FOUNDER" }))).toBe(false);
    expect(voitLeJournal(contexteDUn({ id: "x", code: "MANAGER" }))).toBe(false);
  });

  it("dans la base, après la migration", async () => {
    const lignes = await db.permissionHabilitation.findMany({
      where: { permission: "VOIR_JOURNAL", habilitation: { code: { not: null } } },
      select: { habilitation: { select: { verrouillee: true, code: true } } },
    });
    expect(lignes.length).toBeGreaterThan(0);
    expect(lignes.every((ligne) => porteToutLeCatalogue(ligne.habilitation))).toBe(true);
  });
});

/** La production : `JOURNAL_RESERVE` y est éteint tant que Louis ne l'allume pas. */
const PRODUCTION = { ENVIRONNEMENT: "prod" };

async function compteAvecUnEvenement(auteurId: string) {
  const compte = await creerCompte(`Journal ${randomUUID().slice(0, 6)}`);
  await db.journalModification.create({
    data: {
      evenementId: randomUUID(),
      objet: "COMPTE",
      objetId: compte.id,
      action: "MODIFICATION",
      origine: "SAISIE",
      champ: "statut",
      ancienneValeur: "PROSPECT",
      nouvelleValeur: "CLIENT",
      auteurId,
    },
  });
  return compte;
}

describe("le journal d'une fiche (règle 53)", () => {
  it("le COSMIC FOUNDER le lit", async () => {
    const cosmic = await creerUtilisateur("COSMIC_FOUNDER");
    const compte = await compteAvecUnEvenement(cosmic.id);
    const journal = await lireJournalReserve("COMPTE", compte.id, contexteDUn(cosmic));
    expect(journal).not.toBeNull();
    expect(journal!.total).toBe(1);
  });

  it("Founder, Directeur et Manager ne le lisent pas : la carte n'existe pas pour eux", async () => {
    const cosmic = await creerUtilisateur("COSMIC_FOUNDER");
    const compte = await compteAvecUnEvenement(cosmic.id);
    for (const code of ["FOUNDER", "DIRECTEUR", "MANAGER", "RECRUTEUR", "ALTERNANT"]) {
      const qui = await creerUtilisateur(code);
      expect(await lireJournalReserve("COMPTE", compte.id, contexteDUn(qui)), code).toBeNull();
      expect(voitLeJournal(contexteDUn(qui)), code).toBe(false);
    }
  });

  it("en « voir comme », le COSMIC FOUNDER voit ce que voit la personne regardée : pas de journal", async () => {
    const cosmic = await creerUtilisateur("COSMIC_FOUNDER");
    const directeur = await creerUtilisateur("DIRECTEUR");
    const compte = await compteAvecUnEvenement(cosmic.id);
    const regarde = contexteDUn(directeur, {
      observateur: { utilisateurId: cosmic.id, prenom: "Louis", nom: "D", depuisLe: new Date() },
    });
    expect(await lireJournalReserve("COMPTE", compte.id, regarde)).toBeNull();
  });

  it("interrupteur éteint (production) : le journal se lit comme avant le lot", async () => {
    const cosmic = await creerUtilisateur("COSMIC_FOUNDER");
    const directeur = await creerUtilisateur("DIRECTEUR");
    const compte = await compteAvecUnEvenement(cosmic.id);
    // Allumé en production le 07/12/2026 : la règle éteinte s'éprouve à part.
    await enProduction(async () => {
      expect(voitLeJournal(contexteDUn(directeur), PRODUCTION)).toBe(true);
      expect(await lireJournalReserve("COMPTE", compte.id, contexteDUn(directeur), 20, PRODUCTION)).not.toBeNull();
    });
  });

  it("le journal des actions d'une réclamation suit la même règle", async () => {
    const directeur = await creerUtilisateur("DIRECTEUR");
    expect(await lireJournalDesActions(randomUUID(), contexteDUn(directeur))).toBeNull();
  });
});

describe("les traces d'accès demandent aussi VOIR_JOURNAL", () => {
  it("CONSULTER_TRACES_ACCES seul ne suffit plus : écran et export refusés", async () => {
    const cosmic = await creerUtilisateur("COSMIC_FOUNDER");
    const base = contexteDUn(cosmic);
    const permissions = new Set(base.habilitation.permissions);
    permissions.delete("VOIR_JOURNAL");
    const sansJournal = { ...base, habilitation: { ...base.habilitation, permissions } };
    expect(attendreEchec(await listerTracesAcces({}, sansJournal)).code).toBe("DROIT");
    expect(attendreEchec(await exporterTracesAcces({}, sansJournal)).code).toBe("DROIT");
    attendreReussite(await listerTracesAcces({}, base));
  });
});

describe("ce qui ne change pas", () => {
  it("l'export RGPD d'une personne garde son journal, même exporté par un Founder", async () => {
    const founder = await creerUtilisateur("FOUNDER");
    const candidat = await creerCandidatEnBase({ prenom: "Inès", nom: "Journal" });
    await db.journalModification.create({
      data: {
        evenementId: randomUUID(),
        objet: "CANDIDAT",
        objetId: candidat.id,
        action: "MODIFICATION",
        origine: "SAISIE",
        champ: "ville",
        ancienneValeur: null,
        nouvelleValeur: "Lyon",
        auteurId: founder.id,
      },
    });
    const donnees = attendreReussite(await exporterDonneesPersonne({ genre: "CANDIDAT", id: candidat.id }, contexteDUn(founder)));
    const journal = donnees.sections.find((section) => section.cle === "journal");
    expect(journal?.lignes.length ?? 0).toBeGreaterThan(0);
  });
});
