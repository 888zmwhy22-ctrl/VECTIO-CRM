/**
 * Lot 11a — Le plan de classement, fonctions pures : jetons, chemins,
 * codification, version en vigueur.
 */

import { describe, expect, it } from "vitest";
import {
  appliquerGabarit,
  classerDocument,
  codeSuitLaCodification,
  echeanceConservation,
  problemesGabarit,
  referenceCandidat,
  regleEnVigueur,
} from "@/lib/plan-classement";

const CHEMIN = "{societe}/{processus}/{type}/{annee}/{fiche}";

describe("un gabarit de chemin", () => {
  it("le gabarit de départ est valable et range par référence, jamais par nom", () => {
    expect(problemesGabarit(CHEMIN, "CHEMIN")).toEqual([]);
    expect(appliquerGabarit(CHEMIN, { societe: "MISTRAL", processus: "GRH", type: "CONTRAT", annee: "2026", fiche: "C-0142" })).toBe(
      "MISTRAL/GRH/CONTRAT/2026/C-0142",
    );
  });

  it("refuse un jeton inconnu — un {nom} ferait entrer les personnes dans SharePoint (D4)", () => {
    expect(problemesGabarit("{societe}/{nom}/{fiche}", "CHEMIN").join(" ")).toContain("{nom}");
  });

  it("refuse un chemin sans {fiche}, une accolade orpheline, un « .. » ou un dossier vide", () => {
    expect(problemesGabarit("{societe}/{type}", "CHEMIN").join(" ")).toContain("{fiche}");
    expect(problemesGabarit("{societe}/{fiche", "CHEMIN").join(" ")).toContain("accolade");
    expect(problemesGabarit("{societe}/../{fiche}", "CHEMIN")).not.toEqual([]);
    expect(problemesGabarit("{societe}//{fiche}", "CHEMIN")).not.toEqual([]);
    expect(problemesGabarit("", "CHEMIN")).not.toEqual([]);
  });

  it("une valeur absente laisse un repère, et une valeur ne casse jamais le chemin", () => {
    expect(appliquerGabarit(CHEMIN, { societe: "MISTRAL", processus: null, type: "CV", annee: "2026", fiche: "C/1" })).toBe(
      "MISTRAL/sans-processus/CV/2026/C-1",
    );
  });
});

describe("la codification", () => {
  it("« FOR-GRH-05 » suit {type}-{processus}-{numero} ; un code hérité est signalé, pas refusé", () => {
    expect(codeSuitLaCodification("FOR-GRH-05", "{type}-{processus}-{numero}")).toBe(true);
    expect(codeSuitLaCodification("FOR-GRH-5", "{type}-{processus}-{numero}")).toBe(true);
    expect(codeSuitLaCodification("Contrat CDI", "{type}-{processus}-{numero}")).toBe(false);
    expect(codeSuitLaCodification("FOR-GRH", "{type}-{processus}-{numero}")).toBe(false);
    expect(problemesGabarit("{type}-{processus}-{numero}", "CODE")).toEqual([]);
    expect(problemesGabarit("{type}-{fiche}", "CODE")).not.toEqual([]);
  });
});

describe("la version en vigueur", () => {
  it("la plus récente qui ne dépasse pas le jour ; aucune avant la première", () => {
    const versions = [{ dateEffet: "2026-01-01" }, { dateEffet: "2027-01-01" }];
    expect(regleEnVigueur(versions, "2026-12-31")?.dateEffet).toBe("2026-01-01");
    expect(regleEnVigueur(versions, "2027-01-01")?.dateEffet).toBe("2027-01-01");
    expect(regleEnVigueur(versions, "2025-06-01")).toBeNull();
  });
});

describe("le classement d'un document (lot 11a)", () => {
  const types = [{ code: "CONTRAT", processusCode: "GRH" }];
  const regle = { gabaritChemin: "{societe}/{processus}/{type}/{annee}/{fiche}" };

  it("la référence d'un candidat nomme son dossier, jamais son nom (D4)", () => {
    expect(referenceCandidat(142)).toBe("C-0142");
    expect(referenceCandidat(12345)).toBe("C-12345");
  });

  it("le chemin suit la règle en vigueur ; sans règle, aucun chemin", () => {
    const entree = { type: "CONTRAT", entite: "MISTRAL", fiche: "C-0142", jour: "2026-12-03", types, regle };
    expect(classerDocument(entree)).toEqual({ entite: "MISTRAL", processusCode: "GRH", chemin: "MISTRAL/GRH/CONTRAT/2026/C-0142" });
    expect(classerDocument({ ...entree, regle: null }).chemin).toBeNull();
    // Un type non classé, une société absente : le trou se voit, il ne se comble pas.
    expect(classerDocument({ ...entree, type: "INCONNU", entite: null }).chemin).toBe("sans-societe/sans-processus/INCONNU/2026/C-0142");
  });

  it("l'échéance de conservation : à fixer sans durée, en attente sans point de départ, datée sinon", () => {
    const dates = { depose: "2026-01-31", signe: null, finMission: null, departSalarie: null };
    expect(echeanceConservation(null, dates, "2026-12-03")).toEqual({ etat: "A_FIXER" });
    expect(echeanceConservation({ dureeConservationMois: null, departConservation: "CREATION" }, dates, "2026-12-03")).toEqual({ etat: "A_FIXER" });
    expect(echeanceConservation({ dureeConservationMois: 12, departConservation: "SIGNATURE" }, dates, "2026-12-03")).toEqual({
      etat: "EN_ATTENTE",
      depart: "SIGNATURE",
    });
    // Un 31 janvier + 1 mois tombe le dernier jour de février, pas en mars.
    expect(echeanceConservation({ dureeConservationMois: 1, departConservation: "CREATION" }, dates, "2026-12-03")).toEqual({
      etat: "DATEE",
      le: "2026-02-28",
      depassee: true,
    });
    expect(echeanceConservation({ dureeConservationMois: 60, departConservation: "CREATION" }, dates, "2026-12-03")).toEqual({
      etat: "DATEE",
      le: "2031-01-31",
      depassee: false,
    });
  });
});
