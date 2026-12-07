/**
 * L'ordre des alertes de Ma journée (chantier « Simplification », lot S2) :
 * la loi, puis une décision attendue, puis l'argent ; le retard d'abord à
 * priorité égale ; trois visibles, les autres repliées — jamais perdues.
 */
import { describe, expect, it } from "vitest";
import { classerAlertes, type AlerteJournee, type PrioriteAlerte } from "@/lib/alertes-journee";

const alerte = (cle: string, priorite: PrioriteAlerte, enRetard = false): AlerteJournee<string> => ({
  cle,
  priorite,
  enRetard,
  contenu: cle,
});

describe("classerAlertes", () => {
  it("la loi passe avant une décision, une décision avant l'argent", () => {
    const { visibles } = classerAlertes([alerte("clients", "ARGENT"), alerte("acces", "DECISION"), alerte("rgpd", "LOI")]);
    expect(visibles.map((a) => a.cle)).toEqual(["rgpd", "acces", "clients"]);
  });

  it("à priorité égale, le retard passe devant, puis l'ordre d'arrivée", () => {
    const { visibles } = classerAlertes([
      alerte("rh", "DECISION"),
      alerte("qualite", "DECISION", true),
      alerte("accords", "DECISION"),
    ]);
    expect(visibles.map((a) => a.cle)).toEqual(["qualite", "rh", "accords"]);
  });

  it("trois visibles, les autres repliées : rien ne se perd", () => {
    const toutes = [
      alerte("ia", "ARGENT", true),
      alerte("clients", "ARGENT"),
      alerte("rgpd", "LOI", true),
      alerte("point-hebdo", "DECISION"),
      alerte("documents", "LOI"),
    ];
    const { visibles, autres } = classerAlertes(toutes);
    expect(visibles.map((a) => a.cle)).toEqual(["rgpd", "documents", "point-hebdo"]);
    expect(autres.map((a) => a.cle)).toEqual(["ia", "clients"]);
    expect(visibles.length + autres.length).toBe(toutes.length);
  });

  it("moins de trois : tout est visible, rien n'est replié", () => {
    const { visibles, autres } = classerAlertes([alerte("acces", "DECISION")]);
    expect(visibles).toHaveLength(1);
    expect(autres).toEqual([]);
  });

  it("le tri ne modifie pas la liste reçue", () => {
    const toutes = [alerte("clients", "ARGENT"), alerte("rgpd", "LOI")];
    classerAlertes(toutes);
    expect(toutes.map((a) => a.cle)).toEqual(["clients", "rgpd"]);
  });
});
