/**
 * Ma journée refondue (interrupteur JOURNEE_REFONDUE) : les points hebdo à
 * valider se regroupent par personne, et la section « Suivi & administration »
 * annonce ses familles par un compteur — une famille vide disparaît.
 */
import { describe, expect, it } from "vitest";
import { famillesDuSuivi, regrouperPointsAValider, type PointAValider } from "@/lib/journee-refondue";

const point = (personneId: string, nom: string, semaine: string, envoiAutomatique = false): PointAValider => ({
  personneId,
  nom,
  semaine,
  libelle: `Semaine du ${semaine}`,
  envoiAutomatique,
});

describe("regrouperPointsAValider", () => {
  it("rend une entrée par personne, ses semaines de la plus ancienne à la plus récente", () => {
    const groupes = regrouperPointsAValider([
      point("s", "Sofia Benali", "2026-11-30"),
      point("a", "Alex Martin", "2026-11-23"),
      point("s", "Sofia Benali", "2026-11-16"),
      point("s", "Sofia Benali", "2026-11-23", true),
      point("s", "Sofia Benali", "2026-11-09"),
    ]);
    expect(groupes.map((g) => g.nom)).toEqual(["Alex Martin", "Sofia Benali"]);
    const sofia = groupes[1];
    expect(sofia.semaines.map((s) => s.semaine)).toEqual(["2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30"]);
    expect(sofia.nonRelu).toBe(true);
    expect(groupes[0].nonRelu).toBe(false);
  });

  it("ne perd aucun point et distingue deux homonymes par leur identifiant", () => {
    const entree = [point("x", "Camille Durand", "2026-11-30"), point("y", "Camille Durand", "2026-11-30")];
    const groupes = regrouperPointsAValider(entree);
    expect(groupes).toHaveLength(2);
    expect(groupes.flatMap((g) => g.semaines)).toHaveLength(entree.length);
  });

  it("rend une liste vide pour aucun point", () => {
    expect(regrouperPointsAValider([])).toEqual([]);
  });
});

describe("famillesDuSuivi", () => {
  const vide = {
    pointsHebdo: null,
    bilans: { nombre: 0, enRetard: false },
    documents: { nombre: 0, enRetard: false },
    qualite: { nombre: 0, enRetard: false },
    suiviMissions: { nombre: 0, enRetard: false },
    rgpd: 0,
    acces: 0,
    ia: null,
    aCompleter: 0,
  } as const;

  it("ne rend aucune famille quand rien n'attend", () => {
    expect(famillesDuSuivi(vide)).toEqual([]);
  });

  it("compte chaque famille présente, dans l'ordre de la section, et seulement elles", () => {
    const familles = famillesDuSuivi({
      ...vide,
      aCompleter: 2,
      pointsHebdo: { mesPoints: 1, aValider: 4, enRetard: true },
      qualite: { nombre: 3, enRetard: false },
      rgpd: 1,
    });
    expect(familles.map((f) => [f.famille, f.nombre, f.urgent])).toEqual([
      ["POINTS_HEBDO", 5, true],
      ["QUALITE", 3, false],
      ["RGPD", 1, true],
      ["A_COMPLETER", 2, false],
    ]);
  });

  it("un plafond d'IA atteint est urgent, une simple alerte ne l'est pas", () => {
    expect(famillesDuSuivi({ ...vide, ia: "ATTEINT" })).toMatchObject([{ famille: "IA", nombre: 1, urgent: true }]);
    expect(famillesDuSuivi({ ...vide, ia: "ALERTE" })).toMatchObject([{ famille: "IA", nombre: 1, urgent: false }]);
  });
});
