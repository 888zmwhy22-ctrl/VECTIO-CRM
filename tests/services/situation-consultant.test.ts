/**
 * Corrections terrain V1, point 2 : où en est un consultant aujourd'hui.
 * Un salarié signé sans mission est en intercontrat ; un freelance ou un
 * porté sans mission est « sans mission » — il ne coûte rien.
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { compteEnIntercontrat, listerConsultants, situationDuConsultant } from "@/lib/services/consultants";
import { contexteDe, creerCandidatEnBase } from "../outils";

describe("la situation d'un consultant", () => {
  it("se juge sur le D+, la mission prévue et la façon dont il est payé", () => {
    expect(situationDuConsultant({ enMission: true, aDemarrer: false, contrat: "SALARIE" })).toBe("EN_MISSION");
    // Date prévue passée sans D+ : toujours « à démarrer » (décision du 26/11/2026).
    expect(situationDuConsultant({ enMission: false, aDemarrer: true, contrat: "SALARIE" })).toBe("A_DEMARRER");
    expect(situationDuConsultant({ enMission: false, aDemarrer: false, contrat: "SALARIE" })).toBe("INTERCONTRAT");
    expect(situationDuConsultant({ enMission: false, aDemarrer: false, contrat: "FREELANCE" })).toBe("SANS_MISSION");
    expect(situationDuConsultant({ enMission: false, aDemarrer: false, contrat: "PORTAGE" })).toBe("SANS_MISSION");
  });

  it("un payé au TJM ne compte jamais en intercontrat", () => {
    expect(compteEnIntercontrat({ situation: "A_DEMARRER", auTjm: true })).toBe(false);
    expect(compteEnIntercontrat({ situation: "A_DEMARRER", auTjm: false })).toBe(true);
    expect(compteEnIntercontrat({ situation: "SANS_MISSION", auTjm: true })).toBe(false);
  });

  it("un salarié signé sans mission apparaît dans Consultants, en intercontrat depuis son RH+", async () => {
    const rhPlus = new Date("2026-11-02T10:00:00");
    const joel = await creerCandidatEnBase({ prenom: "Joël", etape: "RH_PLUS", typeContrat: "SALARIE" });
    const freelance = await creerCandidatEnBase({ etape: "RH_PLUS", typeContrat: "FREELANCE" });
    await db.candidat.updateMany({
      where: { id: { in: [joel.id, freelance.id] } },
      data: { statut: "CONSULTANT", rhPlusLe: rhPlus, consultantDepuisLe: rhPlus },
    });

    const liste = await listerConsultants({}, contexteDe(null), new Date("2026-11-12T10:00:00"));
    const ligneJoel = liste.find((consultant) => consultant.id === joel.id);
    expect(ligneJoel?.situation).toBe("INTERCONTRAT");
    expect(ligneJoel?.intercontrat?.jours).toBe(10);
    expect(liste.find((consultant) => consultant.id === freelance.id)?.situation).toBe("SANS_MISSION");
  });
});
