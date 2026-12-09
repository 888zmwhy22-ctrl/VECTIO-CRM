/**
 * =============================================================================
 *  Tableau de bord propre et lisible (décision de Louis du 09/12/2026)
 * =============================================================================
 *  Dans les deux sens, chaque fois :
 *    - le DÉTAIL d'une carte ou d'une case de « Mon équipe » compte ce que la
 *      case affiche — mêmes personnes, même période ;
 *    - une personne hors du tableau est refusée ; un candidat que je ne vois
 *      pas est compté sans être nommé ;
 *    - le bloc Recrutement parle du candidat : « Candidats en RT »,
 *      « Candidats R+ », « RH+ » (le candidat a signé), jamais le D+ ;
 *    - « Mon équipe » tient en sept chiffres au plus par vue.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { clePeriode } from "@/lib/periodes";
import * as tableauDeBord from "@/lib/services/tableau-de-bord";
import {
  attendreEchec,
  attendreReussite,
  contexteDUn,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerMissionEnBase,
  creerUtilisateur,
} from "../outils";

/** Un jeudi de novembre 2026. */
const MAINTENANT = new Date(2026, 10, 12, 18, 0);
const DANS_LE_MOIS = new Date(2026, 10, 10, 10);

async function pyramide() {
  const founder = await creerUtilisateur("FOUNDER", { prenom: "Fanny" });
  const manager = await creerUtilisateur("MANAGER", { responsableId: founder.id, prenom: "Camille" });
  const bm = await creerUtilisateur("MANAGER", { responsableId: manager.id, prenom: "Benoît" });
  const autreManager = await creerUtilisateur("MANAGER", { responsableId: founder.id, prenom: "Colin" });
  const autreBm = await creerUtilisateur("MANAGER", { responsableId: autreManager.id, prenom: "Bérénice" });
  return { founder, manager, bm, autreManager, autreBm };
}

/** Sourcé, interviewé, CV envoyé, RT, R+, RH+ et D+ dans le mois, pour `porteurId`. */
async function parcoursComplet(porteurId: string) {
  const compte = await creerCompte(`Client ${Math.random()}`);
  const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: porteurId, entite: "mistral" });
  const candidat = await creerCandidatEnBase({ proprietaireId: porteurId, sourceParId: porteurId, etape: "RH_PLUS" });
  await db.candidat.update({ where: { id: candidat.id }, data: { creeLe: DANS_LE_MOIS, rhPlusLe: DANS_LE_MOIS } });
  await db.entretien.create({
    data: { candidatId: candidat.id, niveau: 1, dateEntretien: DANS_LE_MOIS, intervieweurId: porteurId, compteRendu: "RAS", avis: "GO" },
  });
  const positionnement = await db.positionnement.create({
    data: {
      besoinId: besoin.id,
      candidatId: candidat.id,
      proprietaireId: porteurId,
      etape: "R_PLUS",
      creeLe: DANS_LE_MOIS,
      rtLe: DANS_LE_MOIS,
      rPlusLe: DANS_LE_MOIS,
    },
  });
  const mission = await creerMissionEnBase({
    candidatId: candidat.id,
    compteId: compte.id,
    besoinId: besoin.id,
    proprietaireId: porteurId,
    positionnementId: positionnement.id,
  });
  await db.mission.update({ where: { id: mission.id }, data: { demarrageReelLe: DANS_LE_MOIS } });
  return { candidat, besoin, mission };
}

const lire = async (personne: { id: string; code: string }, entree: Record<string, unknown> = {}) =>
  attendreReussite(await tableauDeBord.lireTableauDeBord({ periodicite: "MOIS", ...entree }, contexteDUn(personne), MAINTENANT))!;

const detail = (personne: { id: string; code: string }, entree: Record<string, unknown>) =>
  tableauDeBord.lireDetailTableau({ periodicite: "MOIS", ...entree }, contexteDUn(personne), MAINTENANT);

describe("le détail d'une carte compte ce que la carte affiche", () => {
  it("chaque carte Business et Recrutement : autant de lignes que son chiffre", async () => {
    const { manager, bm } = await pyramide();
    await parcoursComplet(bm.id);
    await parcoursComplet(manager.id);
    const tableau = await lire(manager);

    for (const jauge of tableau.jauges.filter((j) => tableauDeBord.INDICATEURS_AVEC_DETAIL.includes(j.indicateur))) {
      const lu = attendreReussite(await detail(manager, { bloc: "BUSINESS", indicateur: jauge.indicateur }))!;
      expect(lu.total, jauge.indicateur).toBe(jauge.realise);
      expect(lu.lignes.length, jauge.indicateur).toBe(jauge.realise);
    }
    for (const jauge of tableau.recrutement) {
      const lu = attendreReussite(await detail(manager, { bloc: "RECRUTEMENT", indicateur: jauge.indicateur }))!;
      expect(lu.total, jauge.indicateur).toBe(jauge.realise);
      expect(jauge.realise, jauge.indicateur).toBe(2);
    }
  });

  it("une case de « Mon équipe » : la personne seule, nommée dans chaque ligne", async () => {
    const { manager, bm } = await pyramide();
    const { candidat, besoin } = await parcoursComplet(bm.id);
    await parcoursComplet(manager.id);

    const rt = attendreReussite(await detail(manager, { bloc: "BUSINESS", indicateur: "RT", personneId: bm.id }))!;
    expect(rt.total).toBe(1);
    expect(rt.lignes[0]).toMatchObject({ qui: "Benoît Martin", lien: `/besoins/${besoin.id}` });

    const rh = attendreReussite(await detail(manager, { bloc: "RECRUTEMENT", indicateur: "RH_PLUS", personneId: bm.id }))!;
    expect(rh.total).toBe(1);
    expect(rh.lignes[0]).toMatchObject({ quoi: `${candidat.prenom} ${candidat.nom}`, lien: `/candidats/${candidat.id}` });
    expect(rh.titre).toMatch(/^RH\+ · Benoît Martin/);
    // Le point hebdo proposé : celui de Benoît, semaine écoulée du mois.
    expect(rh.pointHebdo).toEqual({ personneId: bm.id, semaine: clePeriode(new Date(2026, 10, 2), "SEMAINE") });
  });

  it("une personne hors du tableau est refusée — un manager ne lit pas le BM d'à côté", async () => {
    const { manager, autreBm } = await pyramide();
    await parcoursComplet(autreBm.id);
    const refus = attendreEchec(await detail(manager, { bloc: "BUSINESS", indicateur: "RT", personneId: autreBm.id }));
    expect(refus.message).toMatch(/équipe/);
    // Et l'adresse « équipe » d'un autre est refusée de même.
    attendreEchec(await detail(manager, { bloc: "BUSINESS", indicateur: "RT", equipe: autreBm.id }));
    // L'autre sens : son manager, lui, le lit.
    const { autreManager } = { autreManager: await db.utilisateur.findUniqueOrThrow({ where: { id: autreBm.responsableId! } }) };
    const lu = attendreReussite(
      await detail({ id: autreManager.id, code: "MANAGER" }, { bloc: "BUSINESS", indicateur: "RT", personneId: autreBm.id }),
    )!;
    expect(lu.total).toBe(1);
  });

  it("un candidat que je ne vois pas est compté, sans nom ni lien", async () => {
    const { manager, bm, autreBm } = await pyramide();
    // Le candidat de Bérénice, en mission chez elle : hors du vivier de Camille.
    const { candidat } = await parcoursComplet(autreBm.id);
    await db.entretien.create({
      data: { candidatId: candidat.id, niveau: 2, dateEntretien: DANS_LE_MOIS, intervieweurId: bm.id, compteRendu: "RAS", avis: "GO" },
    });
    const lu = attendreReussite(await detail(manager, { bloc: "RECRUTEMENT", indicateur: "ENTRETIEN", personneId: bm.id }))!;
    expect(lu.total).toBe(1);
    expect(lu.lignes[0]).toMatchObject({ quoi: "Un candidat hors de votre périmètre", lien: null });
    expect(JSON.stringify(lu)).not.toContain(candidat.nom);

    // L'autre sens : la mission terminée, le candidat revient au vivier, et son nom avec.
    await db.mission.updateMany({ where: { candidatId: candidat.id }, data: { statut: "TERMINEE" } });
    const ensuite = attendreReussite(await detail(manager, { bloc: "RECRUTEMENT", indicateur: "ENTRETIEN", personneId: bm.id }))!;
    expect(ensuite.lignes[0].quoi).toContain(candidat.nom);
  });

  it("une carte « prospects seulement » ne liste que les prospects", async () => {
    const { manager } = await pyramide();
    const compte = await creerCompte();
    for (const nature of ["PROSPECT", "CLIENT"]) {
      await db.activite.create({
        data: {
          type: "RDV",
          sujet: "Rendez-vous",
          dateActivite: DANS_LE_MOIS,
          etapeBusiness: "P_PLUS",
          etatRendezVous: "PRIS",
          rendezVousPrisLe: DANS_LE_MOIS,
          natureCompte: nature,
          auteurId: manager.id,
          compteId: compte.id,
        },
      });
    }
    const tous = attendreReussite(await detail(manager, { bloc: "BUSINESS", indicateur: "P_PLUS", equipe: "moi" }))!;
    const prospects = attendreReussite(
      await detail(manager, { bloc: "BUSINESS", indicateur: "P_PLUS", equipe: "moi", prospectsSeulement: true }),
    )!;
    expect([tous.total, prospects.total]).toEqual([2, 1]);
  });

  it("les ETP n'ont pas de détail ; un indicateur inconnu non plus", async () => {
    const { manager } = await pyramide();
    expect(tableauDeBord.INDICATEURS_AVEC_DETAIL).not.toContain("ETP");
    attendreEchec(await detail(manager, { bloc: "BUSINESS", indicateur: "ETP" }));
    attendreEchec(await detail(manager, { bloc: "RECRUTEMENT", indicateur: "D_PLUS" }));
  });
});

describe("le bloc Recrutement parle du candidat", () => {
  it("les libellés : Candidats en RT, Candidats R+, RH+ ; le Business garde RT, R+, D+", () => {
    expect(tableauDeBord.LIBELLES_RECRUTEMENT).toMatchObject({ RT: "Candidats en RT", R_PLUS: "Candidats R+", RH_PLUS: "RH+" });
    expect(Object.keys(tableauDeBord.LIBELLES_RECRUTEMENT)).not.toContain("D_PLUS");
    expect(tableauDeBord.COLONNES_PAR_SOURCE.map((c) => c.libelle)).toEqual(["Sourcés", "Candidats en RT", "Candidats R+", "RH+"]);
    const business = tableauDeBord.COLONNES_BUSINESS.map((c) => c.libelle);
    expect(business).toEqual(expect.arrayContaining(["RT", "R+", "D+"]));
  });

  it("RH+ compte la signature, pas le démarrage ; un candidat ramené avant le RH+ ne compte plus", async () => {
    const { bm } = await pyramide();
    const { candidat, mission } = await parcoursComplet(bm.id);
    const rh = (t: Awaited<ReturnType<typeof lire>>) => t.recrutement.find((j) => j.indicateur === "RH_PLUS")?.realise;
    expect(rh(await lire(bm))).toBe(1);

    // Signé le mois dernier, démarré ce mois-ci : le D+ est au Business, pas un RH+ de ce mois.
    await db.candidat.update({ where: { id: candidat.id }, data: { rhPlusLe: new Date(2026, 9, 10) } });
    const tableau = await lire(bm);
    expect(rh(tableau)).toBe(0);
    expect(tableau.jauges.find((j) => j.indicateur === "D_PLUS")?.realise).toBe(1);
    expect(mission.id).toBeTruthy();

    // Ramené avant le RH+ : la date reste (ancienneté), l'étape non.
    await db.candidat.update({ where: { id: candidat.id }, data: { rhPlusLe: DANS_LE_MOIS, etape: "PROPAL" } });
    expect(rh(await lire(bm))).toBe(0);
  });
});

describe("« Mon équipe » tient dans l'écran", () => {
  it("sept chiffres au plus par vue, sans les ETP", () => {
    expect(tableauDeBord.COLONNES_EQUIPE_BUSINESS.length).toBeLessThanOrEqual(7);
    expect(tableauDeBord.COLONNES_RECRUTEMENT.length).toBeLessThanOrEqual(7);
    expect(tableauDeBord.COLONNES_EQUIPE_BUSINESS.map((c) => c.indicateur)).not.toContain("ETP");
    // Chaque colonne de « Mon équipe » s'ouvre en détail.
    for (const { indicateur } of tableauDeBord.COLONNES_EQUIPE_BUSINESS) {
      expect(tableauDeBord.INDICATEURS_AVEC_DETAIL).toContain(indicateur);
    }
  });
});
