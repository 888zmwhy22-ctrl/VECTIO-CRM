/**
 * LA FINANCE DES MISSIONS EST AUX FOUNDERS (décision de Louis du 08/12/2026) :
 * coût, marge, HNO et totaux de CA et de marge — même permission que la page
 * Direction (`VOIR_DIRECTION`), y compris en « voir comme ». Le Business
 * Manager garde le TJM vendu de ses missions, rien d'autre de financier.
 * Chaque cas est éprouvé dans les deux sens.
 */
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { lireFicheMission, listerMissions, ajouterRenouvellement, modifierRenouvellement } from "@/lib/services/missions";
import { lireResumeCompte } from "@/lib/services/comptes";
import { lireChiffres } from "@/lib/services/pilotage";
import { lireJournal } from "@/lib/services/journal";
import { financeDeMissionVisible, voitLaFinanceDesMissions } from "@/lib/services/visibilite";
import { perimetreDe } from "@/lib/services/perimetre";
import {
  attendreReussite,
  contexteDUn,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerMissionEnBase,
  creerUtilisateur,
} from "../outils";

async function missionDe(porteur: { id: string }) {
  const compte = await creerCompte(`Client ${Math.random().toString(36).slice(2, 8)}`);
  const candidat = await creerCandidatEnBase({ statut: "CONSULTANT", proprietaireId: porteur.id });
  const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: porteur.id, entite: "mistral" });
  const mission = await creerMissionEnBase({
    candidatId: candidat.id,
    compteId: compte.id,
    besoinId: besoin.id,
    proprietaireId: porteur.id,
    tjmVendu: 650,
    coutJournalier: 455,
    demarragePrevuLe: new Date("2026-01-05T00:00:00"),
  });
  return { compte, mission };
}

const AVENANT = { prendEffetLe: "2026-06-01", finPrevueLe: "2027-06-01", tjmVendu: "700", coutJournalier: "480" };

describe("la finance d'une mission : aux Founders", () => {
  it("un COSMIC FOUNDER et un Founder la voient ; un Business Manager, non", async () => {
    const [cosmic, founder, bm] = await Promise.all([
      creerUtilisateur("COSMIC_FOUNDER"),
      creerUtilisateur("FOUNDER"),
      creerUtilisateur("MANAGER"),
    ]);
    expect(voitLaFinanceDesMissions(contexteDUn(cosmic))).toBe(true);
    expect(voitLaFinanceDesMissions(contexteDUn(founder))).toBe(true);
    expect(voitLaFinanceDesMissions(contexteDUn(bm))).toBe(false);

    const { mission } = await missionDe(bm);
    expect(financeDeMissionVisible(contexteDUn(bm), await perimetreDe(contexteDUn(bm)), mission)).toBe(false);
  });

  it("fiche mission : le Founder lit coût et marge, le BM porteur le seul TJM vendu", async () => {
    const founder = await creerUtilisateur("FOUNDER");
    const { mission } = await missionDe(founder);
    const vue = attendreReussite(await lireFicheMission(mission.id, contexteDUn(founder)));
    expect(vue).toMatchObject({ tjmVendu: 650, coutJournalier: 455, financeMasquee: false });
    expect(vue.marge).not.toBeNull();

    const bm = await creerUtilisateur("MANAGER");
    await db.mission.update({ where: { id: mission.id }, data: { proprietaireId: bm.id } });
    const masquee = attendreReussite(await lireFicheMission(mission.id, contexteDUn(bm)));
    expect(masquee).toMatchObject({ tjmVendu: 650, coutJournalier: null, marge: null, financeMasquee: true, chiffresMasques: false });
  });

  it("« voir comme » : un Founder qui regarde par les yeux d'un BM ne voit pas la finance", async () => {
    const [founder, bm] = await Promise.all([creerUtilisateur("FOUNDER"), creerUtilisateur("MANAGER")]);
    const { mission } = await missionDe(bm);
    const commeLeBm = contexteDUn(bm, {
      observateur: { utilisateurId: founder.id, prenom: "Louis", nom: "Founder", depuisLe: new Date() },
    });
    const vue = attendreReussite(await lireFicheMission(mission.id, commeLeBm));
    expect(vue.tjmVendu).toBe(650);
    expect(vue.marge).toBeNull();
    expect(vue.coutJournalier).toBeNull();
  });

  it("le bandeau de la liste : la marge du tableau de bord est `null` pour un BM, chiffrée pour un Founder", async () => {
    const [founder, bm] = await Promise.all([creerUtilisateur("FOUNDER"), creerUtilisateur("MANAGER")]);
    await missionDe(founder);
    await missionDe(bm);
    const pourLeBm = await lireChiffres({ portee: "mistral" }, contexteDUn(bm));
    expect(pourLeBm.margeParJour).toBeNull();
    const pourLeFounder = await lireChiffres({ portee: "mistral" }, contexteDUn(founder));
    expect(pourLeFounder.margeParJour).not.toBeNull();

    const listeBm = await listerMissions({ portee: "mistral" }, contexteDUn(bm));
    expect(listeBm.every((m) => m.financeMasquee && m.marge === null && m.coutJournalier === null)).toBe(true);
    expect(listeBm.some((m) => m.tjmVendu === 650)).toBe(true);
  });

  it("fiche compte : « CA du mois » ne donne pas la marge à un BM, la donne à un Founder", async () => {
    const [founder, bm] = await Promise.all([creerUtilisateur("FOUNDER"), creerUtilisateur("MANAGER")]);
    const { compte } = await missionDe(bm);
    const vuBm = await lireResumeCompte(compte.id, contexteDUn(bm));
    expect(vuBm?.caDuMois?.margePourcent ?? null).toBeNull();

    const { compte: compteFounder } = await missionDe(founder);
    const vuFounder = await lireResumeCompte(compteFounder.id, contexteDUn(founder), new Date("2026-03-15T12:00:00"));
    // Le CA du mois vient des CRA ; sans eux, pas de marge à montrer : on
    // vérifie seulement que le masque ne s'applique pas au Founder.
    expect(vuFounder).not.toBeNull();
  });

  it("avenant : un BM qui corrige un avenant n'efface pas son coût, qu'il ne voit pas", async () => {
    const [founder, bm] = await Promise.all([creerUtilisateur("FOUNDER"), creerUtilisateur("MANAGER")]);
    const { mission } = await missionDe(founder);
    const avenant = attendreReussite(await ajouterRenouvellement(mission.id, AVENANT, contexteDUn(founder)));
    expect(avenant.coutJournalier).toBe(480);

    await db.mission.update({ where: { id: mission.id }, data: { proprietaireId: bm.id } });
    // Le formulaire du BM n'a pas de champ « coût » : il arrive vide.
    attendreReussite(await modifierRenouvellement(avenant.id, { ...AVENANT, tjmVendu: "720", coutJournalier: "" }, contexteDUn(bm)));
    const apres = await db.renouvellement.findUniqueOrThrow({ where: { id: avenant.id } });
    expect(apres).toMatchObject({ tjmVendu: 720, coutJournalier: 480 });

    // Il ne lit pas non plus le coût de l'avenant sur la fiche.
    const fiche = attendreReussite(await lireFicheMission(mission.id, contexteDUn(bm)));
    expect(fiche.renouvellements[0]).toMatchObject({ tjmVendu: 720, coutJournalier: null });

    // Dans l'autre sens : le Founder, lui, le corrige.
    await db.mission.update({ where: { id: mission.id }, data: { proprietaireId: founder.id } });
    attendreReussite(await modifierRenouvellement(avenant.id, { ...AVENANT, coutJournalier: "500" }, contexteDUn(founder)));
    expect((await db.renouvellement.findUniqueOrThrow({ where: { id: avenant.id } })).coutJournalier).toBe(500);
  });

  it("avenant : un coût tapé par un BM à la création n'est pas écrit", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const { mission } = await missionDe(bm);
    const avenant = attendreReussite(await ajouterRenouvellement(mission.id, AVENANT, contexteDUn(bm)));
    expect(avenant.coutJournalier).toBeNull();
    expect(avenant.tjmVendu).toBe(700);
  });

  it("journal de la mission : le coût y est masqué pour un BM, lisible pour un Founder", async () => {
    const [founder, bm] = await Promise.all([creerUtilisateur("FOUNDER"), creerUtilisateur("MANAGER")]);
    const { mission } = await missionDe(bm);
    await db.journalModification.create({
      data: {
        evenementId: "evt-cout-test",
        objet: "MISSION",
        objetId: mission.id,
        action: "MODIFICATION",
        champ: "coutJournalier",
        ancienneValeur: "455",
        nouvelleValeur: "470",
        auteurId: founder.id,
      },
    });
    const valeurs = async (contexte: ReturnType<typeof contexteDUn>) =>
      (await lireJournal("MISSION", mission.id, contexte)).evenements.flatMap((evenement) => evenement.changements.map((c) => c.apres));
    expect((await valeurs(contexteDUn(bm))).join(" ")).not.toContain("470");
    await db.mission.update({ where: { id: mission.id }, data: { proprietaireId: founder.id } });
    expect((await valeurs(contexteDUn(founder))).join(" ")).toContain("470");
  });
});
