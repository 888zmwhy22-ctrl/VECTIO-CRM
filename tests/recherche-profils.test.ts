/**
 * Lot « Recherche de profils par l'IA » — les fonctions pures : les mots
 * trouvés dans le CV et les commentaires, et le CV qui part vers Claude (sans
 * nom, coordonnées ni montant). Les commentaires ne partent pas.
 */

import { describe, expect, it } from "vitest";
import { cvPourIa, motsTrouves, sansMontants } from "@/lib/recherche-profils";
import { intercontratsDabord } from "@/lib/ia/reclassement";

describe("motsTrouves", () => {
  it("compte un mot une fois : sur la fiche s'il y est, sinon dans les textes lus", () => {
    const lus = { cv: "Cinq ans de Spark et de Kafka chez un assureur.", commentaires: ["Très bon sur Airflow."] };
    expect(motsTrouves(["spark", "kafka", "airflow", "scala"], "Data engineer — Spark", lus)).toEqual({
      surLaFiche: 1,
      dansLesTextes: 2,
    });
  });

  it("sans textes lus (candidat en veille), seule la fiche compte", () => {
    expect(motsTrouves(["kafka"], "Data engineer", null)).toEqual({ surLaFiche: 0, dansLesTextes: 0 });
  });

  it("ne trouve pas un mot court au milieu d'un autre dans un long texte", () => {
    expect(motsTrouves(["go"], "", { cv: "Expert Google Cloud", commentaires: [] }).dansLesTextes).toBe(0);
    expect(motsTrouves(["go"], "", { cv: "Backend en Go et Rust", commentaires: [] }).dansLesTextes).toBe(1);
  });
});

describe("sansMontants", () => {
  it("retire les montants, et ce qui suit un mot de rémunération", () => {
    const propre = sansMontants("Prétentions 55 k€, TJM 600, salaire actuel : 48 000 € brut, ok à 52K.");
    expect(propre).not.toMatch(/55|600|48|52/);
    expect(propre).toContain("[montant]");
  });

  it("garde les nombres qui ne sont pas des montants", () => {
    expect(sansMontants("5 ans d'expérience, Java 17, 3 missions")).toBe("5 ans d'expérience, Java 17, 3 missions");
  });
});

describe("ce qui part vers Claude : le CV seulement", () => {
  const identite = { prenom: "Léa", nom: "Garnier" };

  it("un CV sans nom, coordonnées ni montant", () => {
    const cv = cvPourIa("Léa GARNIER\nlea.garnier@exemple.fr\n06 12 34 56 78\nData engineer, salaire 50 000 €\nSpark, Kafka", identite, "L_GA")!;
    expect(cv).not.toMatch(/Garnier|exemple\.fr|06 12|50 000/i);
    expect(cv).toContain("L_GA");
    expect(cv).toContain("Kafka");
  });

  it("rien sans CV lu", () => {
    expect(cvPourIa(null, identite, "L_GA")).toBeNull();
    expect(cvPourIa("   ", identite, "L_GA")).toBeNull();
  });
});

describe("intercontratsDabord", () => {
  it("met les intercontrats en tête, l'ordre de Claude gardé dans chaque groupe", () => {
    const ordre = [{ numero: 3 }, { numero: 1 }, { numero: 4 }, { numero: 2 }];
    expect(intercontratsDabord(ordre, (n) => n === 1 || n === 2).map((o) => o.numero)).toEqual([1, 2, 3, 4]);
  });
});
