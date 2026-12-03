/**
 * =============================================================================
 *  Les contrôles d'écran choisissent leurs données dans un ORDRE FIXE
 * =============================================================================
 *  `npm run test:ecrans` choisit dans la base un compte, une mission, une
 *  personne « MANAGER »… Sans tri, PostgreSQL rend les lignes dans l'ordre où
 *  il les trouve, et cet ordre change après un `db:seed` : le 03/12/2026, les
 *  contrôles 10 et 26 passaient sur le poste et échouaient en CI, sur le même
 *  code, parce qu'ils n'avaient pas tiré les mêmes lignes.
 *
 *  Ce test lit `scripts/tester-ecrans.ts` et refuse toute lecture
 *  `findFirst` / `findMany` sans `orderBy`. Il ne lit aucune base.
 * =============================================================================
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SCRIPT = path.join(__dirname, "..", "scripts", "tester-ecrans.ts");

/** Chaque appel `db.<modèle>.findFirst(…)` / `findMany(…)`, avec ses arguments. */
function lectures(source: string): { appel: string; ligne: number; arguments: string }[] {
  const trouvees: { appel: string; ligne: number; arguments: string }[] = [];
  for (const m of source.matchAll(/db\.(\w+)\.(findFirst|findMany)\(/g)) {
    const debut = (m.index ?? 0) + m[0].length;
    let profondeur = 1;
    let i = debut;
    while (profondeur > 0 && i < source.length) {
      if (source[i] === "(") profondeur++;
      if (source[i] === ")") profondeur--;
      i++;
    }
    trouvees.push({
      appel: `db.${m[1]}.${m[2]}`,
      ligne: source.slice(0, m.index).split("\n").length,
      arguments: source.slice(debut, i - 1),
    });
  }
  return trouvees;
}

describe("les contrôles d'écran", () => {
  const source = readFileSync(SCRIPT, "utf8");
  const toutes = lectures(source);

  it("lisent bien la base (sinon ce test ne prouverait rien)", () => {
    expect(toutes.length).toBeGreaterThan(20);
  });

  it("trient chaque lecture qui peut rendre plusieurs lignes", () => {
    const sansTri = toutes.filter((lecture) => !/\borderBy\s*:/.test(lecture.arguments));
    expect(sansTri.map((lecture) => `${lecture.appel}, ligne ${lecture.ligne}`)).toEqual([]);
  });

  it("refusent une lecture sans tri (contre-épreuve)", () => {
    const fautive = 'const x = await db.compte.findFirst({ where: ACTIF, select: { id: true } });';
    expect(lectures(fautive).filter((l) => !/\borderBy\s*:/.test(l.arguments))).toHaveLength(1);
  });
});
