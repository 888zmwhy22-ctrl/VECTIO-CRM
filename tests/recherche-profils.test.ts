/**
 * Lot « Recherche de profils par l'IA » — les fonctions pures : les mots
 * trouvés dans le CV et les commentaires, et ce qui part vers Claude (sans
 * nom, coordonnées ni montant).
 */

import { describe, expect, it } from "vitest";
import {
  commentairesPourIa,
  cvPourIa,
  COMMENTAIRES_POUR_IA_MAX,
  motsTrouves,
  nomsConnus,
  remplacerNomsConnus,
  sansMontants,
} from "@/lib/recherche-profils";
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

describe("remplacerNomsConnus", () => {
  const noms = nomsConnus(
    [
      { prenom: "Gérard", nom: "Dumoulin" },
      { prenom: "Inès", nom: "Petit" },
    ],
    ["Nébula Banque", "Orion"],
  );

  it("remplace personnes et entreprises connues, accents et casse ignorés", () => {
    const texte = "Échange avec gerard DUMOULIN de NEBULA BANQUE puis avec Petit chez Orion.";
    const propre = remplacerNomsConnus(texte, noms);
    expect(propre).toBe("Échange avec [personne] de [entreprise] puis avec [personne] chez [entreprise].");
  });

  it("un nom d'un seul mot n'est remplacé que s'il porte une majuscule", () => {
    expect(remplacerNomsConnus("un petit projet", noms)).toBe("un petit projet");
  });
});

describe("ce qui part vers Claude", () => {
  const identite = { prenom: "Léa", nom: "Garnier" };
  const noms = nomsConnus([{ prenom: "Gérard", nom: "Dumoulin" }], ["Nébula Banque"]);

  it("des commentaires sans candidat, coordonnées, montant, civilité ni nom connu", () => {
    const envoye = commentairesPourIa(
      [
        "Léa Garnier très solide en Kafka, recommandée par Gérard Dumoulin (Nébula Banque).",
        "Rappeler au 06 12 34 56 78 ou lea.garnier@exemple.fr — prétentions 55 k€.",
        "Vu avec M. Lefranc, son ancien manager : rigoureuse.",
      ],
      identite,
      "L_GA",
      noms,
    )!;
    expect(envoye).not.toMatch(/Léa|Garnier|Gérard|Dumoulin|Nébula|Lefranc|06 12|exemple\.fr|55/i);
    expect(envoye).toContain("L_GA");
    expect(envoye).toContain("[personne]");
    expect(envoye).toContain("[entreprise]");
    expect(envoye).toContain("Kafka");
  });

  it("tronque les commentaires, les plus récents d'abord", () => {
    const envoye = commentairesPourIa(["récent", "x".repeat(5_000)], identite, "L_GA", noms)!;
    expect(envoye.startsWith("- récent")).toBe(true);
    expect(envoye.length).toBeLessThan(COMMENTAIRES_POUR_IA_MAX + 50);
  });

  it("un CV sans nom ni montant", () => {
    const cv = cvPourIa("Léa GARNIER\nlea.garnier@exemple.fr\nData engineer, salaire 50 000 €\nSpark, Kafka", identite, "L_GA")!;
    expect(cv).not.toMatch(/Garnier|exemple\.fr|50 000/i);
    expect(cv).toContain("Kafka");
  });
});

describe("intercontratsDabord", () => {
  it("met les intercontrats en tête, l'ordre de Claude gardé dans chaque groupe", () => {
    const ordre = [{ numero: 3 }, { numero: 1 }, { numero: 4 }, { numero: 2 }];
    expect(intercontratsDabord(ordre, (n) => n === 1 || n === 2).map((o) => o.numero)).toEqual([1, 2, 3, 4]);
  });
});
