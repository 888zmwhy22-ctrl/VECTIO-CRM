import { describe, expect, it } from "vitest";
import { avancementMission } from "@/lib/missions";

const jour = (texte: string) => new Date(`${texte}T00:00:00`);

describe("avancement d'une mission (frise de la fiche)", () => {
  it("à venir : compte les jours avant le démarrage", () => {
    expect(avancementMission(jour("2026-12-20"), jour("2027-06-30"), jour("2026-12-10"))).toEqual({ etat: "A_VENIR", joursAvantDebut: 10 });
  });
  it("en cours : la proportion en jours civils, à cheval sur un changement d'heure", () => {
    const avancement = avancementMission(jour("2026-10-01"), jour("2026-11-30"), jour("2026-10-31"));
    expect(avancement).toEqual({ etat: "EN_COURS", pourcentage: 50, joursEcoules: 30, joursRestants: 30 });
  });
  it("sans fin connue : aucune proportion inventée", () => {
    expect(avancementMission(jour("2026-11-01"), null, jour("2026-12-01"))).toEqual({ etat: "SANS_FIN", joursEcoules: 30 });
  });
  it("au-delà de la fin : terminée", () => {
    expect(avancementMission(jour("2026-01-01"), jour("2026-06-30"), jour("2026-12-10"))).toEqual({ etat: "TERMINEE" });
  });
});
