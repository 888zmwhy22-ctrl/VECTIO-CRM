import { describe, expect, it } from "vitest";
import { libelleDitRendezVous, resultatDitRendezVous } from "@/lib/flunter/issues";

describe("« Rendez-vous pris » dans un libellé Flunter", () => {
  it("se reconnaît, en clé comme en clair", () => {
    for (const libelle of ["outcome.meeting_booked", "outcome.meeting", "Rendez-vous pris", "RDV fixé", "rendez vous"]) {
      expect(libelleDitRendezVous(libelle), libelle).toBe(true);
    }
  });
  it("rien d'autre ne se devine", () => {
    for (const libelle of ["outcome.no_answer", "Intéressé", "À rappeler", "outcome.not_interested", "Gagné"]) {
      expect(libelleDitRendezVous(libelle), libelle).toBe(false);
    }
  });
  it("la correspondance réglée prime, puis le libellé ; aucun résultat ne dit rien", () => {
    const libelles = new Map([[1, "outcome.meeting_booked"], [2, "Gagné"]]);
    expect(resultatDitRendezVous(1, new Map(), libelles)).toBe(true);
    expect(resultatDitRendezVous(1, new Map([[1, "NRP"]]), libelles)).toBe(false);
    expect(resultatDitRendezVous(2, new Map([[2, "RDV_PRIS"]]), libelles)).toBe(true);
    expect(resultatDitRendezVous(null, new Map(), libelles)).toBe(false);
    expect(resultatDitRendezVous(3, new Map(), libelles)).toBe(false);
  });
});
