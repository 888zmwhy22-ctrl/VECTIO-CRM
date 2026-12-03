/**
 * Lot 11a — Le plan de classement, fonctions pures : jetons, chemins,
 * codification, version en vigueur.
 */

import { describe, expect, it } from "vitest";
import { appliquerGabarit, codeSuitLaCodification, problemesGabarit, regleEnVigueur } from "@/lib/plan-classement";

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
