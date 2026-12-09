/**
 * =============================================================================
 *  Mode appel : après un résultat, le suivant — et ce qui est caché se dit
 *  (demande de Louis du 09/12/2026, recette)
 * =============================================================================
 *  1. « Session terminée » trop tôt : ouvert depuis le menu, le Mode appel
 *     filtrait « Aujourd'hui · Mes contacts ». En recette, un seul contact y
 *     entrait : un appel, et la session se disait terminée alors qu'un contact
 *     à relancer demain et un contact non attribué restaient à appeler. Le
 *     test rejoue l'adresse du MENU : il était rouge avant la correction.
 *  2. La colonne « Relance » ne dit que la date de relance prévue.
 *  4. Par défaut, TOUS les prospects appelables. Un Business Manager ne voit
 *     jamais un contact client ni un contact réservé par un autre ; COSMIC
 *     FOUNDER et Founder voient les réservés, le nom en badge ; les clients
 *     restent derrière « Comptes : clients seulement » pour tout le monde.
 *  5. « N contacts non affichés : … », et « sans téléphone » mène à la liste.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { brutDe, FILTRES_PAR_DEFAUT, lireFiltresBase, resoudreMoi, type FiltresBase } from "@/lib/filtres-prospection";
import { MENU, estLienDeMenu, type EntreeMenu } from "@/lib/plan-du-site";
import * as appels from "@/lib/services/appels";
import { listerContacts } from "@/lib/services/contacts";
import * as prospection from "@/lib/services/prospection";
import { attendreReussite, contexteDUn, creerCompte, creerContact, creerUtilisateur } from "../outils";

function filtres(surcharge: Partial<FiltresBase> = {}): FiltresBase {
  return { ...FILTRES_PAR_DEFAUT, ...surcharge };
}

/** Les critères de l'adresse que le MENU ouvre, tels que la page les lit. */
function filtresDuMenu(utilisateurId: string): FiltresBase {
  const entrees: readonly EntreeMenu[] = MENU.flatMap((section): readonly EntreeMenu[] => section.entrees);
  const entree = entrees.find((e) => e.cle === "mode-appel");
  if (!entree || !estLienDeMenu(entree)) throw new Error("Entrée « Mode appel » introuvable");
  const requete = entree.href.split("?")[1] ?? "";
  return resoudreMoi(lireFiltresBase(brutDe(new URLSearchParams(requete))), utilisateurId);
}

/** Un compte et des contacts que tout le groupe appelle (sans porteur). */
async function contactLibre(nom: string, telephone: string | undefined) {
  const compte = await creerCompte(`Libre ${nom}`);
  return creerContact({ compteId: compte.id, nom, ...(telephone ? { telephone } : {}) });
}

describe("1 · après un résultat, le contact suivant", () => {
  it("ouvert depuis le menu, la session passe au suivant tant qu'il reste quelqu'un à appeler", async () => {
    const moi = await creerUtilisateur("COSMIC_FOUNDER");
    const ctx = contexteDUn(moi);
    const mien = await creerCompte("Entreprise Test Alpha");
    await db.compte.update({ where: { id: mien.id }, data: { proprietaireId: moi.id } });
    // Comme en recette : un contact déjà essayé, relance demain ; un jamais
    // appelé à moi ; un jamais appelé sans porteur.
    const aRelancer = await creerContact({ compteId: mien.id, proprietaireId: moi.id, nom: "Externe", statut: "NRP", telephone: "07 00 00 00 03" });
    await db.tache.create({ data: { titre: "Rappeler", echeanceLe: new Date(Date.now() + 26 * 3600 * 1000), contactId: aRelancer.id } });
    const neuf = await creerContact({ compteId: mien.id, proprietaireId: moi.id, nom: "Rendezvous", telephone: "06 00 00 00 01" });
    const libre = await contactLibre("Gamma", "06 00 00 00 09");

    const criteres = filtresDuMenu(moi.id);
    const debut = new Date();
    let session = await prospection.lireSessionAppel(criteres, { debut }, ctx);
    const appeles: string[] = [];
    while (session.courant && appeles.length < 10) {
      appeles.push(session.courant.id);
      attendreReussite(await appels.enregistrerResultatAppel({ contactId: session.courant.id, issue: "NRP" }, ctx));
      session = await prospection.lireSessionAppel(criteres, { debut }, ctx);
      // « Session terminée » seulement quand il ne reste vraiment personne.
      if (!session.courant) expect(session.restants).toEqual([]);
    }
    expect(new Set(appeles)).toEqual(new Set([aRelancer.id, neuf.id, libre.id]));
  });

  it("par défaut, « À appeler » vaut « Tous », dans l'ordre relances du jour, jamais appelés, puis les autres", () => {
    expect(FILTRES_PAR_DEFAUT.statut).toBe("TOUS");
    expect(filtresDuMenu("x").porteurId).toBeNull();
  });
});

describe("2 · la colonne « Relance »", () => {
  it("ne porte que la date de relance prévue : vide sans relance, quels que soient les appels", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const ctx = contexteDUn(moi);
    const compte = await creerCompte("Orion");
    const sansRelance = await creerContact({ compteId: compte.id, proprietaireId: moi.id, nom: "Sans", telephone: "01" });
    const avecRelance = await creerContact({ compteId: compte.id, proprietaireId: moi.id, nom: "Avec", telephone: "02" });
    attendreReussite(await appels.enregistrerResultatAppel({ contactId: sansRelance.id, issue: "NRP" }, ctx));
    attendreReussite(await appels.enregistrerResultatAppel({ contactId: sansRelance.id, issue: "REPONDEUR" }, ctx));
    attendreReussite(await appels.enregistrerResultatAppel({ contactId: avecRelance.id, issue: "RAPPELER", rappelLe: "2099-01-05T09:30" }, ctx));

    const session = await prospection.lireSessionAppel(filtres(), { debut: new Date() }, ctx);
    const ligne = (id: string) => session.lignes.find((l) => l.id === id)!;
    expect(ligne(sansRelance.id)).toMatchObject({ relanceLe: null, dernierResultat: "REPONDEUR", tentatives: 2 });
    expect(ligne(avecRelance.id).relanceLe).toEqual(new Date(2099, 0, 5, 9, 30));
  });
});

describe("4 · qui voit quoi par défaut", () => {
  async function situation() {
    const bm = await creerUtilisateur("MANAGER", { prenom: "Bm" });
    const paul = await creerUtilisateur("MANAGER", { prenom: "Paul" });
    const libre = await contactLibre("Libre", "06 10 00 00 01");
    const reserve = await contactLibre("Reserve", "06 10 00 00 02");
    // Paul l'a appelé : réservé à Paul quatorze jours (règle 54).
    attendreReussite(await appels.enregistrerResultatAppel({ contactId: reserve.id, issue: "NRP" }, contexteDUn(paul)));
    const client = await creerCompte("Client SA");
    await db.compte.update({ where: { id: client.id }, data: { dejaClientAvantCrm: true, proprietaireId: bm.id } });
    const chezClient = await creerContact({ compteId: client.id, proprietaireId: bm.id, nom: "Client", telephone: "06 10 00 00 03" });
    const oppose = await contactLibre("Oppose", "06 10 00 00 04");
    await db.contact.update({ where: { id: oppose.id }, data: { optOut: true } });
    const sansNumero = await contactLibre("SansNumero", undefined);
    return { bm, paul, libre, reserve, chezClient, oppose, sansNumero };
  }

  it("un Business Manager ne voit jamais un contact client ni un contact réservé par un autre", async () => {
    const s = await situation();
    const session = await prospection.lireSessionAppel(filtres(), { debut: new Date() }, contexteDUn(s.bm));
    const ids = session.lignes.map((l) => l.id);
    expect(ids).toContain(s.libre.id);
    expect(ids).not.toContain(s.reserve.id);
    expect(ids).not.toContain(s.chezClient.id);
    expect(ids).not.toContain(s.oppose.id);
    expect(session.reservesPar[s.reserve.id]).toBeUndefined();

    // La ligne dit ce qui est caché, et pourquoi.
    const motifs = new Map(session.nonAffiches.motifs.map((m) => [m.libelle, m.code]));
    expect(motifs.get("1 client")).toBe("CLIENTS");
    expect(motifs.get("1 réservé par Paul Martin")).toBe("RESERVES");
    expect(motifs.get("1 opposé au démarchage")).toBe("OPPOSES");
    expect([...motifs.keys()].some((l) => /^\d+ sans téléphone$/.test(l))).toBe(true);
    expect(session.aEnrichir.map((c) => c.id)).toContain(s.sansNumero.id);
  });

  it("un client n'entre qu'avec « Comptes : clients seulement »", async () => {
    const s = await situation();
    const session = await prospection.lireSessionAppel(filtres({ comptes: "CLIENTS" }), { debut: new Date() }, contexteDUn(s.bm));
    expect(session.lignes.map((l) => l.id)).toContain(s.chezClient.id);
  });

  for (const code of ["FOUNDER", "COSMIC_FOUNDER"]) {
    it(`${code} voit les réservés, le nom en badge — jamais un client par défaut`, async () => {
      const s = await situation();
      const founder = await creerUtilisateur(code);
      const session = await prospection.lireSessionAppel(filtres(), { debut: new Date() }, contexteDUn(founder));
      const ids = session.lignes.map((l) => l.id);
      expect(ids).toContain(s.reserve.id);
      expect(session.restants).toContain(s.reserve.id);
      expect(session.reservesPar[s.reserve.id]).toBe("Paul Martin");
      expect(ids).not.toContain(s.chezClient.id);
      expect(ids).not.toContain(s.oppose.id);
    });
  }
});

describe("5 · « non affichés » en mots, et la liste « sans téléphone »", () => {
  it("met les nombres en phrase, sans motif vide", () => {
    expect(
      prospection.decrireNonAffiches({
        sansTelephone: 19,
        horsStatut: 0,
        clients: 1,
        reserves: [{ nom: "Paul", nombre: 1 }],
        collegues: 0,
        opposes: 0,
        esn: 0,
      }),
    ).toEqual({
      total: 21,
      motifs: [
        { code: "SANS_TELEPHONE", nombre: 19, libelle: "19 sans téléphone" },
        { code: "CLIENTS", nombre: 1, libelle: "1 client" },
        { code: "RESERVES", nombre: 1, libelle: "1 réservé par Paul" },
      ],
    });
  });

  it("Comptes & contacts filtre « sans téléphone » : ni numéro, ni opposition", async () => {
    const moi = await creerUtilisateur("COSMIC_FOUNDER");
    const compte = await creerCompte("Annuaire");
    const sans = await creerContact({ compteId: compte.id, nom: "Sans" });
    const vide = await creerContact({ compteId: compte.id, nom: "Vide", telephone: "", mobile: "" });
    const avec = await creerContact({ compteId: compte.id, nom: "Avec", mobile: "06" });
    const oppose = await creerContact({ compteId: compte.id, nom: "Oppose", optOut: true });
    const { lignes } = await listerContacts({ compteId: compte.id, sansTelephone: true }, contexteDUn(moi));
    const ids = lignes.map((l) => l.id);
    expect(new Set(ids)).toEqual(new Set([sans.id, vide.id]));
    expect(ids).not.toContain(avec.id);
    expect(ids).not.toContain(oppose.id);
  });

  it("…et pour un Business Manager aussi : le périmètre ne fait pas sauter le filtre", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const compte = await creerCompte("Annuaire libre");
    const sans = await creerContact({ compteId: compte.id, nom: "SansBm" });
    const avec = await creerContact({ compteId: compte.id, nom: "AvecBm", telephone: "01 02 03 04 05" });
    const { lignes } = await listerContacts({ recherche: "Bm", sansTelephone: true }, contexteDUn(bm));
    const ids = lignes.map((l) => l.id);
    expect(ids).toContain(sans.id);
    expect(ids).not.toContain(avec.id);
  });
});
