/**
 * Corrections terrain V1, point 7 : une mission se corrige après sa création,
 * par son porteur et sa ligne, avec journal.
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as missions from "@/lib/services/missions";
import {
  attendreEchec,
  attendreReussite,
  contexteDUn,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerUtilisateur,
} from "../outils";

const maintenant = new Date("2026-11-26T10:00:00");

async function situation(demarree = true) {
  const responsable = await creerUtilisateur("RESPONSABLE");
  const porteur = await creerUtilisateur("MANAGER", { responsableId: responsable.id });
  const compte = await creerCompte();
  const candidat = await creerCandidatEnBase({ statut: "CONSULTANT" });
  const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: porteur.id });
  const mission = await db.mission.create({
    data: {
      candidatId: candidat.id,
      compteId: compte.id,
      besoinId: besoin.id,
      proprietaireId: porteur.id,
      tjmVendu: 600,
      demarragePrevuLe: new Date("2026-10-05T00:00:00"),
      demarrageReelLe: demarree ? new Date("2026-10-05T00:00:00") : null,
      finPrevueLe: new Date("2027-10-05T00:00:00"),
      statut: demarree ? "EN_COURS" : "A_DEMARRER",
    },
  });
  return { responsable, porteur, mission };
}

describe("corriger une mission", () => {
  it("le porteur et sa ligne la corrigent ; un champ absent garde sa valeur ; tout se journalise", async () => {
    const { responsable, porteur, mission } = await situation();
    const corrigee = attendreReussite(
      await missions.modifierMission(
        mission.id,
        { compteId: mission.compteId, tjmVendu: "600", demarragePrevuLe: "2026-10-12", lieu: "Lyon, site client" },
        contexteDUn(porteur),
        maintenant,
      ),
    );
    expect(corrigee.lieu).toBe("Lyon, site client");
    expect(corrigee.proprietaireId).toBe(porteur.id);
    expect(corrigee.finPrevueLe?.toISOString()).toBe(mission.finPrevueLe?.toISOString());

    attendreReussite(
      await missions.modifierMission(mission.id, { compteId: mission.compteId, tjmVendu: "600", demarragePrevuLe: "2026-10-12", lieu: "Paris" }, contexteDUn(responsable), maintenant),
    );
    const journal = await db.journalModification.findMany({ where: { objet: "MISSION", objetId: mission.id, champ: "lieu" } });
    expect(journal.map((ligne) => ligne.nouvelleValeur)).toEqual(expect.arrayContaining(["Lyon, site client", "Paris"]));
  });

  it("hors de sa ligne, on ne la corrige pas", async () => {
    const { mission } = await situation();
    const voisin = await creerUtilisateur("MANAGER");
    const refus = attendreEchec(
      await missions.modifierMission(mission.id, { compteId: mission.compteId, tjmVendu: "600", demarragePrevuLe: "2026-10-12" }, contexteDUn(voisin), maintenant),
    );
    expect(["DROIT", "PERIMETRE", "INTROUVABLE"]).toContain(refus.code);
  });

  it("le démarrage réel se corrige une fois le D+ fait, jamais dans le futur", async () => {
    const { porteur, mission } = await situation();
    const base = { compteId: mission.compteId, tjmVendu: "600", demarragePrevuLe: "2026-10-05" };
    const corrigee = attendreReussite(
      await missions.modifierMission(mission.id, { ...base, demarrageReelLe: "2026-10-07" }, contexteDUn(porteur), maintenant),
    );
    expect(corrigee.demarrageReelLe?.toISOString()).toBe(new Date("2026-10-07T00:00:00").toISOString());

    const futur = attendreEchec(
      await missions.modifierMission(mission.id, { ...base, demarrageReelLe: "2026-12-07" }, contexteDUn(porteur), maintenant),
    );
    expect(futur.message).toContain("futur");
  });

  it("le D+ lui-même ne se fait pas par une correction", async () => {
    const { porteur, mission } = await situation(false);
    const refus = attendreEchec(
      await missions.modifierMission(
        mission.id,
        { compteId: mission.compteId, tjmVendu: "600", demarragePrevuLe: "2026-10-05", demarrageReelLe: "2026-10-07" },
        contexteDUn(porteur),
        maintenant,
      ),
    );
    expect(refus.message).toContain("Démarrer");
  });

  it("le TJM vendu demande sa permission", async () => {
    const { porteur, mission } = await situation();
    const contexte = contexteDUn(porteur);
    const sansTjm = {
      ...contexte,
      habilitation: {
        ...contexte.habilitation,
        permissions: new Set([...contexte.habilitation.permissions].filter((p) => p !== "PLACEMENT_SAISIR_TJM_VENDU")),
      },
    };
    const refus = attendreEchec(
      await missions.modifierMission(mission.id, { compteId: mission.compteId, tjmVendu: "650", demarragePrevuLe: "2026-10-05" }, sansTjm, maintenant),
    );
    expect(refus.code).toBe("DROIT");
  });
});
