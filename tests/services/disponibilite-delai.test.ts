/**
 * =============================================================================
 *  (a) La disponibilité d'un candidat en DÉLAI (décision de Louis du 29/12/2026)
 * =============================================================================
 *  L'entrée principale est un délai (Immédiate · Sous 1 mois · Sous 3 mois ·
 *  Sous 6 mois · Au-delà de 6 mois) ; la date précise reste facultative et
 *  prime. Tout ce qui lit la disponibilité continue de marcher : filtres,
 *  correspondances d'un besoin, suivi — avec une date INDICATIVE, dite
 *  approximative, jamais un zéro ni un plantage.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { addDays } from "date-fns";
import { db } from "@/lib/db";
import { formaterDate } from "@/lib/utils";
import { DELAIS_DISPONIBILITE } from "@/lib/referentiels";
import {
  disponibiliteDe,
  disponibiliteRenseignee,
  disponibleAvant,
  libelleDisponibilite,
} from "@/lib/disponibilite";
import { lireDisponibilite } from "@/lib/import/moteur-import-candidats";
import { creerCandidat, listerCandidats, listerSuiviCandidats, modifierCandidat, modifierChampCandidat } from "@/lib/services/candidats";
import * as positionnements from "@/lib/services/positionnements";
import { ligneDeSuivi } from "@/lib/suivi-candidats";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  contexteDUn,
  creerCandidatEnBase,
  creerCompte,
  creerUtilisateur,
  joindreDocument,
  unique,
} from "../outils";

const SAISI_LE = new Date("2026-12-01T10:00:00");
const fiche = (delai: string | null, disponibleLe: Date | null = null, poseLe: Date | null = SAISI_LE) => ({
  disponibleLe,
  delaiDisponibilite: delai,
  delaiDisponibilitePoseLe: delai ? poseLe : null,
});

describe("le calcul pur", () => {
  it("la date précise prime ; un délai donne une date indicative depuis le jour de sa saisie", () => {
    const precise = new Date("2027-01-15T00:00:00");
    expect(disponibiliteDe(fiche("SOUS_6_MOIS", precise))).toEqual({ date: precise, approximative: false, delai: "SOUS_6_MOIS" });
    expect(disponibiliteDe(fiche("SOUS_1_MOIS"))).toEqual({ date: addDays(SAISI_LE, 30), approximative: true, delai: "SOUS_1_MOIS" });
    expect(disponibiliteDe(fiche("IMMEDIATE")).date).toEqual(SAISI_LE);
  });

  it("sans rien : aucune date, jamais aujourd'hui ni zéro ; un délai sans date de saisie ne s'invente pas de date", () => {
    expect(disponibiliteDe(fiche(null))).toEqual({ date: null, approximative: false, delai: null });
    expect(disponibiliteDe(fiche("SOUS_3_MOIS", null, null))).toEqual({ date: null, approximative: false, delai: "SOUS_3_MOIS" });
    expect(libelleDisponibilite(fiche(null))).toBeNull();
    expect(libelleDisponibilite(fiche("SOUS_3_MOIS", null, null))).toBe("Sous 3 mois");
    expect(disponibleAvant(fiche(null), new Date("2099-01-01"))).toBe(false);
  });

  it("l'écran dit l'approximation", () => {
    expect(libelleDisponibilite(fiche("IMMEDIATE"))).toBe("Immédiate");
    expect(libelleDisponibilite(fiche("SOUS_3_MOIS"))).toBe(`Sous 3 mois · ≈ ${formaterDate(addDays(SAISI_LE, 90))}`);
    expect(libelleDisponibilite(fiche("AU_DELA_6_MOIS"))).toMatch(/^Au-delà de 6 mois · ≈ pas avant le /);
    expect(libelleDisponibilite(fiche("SOUS_3_MOIS", new Date("2027-02-01T00:00:00")))).toBe(formaterDate(new Date("2027-02-01T00:00:00")));
  });

  it("un délai seul suffit à dire la disponibilité renseignée (rappel de l'EC1)", () => {
    expect(disponibiliteRenseignee(fiche("SOUS_1_MOIS"))).toBe(true);
    expect(disponibiliteRenseignee(fiche(null))).toBe(false);
    expect(disponibiliteRenseignee({ disponibleLe: new Date(), delaiDisponibilite: null })).toBe(true);
  });

  it("l'import lit un délai ou une date, sans inventer de date pour un délai", () => {
    expect(lireDisponibilite("Immédiate")).toEqual({ date: null, delai: "IMMEDIATE" });
    expect(lireDisponibilite("ASAP")).toEqual({ date: null, delai: "IMMEDIATE" });
    expect(lireDisponibilite("sous 3 mois")).toEqual({ date: null, delai: "SOUS_3_MOIS" });
    expect(lireDisponibilite("Préavis de 1 mois")).toEqual({ date: null, delai: "SOUS_1_MOIS" });
    expect(lireDisponibilite("6 mois")).toEqual({ date: null, delai: "SOUS_6_MOIS" });
    expect(lireDisponibilite("Au-delà de 6 mois")).toEqual({ date: null, delai: "AU_DELA_6_MOIS" });
    expect(lireDisponibilite("15/01/2027").date?.getFullYear()).toBe(2027);
    expect(lireDisponibilite("15/01/2027").delai).toBeNull();
  });
});

describe("la saisie", () => {
  it("se choisit sur place, journalisée ; le jour de saisie ne glisse pas tant que le délai ne change pas", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const candidat = await creerCandidatEnBase({ proprietaireId: moi.id });
    const jour1 = new Date("2026-12-01T09:00:00");
    const jour2 = new Date("2026-12-10T09:00:00");

    attendreReussite(await modifierChampCandidat(candidat.id, { champ: "delaiDisponibilite", valeur: "SOUS_3_MOIS" }, contexteDUn(moi), jour1));
    let relu = await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } });
    expect([relu.delaiDisponibilite, relu.delaiDisponibilitePoseLe]).toEqual(["SOUS_3_MOIS", jour1]);
    expect(await db.journalModification.count({ where: { objetId: candidat.id, champ: "delaiDisponibilite" } })).toBe(1);

    // La fiche complète réenregistrée avec le même délai : la date indicative reste.
    attendreReussite(
      await modifierCandidat(candidat.id, { prenom: candidat.prenom, nom: candidat.nom, proprietaireId: moi.id, delaiDisponibilite: "SOUS_3_MOIS" }, contexteDUn(moi), jour2),
    );
    relu = await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } });
    expect(relu.delaiDisponibilitePoseLe).toEqual(jour1);

    // Un autre délai repart du jour de la saisie ; vide, tout s'efface.
    attendreReussite(await modifierChampCandidat(candidat.id, { champ: "delaiDisponibilite", valeur: "IMMEDIATE" }, contexteDUn(moi), jour2));
    relu = await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } });
    expect(relu.delaiDisponibilitePoseLe).toEqual(jour2);
    attendreReussite(await modifierChampCandidat(candidat.id, { champ: "delaiDisponibilite", valeur: "" }, contexteDUn(moi), jour2));
    relu = await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } });
    expect([relu.delaiDisponibilite, relu.delaiDisponibilitePoseLe]).toEqual([null, null]);

    attendreEchec(await modifierChampCandidat(candidat.id, { champ: "delaiDisponibilite", valeur: "DEMAIN" }, contexteDUn(moi)));
  });

  it("à la création, le délai part du jour de la saisie ; la date précise reste facultative", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const cree = attendreReussite(
      await creerCandidat({ prenom: "Délai", nom: `Seul${unique()}`, delaiDisponibilite: "SOUS_1_MOIS", source: "LINKEDIN" }, contexteDUn(moi)),
    );
    expect(cree.disponibleLe).toBeNull();
    expect(cree.delaiDisponibilite).toBe("SOUS_1_MOIS");
    expect(cree.delaiDisponibilitePoseLe).not.toBeNull();
  });
});

describe("les lecteurs gardent une information cohérente", () => {
  it("le filtre « disponible sous N jours » lit la date indicative — et range comme le calcul en mémoire", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const maintenant = new Date("2026-12-29T10:00:00");
    const marque = `Dispo${unique()}`;
    const cas = [
      fiche("IMMEDIATE", null, new Date("2026-12-20T10:00:00")),
      fiche("SOUS_1_MOIS", null, new Date("2026-12-20T10:00:00")),
      fiche("SOUS_3_MOIS", null, new Date("2026-12-20T10:00:00")),
      fiche("SOUS_6_MOIS", null, new Date("2026-08-01T10:00:00")),
      fiche("AU_DELA_6_MOIS", null, new Date("2026-12-20T10:00:00")),
      fiche("AU_DELA_6_MOIS", new Date("2027-01-05T00:00:00")),
      fiche(null),
    ];
    const ids: string[] = [];
    for (const donnees of cas) {
      const candidat = await creerCandidatEnBase({ nom: marque, proprietaireId: moi.id });
      await db.candidat.update({ where: { id: candidat.id }, data: donnees });
      ids.push(candidat.id);
    }
    for (const jours of [30, 90]) {
      const { lignes } = await listerCandidats({ recherche: marque, disponibleSousJours: jours }, contexteDUn(moi), maintenant);
      const attendus = ids.filter((_, rang) => disponibleAvant(cas[rang], addDays(maintenant, jours)));
      expect(lignes.map((ligne) => ligne.id).sort()).toEqual([...attendus].sort());
    }
    // Sans aucune disponibilité, jamais dans un filtre de disponibilité.
    const { lignes } = await listerCandidats({ recherche: marque, disponibleSousJours: 90 }, contexteDUn(moi), maintenant);
    expect(lignes.map((ligne) => ligne.id)).not.toContain(ids[6]);
    expect(lignes.map((ligne) => ligne.id)).toContain(ids[0]);
  });

  it("chaque délai du référentiel a ses jours (aucun délai sans date indicative)", () => {
    for (const delai of DELAIS_DISPONIBILITE) expect(Number.isInteger(delai.jours)).toBe(true);
  });

  it("le suivi affiche la date indicative, marquée approximative, et trie avec elle", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const marque = `Suivi${unique()}`;
    const tot = await creerCandidatEnBase({ nom: `${marque}A`, proprietaireId: moi.id });
    const tard = await creerCandidatEnBase({ nom: `${marque}B`, proprietaireId: moi.id });
    const rien = await creerCandidatEnBase({ nom: `${marque}C`, proprietaireId: moi.id });
    await db.candidat.update({ where: { id: tot.id }, data: fiche("IMMEDIATE") });
    await db.candidat.update({ where: { id: tard.id }, data: fiche("SOUS_6_MOIS") });
    await db.candidat.update({ where: { id: rien.id }, data: fiche(null) });

    const suivi = await listerSuiviCandidats({ recherche: marque, tri: "dispo", sens: "asc" }, contexteDUn(moi));
    expect(suivi.lignes.map((ligne) => ligne.id)).toEqual([tot.id, tard.id, rien.id]);
    const lignes = suivi.lignes.map((ligne) => ligneDeSuivi(ligne, (code) => code));
    expect(lignes[1].disponibleLe).toEqual(addDays(SAISI_LE, 180));
    expect(lignes[1].disponibiliteApproximative).toBe(true);
    expect(lignes[2].disponibleLe).toBeNull();
  });

  it("les correspondances d'un besoin comptent un délai « Immédiate » comme disponible, approximativement", async () => {
    const marque = Math.random().toString(36).slice(2, 8);
    const compte = await creerCompte();
    const besoin = await db.besoin.create({
      data: { titre: "Profil rare", compteId: compte.id, competences: `qwz${marque}`, entite: "mistral" },
    });
    const candidat = await creerCandidatEnBase({ competences: `qwz${marque}` });
    await joindreDocument(candidat.id, "CV");
    await db.candidat.update({ where: { id: candidat.id }, data: fiche("IMMEDIATE", null, new Date()) });

    const { profils } = attendreReussite(await positionnements.lireCorrespondances(besoin.id, contexteDe(null)));
    const profil = profils.find((p) => p.candidat.id === candidat.id)!;
    expect(profil.raisons).toContain("disponible");
    expect(profil.candidat.disponibiliteApproximative).toBe(true);
    expect(profil.candidat.disponibleLe).not.toBeNull();
  });
});
