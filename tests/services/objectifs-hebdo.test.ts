/**
 * =============================================================================
 *  Lot C — les objectifs de la semaine (décisions de Louis du 08/12/2026)
 * =============================================================================
 *  Une semaine a son objectif, un nombre entier, indépendant du mois. Sans
 *  saisie, elle PROPOSE l'objectif du mois ÷ ses semaines, arrondi au-dessus.
 *  Le mois ne se recalcule jamais à partir de ses semaines.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { estUneSemaine, moisDeLaSemaine, propositionDeLaSemaine, semainesDuMois } from "@/lib/objectifs-hebdo";
import * as objectifs from "@/lib/services/objectifs";
import { attendreEchec, attendreReussite, contexteDUn, creerUtilisateur } from "../outils";

const AVANT_2026 = new Date("2025-12-01T10:00:00");

describe("le calcul, sans base", () => {
  it("une semaine appartient au mois de son jeudi", () => {
    expect(moisDeLaSemaine("2025-12-29")).toEqual({ annee: 2026, mois: 1 });
    expect(moisDeLaSemaine("2026-03-30")).toEqual({ annee: 2026, mois: 4 });
    expect(semainesDuMois({ annee: 2026, mois: 1 })).toEqual(["2025-12-29", "2026-01-05", "2026-01-12", "2026-01-19", "2026-01-26"]);
    expect(semainesDuMois({ annee: 2026, mois: 2 })).toHaveLength(4);
    expect(estUneSemaine("2026-01-05", "2026-01-11")).toBe(true);
    expect(estUneSemaine("2026-01-06", "2026-01-12")).toBe(false);
  });

  it("la proposition arrondit au-dessus", () => {
    expect(propositionDeLaSemaine(BigInt(10), 4)).toBe(BigInt(3));
    expect(propositionDeLaSemaine(BigInt(12), 4)).toBe(BigInt(3));
    expect(propositionDeLaSemaine(BigInt(0), 5)).toBe(BigInt(0));
  });
});

describe("en base", () => {
  async function situation() {
    const founder = await creerUtilisateur("FOUNDER");
    const bm = await creerUtilisateur("MANAGER", { responsableId: founder.id });
    return { ctx: contexteDUn(founder), bm };
  }
  const lire = async (utilisateurId: string, debut: string, fin: string) =>
    (await objectifs.lireObjectifsSurPeriode({ utilisateurIds: [utilisateurId], debut, fin, indicateurs: ["P_PLUS"] }))[0] ?? null;

  it("sans saisie, la semaine propose le mois ÷ ses semaines ; saisie, elle garde sa valeur ; le mois ne bouge pas", async () => {
    const { ctx, bm } = await situation();
    attendreReussite(
      await objectifs.fixerObjectif(
        { utilisateurId: bm.id, periodicite: "MOIS", debutPeriode: "2026-02-01", indicateur: "P_PLUS", cible: "10" },
        ctx,
        AVANT_2026,
      ),
    );
    const proposee = await lire(bm.id, "2026-02-09", "2026-02-15");
    expect([Number(proposee?.cible.n), proposee?.proposee]).toEqual([3, true]);

    attendreReussite(
      await objectifs.fixerObjectif(
        { utilisateurId: bm.id, periodicite: "SEMAINE", debutPeriode: "2026-02-09", indicateur: "P_PLUS", cible: "7" },
        ctx,
        AVANT_2026,
      ),
    );
    const saisie = await lire(bm.id, "2026-02-09", "2026-02-15");
    expect([Number(saisie?.cible.n), saisie?.proposee ?? false, saisie?.saisie?.echelle]).toEqual([7, false, "SEMAINE"]);
    // La semaine voisine propose toujours ; le mois reste 10.
    expect(Number((await lire(bm.id, "2026-02-16", "2026-02-22"))?.cible.n)).toBe(3);
    expect(Number((await lire(bm.id, "2026-02-01", "2026-02-28"))?.cible.n)).toBe(10);
    expect(await db.journalModification.count({ where: { objet: "OBJECTIF_HEBDO" } })).toBeGreaterThan(0);
  });

  it("un objectif de semaine est entier, et une semaine passée ne change plus", async () => {
    const { ctx, bm } = await situation();
    const semaine = { utilisateurId: bm.id, periodicite: "SEMAINE", debutPeriode: "2026-02-09", indicateur: "P_PLUS" };
    attendreEchec(await objectifs.fixerObjectif({ ...semaine, cible: "2,5" }, ctx, AVANT_2026));
    expect(attendreEchec(await objectifs.fixerObjectif({ ...semaine, cible: "4" }, ctx, new Date("2026-03-01T10:00:00"))).message).toMatch(
      /passée/,
    );
    // Un niveau (ETP) n'a pas d'objectif de semaine.
    attendreEchec(await objectifs.fixerObjectif({ ...semaine, indicateur: "ETP", cible: "3" }, ctx, AVANT_2026));
  });
});

describe("la cascade", () => {
  it("une semaine d'équipe est la somme des semaines de ses N-1 ; elle ne se tape pas, une feuille si", async () => {
    const founder = await creerUtilisateur("FOUNDER");
    const directeur = await creerUtilisateur("DIRECTEUR", { responsableId: founder.id });
    const [a, b] = await Promise.all([
      creerUtilisateur("MANAGER", { responsableId: directeur.id }),
      creerUtilisateur("MANAGER", { responsableId: directeur.id }),
    ]);
    const ctxF = contexteDUn(founder);
    const ctxD = contexteDUn(directeur);
    const mois = (utilisateurId: string, cible: string, ctx: typeof ctxF) =>
      objectifs.fixerObjectif({ utilisateurId, periodicite: "MOIS", debutPeriode: "2026-02-01", indicateur: "P_PLUS", cible }, ctx, AVANT_2026);
    attendreReussite(await mois(a.id, "5", ctxD));
    attendreReussite(await mois(b.id, "5", ctxD));
    // À la semaine : 2 + 2 proposés pour les n-1 (5 ÷ 4, au-dessus) ; le directeur, leur somme.
    const semaine = { periodicite: "SEMAINE", debutPeriode: "2026-02-09" } as const;
    const lu = attendreReussite(await objectifs.lireObjectifs(semaine, ctxF, AVANT_2026));
    expect(lu.alertes).toHaveLength(0);
    const sien = lu.objectifs.find((o) => o.utilisateurId === directeur.id && o.indicateur === "P_PLUS")!;
    expect([sien.cible, sien.depasse]).toEqual([4, false]);

    // Le total de la semaine ne se tape pas ; celle d'une feuille, si — et le total suit.
    expect(
      attendreEchec(await objectifs.fixerObjectif({ utilisateurId: directeur.id, ...semaine, indicateur: "P_PLUS", cible: "1" }, ctxF, AVANT_2026)).code,
    ).toBe("ETAT");
    attendreReussite(await objectifs.fixerObjectif({ utilisateurId: a.id, ...semaine, indicateur: "P_PLUS", cible: "1" }, ctxD, AVANT_2026));
    const apres = attendreReussite(await objectifs.lireObjectifs(semaine, ctxF, AVANT_2026));
    expect(apres.objectifs.find((o) => o.utilisateurId === directeur.id && o.indicateur === "P_PLUS")?.cible).toBe(3);
  });

});
