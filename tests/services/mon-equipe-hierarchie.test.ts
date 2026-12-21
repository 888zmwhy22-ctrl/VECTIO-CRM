/**
 * =============================================================================
 *  « Mon équipe » : des frères restent des frères, le lecteur est la racine
 *  (bug signalé par Louis le 21/12/2026)
 * =============================================================================
 *  Gaëtan, Mathys et Alexis sont tous rattachés à Sophie, mais la vue de
 *  Sophie nichait Mathys et Alexis sous Gaëtan : la ligne du lecteur était
 *  retirée et les profondeurs restaient celles de l'organigramme brut. On
 *  vérifie ici, sur des données connues :
 *    - le lecteur est la première ligne, profondeur 0, marquée « moi » ;
 *    - deux personnes de même responsable ont la même profondeur, et le
 *      DESSIN (`arborescence`) ne niche jamais un frère sous un autre ;
 *    - le total est celui de moi + toute ma descendance.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { arborescence } from "@/lib/arborescence";
import { rangerMonEquipe } from "@/lib/mon-equipe";
import * as tableauDeBord from "@/lib/services/tableau-de-bord";
import { attendreReussite, contexteDUn, creerCandidatEnBase, creerUtilisateur } from "../outils";

const MAINTENANT = new Date(2026, 10, 12, 18, 0);
const DANS_LE_MOIS = new Date(2026, 10, 10, 10);

async function unSourcing(sourceurId: string) {
  const candidat = await creerCandidatEnBase({ proprietaireId: sourceurId, sourceParId: sourceurId });
  await db.candidat.update({ where: { id: candidat.id }, data: { creeLe: DANS_LE_MOIS } });
}

/** Sophie → { Gaëtan, Mathys, Alexis, Louis → Guillaume }. */
async function organigramme(habilitationDeSophie: "FOUNDER" | "MANAGER", responsableId?: string) {
  const sophie = await creerUtilisateur(habilitationDeSophie, { prenom: "Sophie", responsableId });
  const gaetan = await creerUtilisateur("MANAGER", { prenom: "Gaëtan", responsableId: sophie.id });
  const mathys = await creerUtilisateur("MANAGER", { prenom: "Mathys", responsableId: sophie.id });
  const alexis = await creerUtilisateur("MANAGER", { prenom: "Alexis", responsableId: sophie.id });
  const louis = await creerUtilisateur("MANAGER", { prenom: "Louis", responsableId: sophie.id });
  const guillaume = await creerUtilisateur("MANAGER", { prenom: "Guillaume", responsableId: louis.id });
  return { sophie, gaetan, mathys, alexis, louis, guillaume };
}

const lire = async (personne: { id: string; code: string }) =>
  attendreReussite(await tableauDeBord.lireTableauDeBord({ periodicite: "MOIS" }, contexteDUn(personne), MAINTENANT))!;

/** La profondeur DESSINÉE de chaque personne : ce que l'écran montre vraiment. */
const profondeursDessinees = (lignes: { id: string; profondeur: number }[]) => {
  const noeuds = arborescence(lignes.map((ligne) => ligne.profondeur));
  return new Map(lignes.map((ligne, i) => [ligne.id, noeuds[i]!.profondeur]));
};

describe("« Mon équipe » vue par Sophie : des frères, jamais nichés", () => {
  for (const habilitation of ["FOUNDER", "MANAGER"] as const) {
    it(`Sophie ${habilitation} : racine, frères au même niveau, Guillaume sous Louis`, async () => {
      const chef = habilitation === "MANAGER" ? await creerUtilisateur("FOUNDER", { prenom: "Fanny" }) : null;
      const o = await organigramme(habilitation, chef?.id);
      const equipe = (await lire(o.sophie)).equipeTableau!;

      // Le symptôme signalé d'abord : jamais un frère dessiné sous un autre.
      const dessin = profondeursDessinees(equipe.lignes);
      const freres = [o.gaetan, o.mathys, o.alexis, o.louis].map((p) => dessin.get(p.id));
      expect(new Set(freres).size).toBe(1);
      expect(dessin.get(o.guillaume.id)).toBe(freres[0]! + 1);
      expect(freres).toEqual([1, 1, 1, 1]);
      expect(dessin.get(o.guillaume.id)).toBe(2);
      // Et la donnée elle-même, pas seulement le dessin.
      const brute = new Map(equipe.lignes.map((ligne) => [ligne.id, ligne.profondeur]));
      expect([o.gaetan, o.mathys, o.alexis, o.louis].map((p) => brute.get(p.id))).toEqual([1, 1, 1, 1]);
      expect(brute.get(o.guillaume.id)).toBe(2);
      // Guillaume suit immédiatement Louis (son manager), jamais ailleurs.
      const ids = equipe.lignes.map((ligne) => ligne.id);
      expect(ids.indexOf(o.guillaume.id)).toBe(ids.indexOf(o.louis.id) + 1);

      // Le lecteur est la RACINE : première ligne, profondeur 0, marquée « moi ».
      expect(equipe.lignes[0]).toMatchObject({ id: o.sophie.id, profondeur: 0, estMoi: true });
      expect(equipe.lignes.filter((ligne) => ligne.estMoi)).toHaveLength(1);
      // Le libellé compact (21/12/2026) : « Prénom N. », jamais coupé.
      expect(equipe.lignes.find((l) => l.id === o.guillaume.id)!.nomCourt).toMatch(/^Guillaume \S\.$/);
    });
  }

  it("le total est moi + toute ma descendance, et la somme exacte des lignes", async () => {
    const o = await organigramme("MANAGER", (await creerUtilisateur("FOUNDER", { prenom: "Fanny" })).id);
    await unSourcing(o.sophie.id);
    await unSourcing(o.gaetan.id);
    await unSourcing(o.guillaume.id);
    const equipe = (await lire(o.sophie)).equipeTableau!;
    const ids = equipe.lignes.map((ligne) => ligne.id);
    expect(new Set(ids)).toEqual(
      new Set([o.sophie, o.gaetan, o.mathys, o.alexis, o.louis, o.guillaume].map((p) => p.id)),
    );
    expect(equipe.total.recrutement.SOURCE.realise).toBe(3);
    const somme = equipe.lignes.reduce((total, ligne) => total + ligne.recrutement.SOURCE.realise, 0);
    expect(equipe.total.recrutement.SOURCE.realise).toBe(somme);
  });
});

describe("rangerMonEquipe (pur) : deux personnes de même responsable ont la même profondeur", () => {
  const n1 = new Map<string, string[]>([
    ["sophie", ["gaetan", "mathys", "alexis", "louis"]],
    ["louis", ["guillaume"]],
    ["chef", ["sophie", "autre"]],
    ["autre", ["x"]],
  ]);

  it("le lecteur est la racine, même s'il a un responsable au-dessus", () => {
    const lignes = rangerMonEquipe({ moi: "sophie", moiAffiche: true, autresRacines: ["chef"], n1Directs: n1, affiche: () => true });
    expect(lignes[0]).toEqual({ id: "sophie", profondeur: 0, estMoi: true });
    const p = new Map(lignes.map((l) => [l.id, l.profondeur]));
    expect(["gaetan", "mathys", "alexis", "louis"].map((id) => p.get(id))).toEqual([1, 1, 1, 1]);
    expect(p.get("guillaume")).toBe(2);
    // L'autre arbre du groupe suit, sans redoubler Sophie.
    expect(lignes.filter((l) => l.id === "sophie")).toHaveLength(1);
    expect(p.get("chef")).toBe(0);
    expect(p.get("autre")).toBe(1);
    expect(p.get("x")).toBe(2);
  });

  it("un manager masqué (autre société) ne décale pas ses frères : ses n-1 remontent", () => {
    const lignes = rangerMonEquipe({
      moi: "sophie",
      moiAffiche: true,
      autresRacines: [],
      n1Directs: n1,
      affiche: (id) => id !== "louis",
    });
    const p = new Map(lignes.map((l) => [l.id, l.profondeur]));
    expect(p.has("louis")).toBe(false);
    expect(["gaetan", "mathys", "alexis", "guillaume"].map((id) => p.get(id))).toEqual([1, 1, 1, 1]);
  });

  it("sans ligne pour le lecteur (hors pilotage), ses n-1 sont des racines, toujours frères", () => {
    const lignes = rangerMonEquipe({ moi: "sophie", moiAffiche: false, autresRacines: [], n1Directs: n1, affiche: () => true });
    const p = new Map(lignes.map((l) => [l.id, l.profondeur]));
    expect(["gaetan", "mathys", "alexis", "louis"].map((id) => p.get(id))).toEqual([0, 0, 0, 0]);
    expect(p.get("guillaume")).toBe(1);
  });
});
