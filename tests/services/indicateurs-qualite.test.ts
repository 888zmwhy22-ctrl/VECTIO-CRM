/**
 * =============================================================================
 *  Les indicateurs et objectifs qualité (lot « Qualité ISO 9001 », Q4)
 * =============================================================================
 *  Les définitions de `docs/VISION.md` § 4 bis, éprouvées une à une : ce qui
 *  entre dans un taux, ce qui en sort, ce qui compte « ouvert » à la fin d'une
 *  période passée. Et un objectif qualité ne se répartit pas en cascade.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { mediane, objectifQualiteTenu, tauxCentiemes } from "@/lib/qualite";
import { fraction, repartirObjectifs } from "@/lib/rythmes-objectifs";
import { mesurerQualite, lireTableauQualite } from "@/lib/services/indicateurs-qualite";
import {
  attendreReussite,
  contexteDUn as contexteDUnSansQualite,
  contexteDuCodeAvec,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerMissionEnBase,
  creerUtilisateur,
} from "../outils";

/**
 * Lot 15 : la qualité est au COSMIC FOUNDER seul (`QUALITE_PILOTER`). Ces
 * tests éprouvent les règles INTERNES du registre — pilote, périmètre,
 * actions — pour qui y a accès : chacun reçoit donc la case. Le refus à qui
 * ne l'a pas est éprouvé dans `visibilite-lot15.test.ts`.
 */
const contexteDUn: typeof contexteDUnSansQualite = (utilisateur, surcharge = {}) =>
  contexteDUnSansQualite(utilisateur, { ...contexteDuCodeAvec(utilisateur.code, "QUALITE_PILOTER"), ...surcharge });

const DEBUT = new Date("2026-10-01T00:00:00");
const FIN = new Date("2026-12-31T23:59:59");
const MAINTENANT = new Date("2026-11-19T10:00:00");

async function porteurAvecMission(options: { finPrevueLe?: Date; motifFin?: string | null; statut?: string } = {}) {
  const porteur = await creerUtilisateur("MANAGER");
  const compte = await creerCompte("Méridien Tech");
  const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: porteur.id });
  const candidat = await creerCandidatEnBase({ proprietaireId: porteur.id });
  const mission = await creerMissionEnBase({
    candidatId: candidat.id,
    compteId: compte.id,
    besoinId: besoin.id,
    proprietaireId: porteur.id,
    statut: options.statut ?? "TERMINEE",
    finPrevueLe: options.finPrevueLe ?? new Date("2026-11-15T00:00:00"),
  });
  if (options.motifFin !== undefined) await db.mission.update({ where: { id: mission.id }, data: { motifFin: options.motifFin } });
  return { porteur, compte, besoin, candidat, mission };
}

describe("les calculs purs", () => {
  it("médiane, taux, objectif tenu selon son sens", () => {
    expect(mediane([])).toBeNull();
    expect(mediane([3, 1, 20])).toBe(3);
    expect(mediane([2, 4])).toBe(3);
    expect(tauxCentiemes(0, 0)).toBeNull();
    expect(tauxCentiemes(2, 3)).toBe(6667);
    expect(objectifQualiteTenu(420, 400, "PLUS_HAUT")).toBe(true);
    expect(objectifQualiteTenu(3, 2, "PLUS_BAS")).toBe(false);
    expect(objectifQualiteTenu(null, 2, "PLUS_BAS")).toBeNull();
  });

  it("un objectif qualité ne se répartit pas : la part du responsable reste la cible entière", () => {
    const [responsable] = repartirObjectifs(
      [
        { utilisateurId: "r", indicateur: "QUALITE_SATISFACTION", prospectsSeulement: false, cible: fraction(420) },
        { utilisateurId: "a", indicateur: "QUALITE_SATISFACTION", prospectsSeulement: false, cible: fraction(400) },
      ] as never,
      new Map([["r", ["a"]]]),
    );
    expect(responsable).toMatchObject({ cible: 420, part: 420, reparti: 0, depasse: false });
  });
});

describe("mesurer", () => {
  it("la satisfaction moyenne en centièmes, sur les missions du porteur et la période", async () => {
    const { porteur, mission } = await porteurAvecMission();
    await db.enqueteSatisfaction.createMany({
      data: [
        { missionId: mission.id, motif: "FIN_MISSION", moyen: "EMAIL", reponduLe: new Date("2026-11-16"), note: 4 },
        { missionId: mission.id, motif: "PERIODIQUE", moyen: "EMAIL", reponduLe: new Date("2026-11-17"), note: 5 },
        // Hors période : ne compte pas.
        { missionId: mission.id, motif: "PERIODIQUE", moyen: "EMAIL", reponduLe: new Date("2026-05-01"), note: 1 },
      ],
    });
    const mesures = await mesurerQualite({ porteurs: [porteur.id], debut: DEBUT, fin: FIN, maintenant: MAINTENANT });
    expect(mesures).toMatchObject({ satisfactionCentiemes: 450, reponses: 2 });
    // Un autre porteur n'en voit rien.
    const autre = await creerUtilisateur("MANAGER");
    expect((await mesurerQualite({ porteurs: [autre.id], debut: DEBUT, fin: FIN, maintenant: MAINTENANT })).reponses).toBe(0);
  });

  it("le renouvellement : un avenant SIGNÉ compte ; une fin de projet sort du taux ; une mission sans motif y reste", async () => {
    const renouvelee = await porteurAvecMission({ statut: "EN_COURS" });
    await db.renouvellement.create({
      data: { missionId: renouvelee.mission.id, prendEffetLe: new Date("2026-11-16"), finPrevueLe: new Date("2027-05-15"), signeLe: new Date("2026-11-01") },
    });
    const finProjet = await porteurAvecMission({ motifFin: "FIN_PROJET" });
    const sansMotif = await porteurAvecMission({ motifFin: null });
    const porteurs = [renouvelee.porteur.id, finProjet.porteur.id, sansMotif.porteur.id];
    const mesures = await mesurerQualite({ porteurs, debut: DEBUT, fin: FIN, maintenant: MAINTENANT });
    expect(mesures).toMatchObject({ missionsAEcheance: 2, renouvellementCentiemes: 5000 });
  });

  it("le délai jusqu'au premier CV, en médiane ; un besoin sans CV est « en attente », jamais zéro", async () => {
    const { porteur, compte, candidat } = await porteurAvecMission();
    const servi = await db.besoin.create({
      data: { titre: "Data", compteId: compte.id, proprietaireId: porteur.id, entite: "mistral", statut: "SHOOTE", creeLe: new Date("2026-11-02T09:00:00") },
    });
    await db.positionnement.create({ data: { besoinId: servi.id, candidatId: candidat.id, proprietaireId: porteur.id, creeLe: new Date("2026-11-06T15:00:00") } });
    await db.besoin.create({
      data: { titre: "Dev", compteId: compte.id, proprietaireId: porteur.id, entite: "mistral", statut: "OUVERT", creeLe: new Date("2026-11-10T09:00:00") },
    });
    const mesures = await mesurerQualite({ porteurs: [porteur.id], debut: DEBUT, fin: FIN, maintenant: MAINTENANT });
    expect(mesures.delaiPremierCvJours).toBe(4);
    expect(mesures.besoinsServis).toBe(1);
    // Le besoin créé par `porteurAvecMission` (sans CV) et « Dev » attendent.
    expect(mesures.besoinsEnAttente).toBe(2);
  });

  it("un besoin saisi après son premier CV ne donne pas un délai négatif : il est écarté et compté à part", async () => {
    const { porteur, compte, candidat } = await porteurAvecMission();
    const tardif = await db.besoin.create({
      data: { titre: "Repris", compteId: compte.id, proprietaireId: porteur.id, entite: "mistral", statut: "SHOOTE", creeLe: new Date("2026-11-10T09:00:00") },
    });
    await db.positionnement.create({ data: { besoinId: tardif.id, candidatId: candidat.id, proprietaireId: porteur.id, creeLe: new Date("2026-10-20T09:00:00") } });
    const mesures = await mesurerQualite({ porteurs: [porteur.id], debut: DEBUT, fin: FIN, maintenant: MAINTENANT });
    expect(mesures).toMatchObject({ delaiPremierCvJours: null, besoinsNonMesurables: 1 });
  });

  it("une réclamation close APRÈS la fin d'une période passée y comptait comme ouverte ; une action faite en retard aussi", async () => {
    const pilote = await creerUtilisateur("RESPONSABLE");
    const reclamation = await db.reclamation.create({
      data: {
        type: "RECLAMATION", origine: "CLIENT", gravite: "MAJEURE", titre: "Retards", description: "…",
        constateeLe: new Date("2026-09-10"), piloteId: pilote.id, statut: "CLOSE", clotureLe: new Date("2026-10-20"),
      },
    });
    await db.actionQualite.create({
      data: { reclamationId: reclamation.id, nature: "CORRECTIVE", description: "…", responsableId: pilote.id, echeanceLe: new Date("2026-09-20"), realiseeLe: new Date("2026-10-10") },
    });
    const septembre = await mesurerQualite({
      porteurs: [pilote.id], debut: new Date("2026-09-01T00:00:00"), fin: new Date("2026-09-30T23:59:59"), maintenant: MAINTENANT,
    });
    expect(septembre).toMatchObject({ reclamationsOuvertes: 1, actionsEnRetard: 1 });
    const aujourdhui = await mesurerQualite({ porteurs: [pilote.id], debut: DEBUT, fin: FIN, maintenant: MAINTENANT });
    expect(aujourdhui).toMatchObject({ reclamationsOuvertes: 0, actionsEnRetard: 0 });
  });

  it("l'onglet borne au périmètre de qui regarde, et lit SES objectifs qualité", async () => {
    const { porteur, mission } = await porteurAvecMission();
    await db.enqueteSatisfaction.create({ data: { missionId: mission.id, motif: "FIN_MISSION", moyen: "EMAIL", reponduLe: new Date("2026-11-16"), note: 2 } });
    const etranger = await creerUtilisateur("RESPONSABLE");
    const vu = attendreReussite(await lireTableauQualite({ echelle: "TRIMESTRE" }, contexteDUn(etranger), MAINTENANT));
    expect(vu.mesures.reponses).toBe(0);
    const sien = attendreReussite(await lireTableauQualite({ echelle: "TRIMESTRE" }, contexteDUn(porteur), MAINTENANT));
    expect(sien.mesures.satisfactionCentiemes).toBe(200);
    expect(sien.periode).toBe("2026-10-01");
    // Lot 11c (C5, décision D2) : « tenu / non tenu » est un conseil de direction.
    expect(sien.objectifs).toBeNull();
    const direction = attendreReussite(await lireTableauQualite({ echelle: "TRIMESTRE" }, contexteDUn(await creerUtilisateur("COSMIC_FOUNDER")), MAINTENANT));
    expect(direction.objectifs).not.toBeNull();
  });
});
