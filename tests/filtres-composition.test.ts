/**
 * Composer une liste : la règle pure (décision de Louis du 18/12/2026). Le CRM
 * ne refuse rien tout seul ; l'opposition au démarchage est le seul blocage
 * dur, et aucune case ne la décoche.
 */
import { describe, expect, it } from "vitest";
import {
  AUCUN_FILTRE_COMPOSITION,
  CASES_COMPOSITION,
  FILTRES_COMPOSITION_PAR_DEFAUT,
  motifDeComposition,
  schemaFiltresComposition,
  type FaitsComposition,
} from "@/lib/filtres-composition";

const RIEN: FaitsComposition = { optOut: false, archive: false, client: null, rdvAVenirLe: null, appeleLe: null, reserve: null };
const TOUT: FaitsComposition = {
  optOut: false,
  archive: false,
  client: { gerePar: "Camille Porteur" },
  rdvAVenirLe: new Date("2026-12-24T10:00:00+01:00"),
  appeleLe: new Date("2026-12-17T10:00:00+01:00"),
  reserve: { parNom: "Bruno Collègue", jusquAu: new Date("2027-03-17T10:00:00+01:00") },
};
const TOUTES = { exclureClients: true, exclureRdvAVenir: true, exclureAppelesRecemment: true, exclureReservesCollegue: true, exclureDansAutreCampagne: true, exclureTerritoiresAutres: true };

describe("motifDeComposition", () => {
  it("par défaut, seules la réservation d'un collègue et une autre campagne Flunter écartent", () => {
    expect(FILTRES_COMPOSITION_PAR_DEFAUT).toEqual({
      exclureClients: false,
      exclureRdvAVenir: false,
      exclureAppelesRecemment: false,
      exclureReservesCollegue: true,
      exclureDansAutreCampagne: true,
      exclureTerritoiresAutres: true,
    });
    expect(motifDeComposition({ ...TOUT, reserve: null }, FILTRES_COMPOSITION_PAR_DEFAUT)).toBeNull();
    expect(motifDeComposition(TOUT, FILTRES_COMPOSITION_PAR_DEFAUT)).toEqual({
      raison: "Réservé par Bruno Collègue jusqu'au 17/03 (filtre « réservés par un collègue »).",
      filtre: "exclureReservesCollegue",
    });
  });

  it("rien coché : tout entre, sauf l'opposé et l'archivé", () => {
    expect(motifDeComposition(TOUT, AUCUN_FILTRE_COMPOSITION)).toBeNull();
    expect(motifDeComposition({ ...RIEN, optOut: true }, AUCUN_FILTRE_COMPOSITION)?.filtre).toBeNull();
    expect(motifDeComposition({ ...RIEN, archive: true }, AUCUN_FILTRE_COMPOSITION)?.raison).toMatch(/archivée/);
  });

  it("l'opposition passe avant tout, quelle que soit la combinaison de cases", () => {
    for (let masque = 0; masque < 16; masque += 1) {
      const filtres = {
        exclureClients: !!(masque & 1),
        exclureRdvAVenir: !!(masque & 2),
        exclureAppelesRecemment: !!(masque & 4),
        exclureReservesCollegue: !!(masque & 8),
        exclureDansAutreCampagne: !!(masque & 8),
        exclureTerritoiresAutres: !!(masque & 8),
      };
      expect(motifDeComposition({ ...TOUT, optOut: true }, filtres)).toEqual({ raison: expect.stringMatching(/Opposé\(e\) au démarchage/), filtre: null });
    }
  });

  it("chaque case n'écarte que ce qu'elle dit, et le dit", () => {
    expect(motifDeComposition({ ...RIEN, client: { gerePar: null } }, TOUTES)).toEqual({ raison: "Client — géré par le porteur du compte (filtre « clients »).", filtre: "exclureClients" });
    expect(motifDeComposition({ ...RIEN, rdvAVenirLe: TOUT.rdvAVenirLe }, TOUTES)?.raison).toBe("Rendez-vous prévu le 24/12 (filtre « rendez-vous à venir »).");
    expect(motifDeComposition({ ...RIEN, appeleLe: TOUT.appeleLe }, TOUTES)?.raison).toBe("Appelé le 17/12 (filtre « appelés récemment »).");
    expect(motifDeComposition(RIEN, TOUTES)).toBeNull();
    // 21/12/2026 (règle 96) : la zone d'un autre BM, une case décochable.
    const enZone = { ...RIEN, territoire: "Réservé à Alexis Martin — Occitanie" };
    expect(motifDeComposition(enZone, TOUTES)).toEqual({ raison: "Réservé à Alexis Martin — Occitanie (filtre « zones d'un autre BM »).", filtre: "exclureTerritoiresAutres" });
    expect(motifDeComposition(enZone, { ...TOUTES, exclureTerritoiresAutres: false })).toBeNull();
  });

  it("une entrée sans cases prend le défaut ; une case donnée l'emporte", () => {
    expect(schemaFiltresComposition.parse(undefined)).toEqual(FILTRES_COMPOSITION_PAR_DEFAUT);
    expect(schemaFiltresComposition.parse({ exclureReservesCollegue: false, exclureDansAutreCampagne: false, exclureTerritoiresAutres: false })).toEqual(AUCUN_FILTRE_COMPOSITION);
    expect(CASES_COMPOSITION.map((c) => c.cle).sort()).toEqual(Object.keys(FILTRES_COMPOSITION_PAR_DEFAUT).sort());
  });
});
