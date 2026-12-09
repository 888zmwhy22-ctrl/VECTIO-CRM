import { describe, expect, it } from "vitest";
import { arbresParSociete, SANS_SOCIETE, type PersonneOrganigramme } from "@/lib/organigramme";

const societes = [
  { code: "GROUPE", nom: "Groupe VECTIO", couvreLeGroupe: true },
  { code: "MISTRAL", nom: "Vectio Mistral", couvreLeGroupe: false },
  { code: "CONSULTING", nom: "Vectio Consulting", couvreLeGroupe: false },
];
const p = (id: string, responsableId: string | null, s: string[], auGroupeDOffice = false): PersonneOrganigramme => ({
  id,
  responsableId,
  societes: s,
  auGroupeDOffice,
});

describe("arbresParSociete", () => {
  it("dessine un arbre par société, du haut vers les N-1", () => {
    const arbres = arbresParSociete(
      [p("louis", null, [], true), p("dir", "louis", ["MISTRAL"]), p("bm1", "dir", ["MISTRAL"]), p("bm2", "dir", ["MISTRAL"]), p("bmc", "louis", ["CONSULTING"])],
      societes,
      null,
    );
    expect(arbres.map((a) => a.code)).toEqual(["GROUPE", "MISTRAL", "CONSULTING"]);
    const mistral = arbres.find((a) => a.code === "MISTRAL")!;
    // Le responsable du directeur n'est pas de Mistral : le directeur ouvre l'arbre.
    expect(mistral.racines.map((r) => r.id)).toEqual(["dir"]);
    expect(mistral.racines[0].enfants.map((e) => e.id)).toEqual(["bm1", "bm2"]);
    expect(mistral.racines[0].taille).toBe(2);
    // Le COSMIC FOUNDER est au Groupe d'office, sans ligne de société.
    expect(arbres[0].racines.map((r) => r.id)).toEqual(["louis"]);
  });

  it("une personne de deux sociétés paraît dans les deux ; sans société, elle est nommée à part", () => {
    const arbres = arbresParSociete([p("a", null, ["MISTRAL", "CONSULTING"]), p("seul", null, [])], societes, null);
    expect(arbres.filter((a) => a.racines.some((r) => r.id === "a")).map((a) => a.code)).toEqual(["MISTRAL", "CONSULTING"]);
    expect(arbres.find((a) => a.code === SANS_SOCIETE)?.racines.map((r) => r.id)).toEqual(["seul"]);
    expect(arbres.some((a) => a.code === "GROUPE")).toBe(false);
  });

  it("ma branche passe en premier, et une boucle ne fait jamais tourner l'écran", () => {
    const arbres = arbresParSociete(
      [p("grand", null, ["MISTRAL"]), p("g1", "grand", ["MISTRAL"]), p("g2", "grand", ["MISTRAL"]), p("moi", null, ["MISTRAL"]), p("x", "y", ["MISTRAL"]), p("y", "x", ["MISTRAL"])],
      societes,
      "moi",
    );
    const mistral = arbres.find((a) => a.code === "MISTRAL")!;
    expect(mistral.racines[0].id).toBe("moi");
    const tous = (n: { id: string; enfants: { id: string; enfants: never[] }[] }[]): string[] => n.flatMap((x) => [x.id, ...tous(x.enfants as never)]);
    const ids = tous(mistral.racines as never);
    expect(ids.sort()).toEqual(["g1", "g2", "grand", "moi", "x", "y"]);
  });
});
