/**
 * =============================================================================
 *  L'objectif d'une société à toutes les échelles (décision de Louis du
 *  10/12/2026) — le calcul pur, sans base
 * =============================================================================
 *  Divisé vers le bas (arrondi au-dessus), additionné vers le haut, une valeur
 *  tapée primant toujours ; puis l'entonnoir à la période affichée.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { retenirTaux, type ColonneCascade } from "@/lib/objectifs-cascade";
import {
  cleSaisie,
  enfantsDe,
  parentDe,
  resoudreObjectifSociete,
  type PeriodeSociete,
} from "@/lib/objectifs-societe-periodes";

const n = (valeur: number) => BigInt(valeur);
const taux = retenirTaux({}, null);

const ANNEE: PeriodeSociete = { periodicite: "ANNEE", debut: "2026-01-01" };
const T1: PeriodeSociete = { periodicite: "TRIMESTRE", debut: "2026-01-01" };
const T2: PeriodeSociete = { periodicite: "TRIMESTRE", debut: "2026-04-01" };
const JANVIER: PeriodeSociete = { periodicite: "MOIS", debut: "2026-01-01" };
const FEVRIER: PeriodeSociete = { periodicite: "MOIS", debut: "2026-02-01" };
const MARS: PeriodeSociete = { periodicite: "MOIS", debut: "2026-03-01" };
// Janvier 2026 a cinq semaines (jeudis 1, 8, 15, 22, 29) ; la première commence le lundi 29 décembre 2025.
const SEMAINE_1: PeriodeSociete = { periodicite: "SEMAINE", debut: "2025-12-29" };
const SEMAINE_3: PeriodeSociete = { periodicite: "SEMAINE", debut: "2026-01-12" };

const saisies = (...entrees: [PeriodeSociete, Partial<Record<ColonneCascade, number>>][]) =>
  new Map(entrees.map(([periode, valeurs]) => [cleSaisie(periode), Object.fromEntries(Object.entries(valeurs).map(([c, v]) => [c, n(v!)]))]));
const lire = (periode: PeriodeSociete, s: ReturnType<typeof saisies>) => resoudreObjectifSociete({ saisies: s, taux, periode });

describe("les échelles d'une société", () => {
  it("une année a 4 trimestres, un trimestre 3 mois, un mois ses semaines (celles de son jeudi)", () => {
    expect(enfantsDe(ANNEE).map((p) => p.debut)).toEqual(["2026-01-01", "2026-04-01", "2026-07-01", "2026-10-01"]);
    expect(enfantsDe(T2).map((p) => p.debut)).toEqual(["2026-04-01", "2026-05-01", "2026-06-01"]);
    expect(enfantsDe(JANVIER)).toHaveLength(5);
    expect(enfantsDe(JANVIER)[0]).toEqual(SEMAINE_1);
    expect(parentDe(SEMAINE_1)).toEqual(JANVIER);
    expect(parentDe(MARS)).toEqual(T1);
    expect(parentDe(T2)).toEqual(ANNEE);
    expect(parentDe(ANNEE)).toBeNull();
  });
});

describe("tapé dans n'importe quelle vue", () => {
  it("tapé à l'ANNÉE : il est l'objectif de l'année, et se divise vers le bas, arrondi au-dessus", () => {
    const s = saisies([ANNEE, { R_PLUS: 100 }]);
    expect(lire(ANNEE, s).R_PLUS).toEqual({ valeur: n(100), proposee: false });
    expect(lire(T1, s).R_PLUS).toEqual({ valeur: n(25), proposee: true });
    expect(lire(JANVIER, s).R_PLUS).toEqual({ valeur: n(9), proposee: true }); // 25 ÷ 3 → 9
    expect(lire(SEMAINE_3, s).R_PLUS).toEqual({ valeur: n(2), proposee: true }); // 9 ÷ 5 → 2
  });

  it("tapé au TRIMESTRE : objectif du trimestre ; mois divisés ; l'année est la somme", () => {
    const s = saisies([T1, { R_PLUS: 10 }]);
    expect(lire(T1, s).R_PLUS).toEqual({ valeur: n(10), proposee: false });
    expect(lire(FEVRIER, s).R_PLUS).toEqual({ valeur: n(4), proposee: true }); // 10 ÷ 3 → 4
    expect(lire(ANNEE, s).R_PLUS!.valeur).toBe(n(10));
    // Rien d'autre n'est tapé : le deuxième trimestre n'a pas d'objectif.
    expect(lire(T2, s).R_PLUS).toBeUndefined();
  });

  it("tapé à la SEMAINE : objectif de la semaine ; le mois et au-dessus en sont la somme", () => {
    const s = saisies([SEMAINE_1, { R_PLUS: 2 }], [SEMAINE_3, { R_PLUS: 3 }]);
    expect(lire(SEMAINE_3, s).R_PLUS).toEqual({ valeur: n(3), proposee: false });
    expect(lire(JANVIER, s).R_PLUS!.valeur).toBe(n(5));
    expect(lire(T1, s).R_PLUS!.valeur).toBe(n(5));
    expect(lire(ANNEE, s).R_PLUS!.valeur).toBe(n(5));
    // Une somme où des semaines manquent reste grise.
    expect(lire(JANVIER, s).R_PLUS!.proposee).toBe(true);
  });

  it("une somme d'enfants TOUS tapés est noire ; une seule déduite la rend grise", () => {
    const tous = saisies([JANVIER, { R_PLUS: 4 }], [FEVRIER, { R_PLUS: 5 }], [MARS, { R_PLUS: 6 }]);
    expect(lire(T1, tous).R_PLUS).toEqual({ valeur: n(15), proposee: false });
    const deux = saisies([JANVIER, { R_PLUS: 4 }], [FEVRIER, { R_PLUS: 5 }]);
    expect(lire(T1, deux).R_PLUS).toEqual({ valeur: n(9), proposee: true });
  });
});

describe("une valeur tapée PRIME sur une valeur déduite", () => {
  it("vers le bas : le mois tapé l'emporte sur la part de l'année, ses frères gardent la leur", () => {
    const s = saisies([ANNEE, { R_PLUS: 120 }], [JANVIER, { R_PLUS: 20 }]);
    expect(lire(JANVIER, s).R_PLUS).toEqual({ valeur: n(20), proposee: false });
    expect(lire(FEVRIER, s).R_PLUS).toEqual({ valeur: n(10), proposee: true }); // 120 ÷ 4 ÷ 3
    // Le trimestre, non tapé, additionne : 20 + 10 + 10.
    expect(lire(T1, s).R_PLUS).toEqual({ valeur: n(40), proposee: true });
    // Les semaines de janvier partent du mois tapé : 20 ÷ 5.
    expect(lire(SEMAINE_3, s).R_PLUS).toEqual({ valeur: n(4), proposee: true });
  });

  it("vers le haut : l'année tapée l'emporte sur la somme de ses mois", () => {
    const s = saisies([ANNEE, { R_PLUS: 120 }], [JANVIER, { R_PLUS: 20 }]);
    expect(lire(ANNEE, s).R_PLUS).toEqual({ valeur: n(120), proposee: false });
  });

  it("dans l'entonnoir : chaque étape se tape à part ; le reste se déduit à la vue courante", () => {
    const s = saisies([ANNEE, { R_PLUS: 120 }], [JANVIER, { COLD_CALL: 500 }]);
    // L'année : R+ tapé, RT déduit du R+ de l'année, Calls = somme (janvier tapé).
    const annee = lire(ANNEE, s);
    expect(annee.RT).toEqual({ valeur: n(400), proposee: true }); // 120 à 30 %
    expect(annee.COLD_CALL!.proposee).toBe(true);
    // Janvier : son R+ est une part, ses Calls tapés restent noirs.
    const janvier = lire(JANVIER, s);
    expect(janvier.R_PLUS).toEqual({ valeur: n(10), proposee: true });
    expect(janvier.RT).toEqual({ valeur: n(34), proposee: true });
    expect(janvier.COLD_CALL).toEqual({ valeur: n(500), proposee: false });
  });

  it("rien de tapé : aucun objectif, à aucune échelle", () => {
    const vide = saisies();
    for (const periode of [ANNEE, T1, JANVIER, SEMAINE_3]) expect(lire(periode, vide)).toEqual({});
  });
});
