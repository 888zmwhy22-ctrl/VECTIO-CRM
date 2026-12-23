/**
 * Objectifs — la grille colorée en dégradé, et le « Total du périmètre » en
 * somme automatique (décisions de Louis du 23/12/2026).
 *
 *  1. Un Founder qui a posé SES objectifs voyait la semaine en cours et les
 *     semaines à venir rester grises : sa part perso, sans périmètre tapé,
 *     sautait à la lecture, et une semaine à venir n'avait jamais d'objectif.
 *     « RDV planifiés » se juge sur l'objectif de P+ (le même rendez-vous).
 *  2. Le périmètre de qui a une équipe est la SOMME de sa part perso et des
 *     périmètres de ses N-1 : il ne se tape plus, et TOUS les lecteurs — grille,
 *     point hebdo, jauges du Cockpit, Ma journée — lisent cette somme.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as objectifs from "@/lib/services/objectifs";
import * as tableauDeBord from "@/lib/services/tableau-de-bord";
import * as pointsHebdo from "@/lib/services/points-hebdo";
import { COLONNES_CASCADE } from "@/lib/objectifs-cascade";
import { db } from "@/lib/db";
import { attendreReussite, contexteDUn, creerUtilisateur, rattacherA } from "../outils";

/** Le mercredi 23 décembre 2026 : la semaine du 21 est en cours. */
const MAINTENANT = new Date(2026, 11, 23, 10);
const COURANTE = "2026-12-21";
/** La S53 : son jeudi (31 décembre) la range en décembre. */
const S53 = "2026-12-28";
const JANVIER = "2027-01-04";

async function equipe() {
  const cosmic = await creerUtilisateur("COSMIC_FOUNDER", { prenom: "Cosmic" });
  const bm = await creerUtilisateur("MANAGER", { responsableId: cosmic.id, prenom: "Bm" });
  for (const personne of [cosmic, bm]) await rattacherA(personne.id, "mistral");
  return { cosmic, bm };
}

const perso = (ctx: ReturnType<typeof contexteDUn>, utilisateurId: string, debutPeriode: string, indicateur: string, cible: string) =>
  objectifs.fixerPartPerso({ utilisateurId, periodicite: "MOIS", debutPeriode, indicateur, cible }, ctx, MAINTENANT);

async function grille(ctx: ReturnType<typeof contexteDUn>) {
  return attendreReussite(await tableauDeBord.lireTableauDeBord({ periodicite: "SEMAINE" }, ctx, MAINTENANT))!.grille;
}

function caseDe(g: Awaited<ReturnType<typeof grille>>, personneId: string, indicateur: string, semaine: string) {
  const rang = g.semaines.findIndex((s) => s.cle === semaine);
  expect(rang, `semaine ${semaine} affichée`).toBeGreaterThanOrEqual(0);
  const ligne = g.personnes.find((p) => p.id === personneId)?.lignes.find((l) => l.indicateur === indicateur);
  return ligne!.cases[rang];
}

async function rendezVousPlanifie(auteurId: string, le: Date) {
  return db.activite.create({
    data: {
      type: "RDV",
      sujet: "Rendez-vous",
      dateActivite: le,
      etapeBusiness: "P_PLUS",
      etatRendezVous: "PRIS",
      rendezVousPrisLe: new Date(2026, 11, 22, 9),
      natureCompte: "PROSPECT",
      auteurId,
    },
  });
}

describe("la grille lit les objectifs d'un Founder, semaine en cours et à venir", () => {
  it("sa part perso colore la semaine en cours, la S53 et janvier ; « RDV planifiés » prend l'objectif de P+", async () => {
    const { cosmic } = await equipe();
    const ctx = contexteDUn(cosmic);
    // 10 P+ en décembre (5 semaines : 2 par semaine), 4 en janvier (4 semaines : 1).
    attendreReussite(await perso(ctx, cosmic.id, "2026-12-01", "P_PLUS", "10"));
    attendreReussite(await perso(ctx, cosmic.id, "2027-01-01", "P_PLUS", "4"));
    await rendezVousPlanifie(cosmic.id, new Date(2026, 11, 29, 10));

    const g = await grille(ctx);
    // La semaine en cours : jugée sur 2, rien de fait → rouge, jamais gris.
    const courante = caseDe(g, cosmic.id, "P_PLUS", COURANTE);
    expect(courante).toMatchObject({ objectif: 2, objectifDerive: true });
    expect(courante.etat).not.toBe("NEUTRE");
    // « RDV planifiés » : l'objectif de P+.
    expect(caseDe(g, cosmic.id, "RDV_PLANIFIE", COURANTE).objectif).toBe(2);
    // La S53 : un rendez-vous planifié sur 2 → à mi-chemin.
    expect(caseDe(g, cosmic.id, "RDV_PLANIFIE", S53)).toMatchObject({ valeur: 1, objectif: 2, etat: "A_MI_CHEMIN" });
    // Janvier : l'objectif de la semaine (1), rien de planifié → rouge.
    expect(caseDe(g, cosmic.id, "RDV_PLANIFIE", JANVIER)).toMatchObject({ valeur: 0, objectif: 1, etat: "TRES_EN_RETARD" });
    // Une ligne qui ne se planifie pas montre son objectif, sans juger l'avenir.
    expect(caseDe(g, cosmic.id, "P_PLUS", S53)).toMatchObject({ valeur: null, objectif: 2, etat: "NEUTRE" });
    // D+ n'est pas dans l'entonnoir : sans objectif posé, la ligne reste neutre.
    expect(caseDe(g, cosmic.id, "D_PLUS", COURANTE)).toMatchObject({ objectif: null, etat: "NEUTRE" });
  });

  it("une équipe sans part perso : la ligne du Founder reste neutre, jamais « atteinte » face à zéro", async () => {
    const { cosmic, bm } = await equipe();
    const ctx = contexteDUn(cosmic);
    // Seul le BM a un objectif : le total du Founder (10) est la somme, sa part à lui n'existe pas.
    attendreReussite(
      await objectifs.fixerObjectif(
        { utilisateurId: bm.id, periodicite: "MOIS", debutPeriode: "2026-12-01", indicateur: "P_PLUS", cible: "10", prospectsSeulement: false },
        ctx,
        MAINTENANT,
      ),
    );
    await rendezVousPlanifie(cosmic.id, new Date(2026, 11, 22, 10));
    const g = await grille(ctx);
    expect(caseDe(g, cosmic.id, "P_PLUS", COURANTE)).toMatchObject({ valeur: 1, objectif: null, etat: "NEUTRE" });
    expect(caseDe(g, bm.id, "P_PLUS", COURANTE).objectif).toBe(2);
    // « Mon équipe » : sa ligne montre le chiffre seul ; le total, la somme.
    const tableau = attendreReussite(await tableauDeBord.lireTableauDeBord({ periodicite: "MOIS" }, ctx, MAINTENANT))!;
    expect(tableau.equipeTableau?.lignes.find((l) => l.id === cosmic.id)?.business.P_PLUS.cible).toBeNull();
  });

  it("le dégradé suit le réalisé : objectif 5, de 0 à 5 faits, du rouge au vert", async () => {
    const { cosmic } = await equipe();
    const ctx = contexteDUn(cosmic);
    // 25 cold calls en décembre : 5 par semaine.
    attendreReussite(await perso(ctx, cosmic.id, "2026-12-01", "COLD_CALL", "25"));
    const etats: string[] = [];
    for (let fait = 0; fait <= 5; fait += 1) {
      if (fait > 0) {
        await db.activite.create({
          data: { type: "APPEL", sujet: "Cold call", dateActivite: new Date(2026, 11, 14, 10, fait), etapeBusiness: "COLD_CALL", auteurId: cosmic.id },
        });
      }
      const c = caseDe(await grille(ctx), cosmic.id, "COLD_CALL", "2026-12-14");
      expect(c.objectif).toBe(5);
      etats.push(c.etat);
    }
    expect(etats).toEqual(["TRES_EN_RETARD", "TRES_EN_RETARD", "EN_RETARD", "A_MI_CHEMIN", "PRESQUE", "ATTEINT"]);
  });
});

describe("le périmètre d'une équipe est la somme, pour tous les lecteurs", () => {
  /** Un chef avec un BM, et un ancien périmètre tapé de 20 qui ne doit plus compter. */
  async function chefAvecAncienneCible() {
    const founder = await creerUtilisateur("FOUNDER", { prenom: "Fanny" });
    const chef = await creerUtilisateur("MANAGER", { responsableId: founder.id, prenom: "Chef" });
    const bm = await creerUtilisateur("MANAGER", { responsableId: chef.id, prenom: "Bm" });
    for (const personne of [founder, chef, bm]) await rattacherA(personne.id, "mistral");
    attendreReussite(
      await objectifs.fixerObjectif(
        { utilisateurId: bm.id, periodicite: "MOIS", debutPeriode: "2026-12-01", indicateur: "P_PLUS", cible: "10", prospectsSeulement: false },
        contexteDUn(chef),
        MAINTENANT,
      ),
    );
    attendreReussite(await perso(contexteDUn(chef), chef.id, "2026-12-01", "P_PLUS", "5"));
    // L'ANCIENNE cible, posée comme avant le 23/12/2026 : 20, qui divergeait.
    const annuel = await db.objectifAnnuel.findFirstOrThrow({
      where: { utilisateurId: chef.id, indicateur: "P_PLUS", annee: 2026 },
      orderBy: { id: "asc" },
    });
    await db.objectifMensuel.update({ where: { objectifId_mois: { objectifId: annuel.id, mois: 12 } }, data: { valeur: BigInt(20) } });
    return { founder, chef, bm };
  }

  it("Cockpit, Ma journée et l'écran Objectifs lisent 15 (5 + 10), jamais l'ancien 20", async () => {
    const { chef } = await chefAvecAncienneCible();
    const ctx = contexteDUn(chef);
    const lus = await objectifs.lireObjectifsSurPeriode({ utilisateurIds: [chef.id], debut: "2026-12-01", fin: "2026-12-31", indicateurs: ["P_PLUS"] });
    expect(Number(lus[0].cible.n)).toBe(15);

    const jauge = attendreReussite(await tableauDeBord.lireTableauDeBord({ periodicite: "MOIS" }, ctx, MAINTENANT))!.jauges.find(
      (j) => j.indicateur === "P_PLUS",
    )!;
    expect(jauge).toMatchObject({ cible: 15, reparti: 10, part: 5 });
  });

  it("le point hebdo juge sur la part perso, tirée de la somme — pas sur l'ancien périmètre", async () => {
    const { chef } = await chefAvecAncienneCible();
    const point = attendreReussite(
      await pointsHebdo.lirePointHebdo({ personneId: chef.id, semaine: COURANTE }, contexteDUn(chef), MAINTENANT),
    ) as { chiffres: { indicateur: string; objectif: number | null }[] };
    // Sa part perso, 5 en décembre, ramenée à la semaine : 1 (5 ÷ 5 semaines).
    // Le périmètre tapé (20) n'y entre plus : le point juge la part perso choisie.
    expect(point.chiffres.find((c) => c.indicateur === "P_PLUS")?.objectif).toBe(1);
    expect(point.chiffres.find((c) => c.indicateur === "RDV_PLANIFIE")?.objectif).toBe(1);
  });

  it("le variable ne lit aucune colonne de l'entonnoir : la somme ne peut pas le déplacer", () => {
    // Le variable lit les objectifs de D+, d'ETP et de marge réelle — hors de
    // la cascade. Le jour où il en lirait une, ce test le dit.
    const source = readFileSync("src/lib/services/variables.ts", "utf8");
    const lus = [...source.matchAll(/indicateurs:\s*\[([^\]]*)\]/g)].flatMap((m) => [...m[1].matchAll(/"([A-Z_]+)"/g)].map((x) => x[1]));
    expect(lus.length).toBeGreaterThan(0);
    expect(lus.filter((indicateur) => (COLONNES_CASCADE as readonly string[]).includes(indicateur))).toEqual([]);
  });
});

describe("reconduire garde la part perso d'une équipe", () => {
  it("le mois suivant reprend la part perso du manager, et son total reste la somme", async () => {
    const { cosmic, bm } = await equipe();
    const ctx = contexteDUn(cosmic);
    attendreReussite(await perso(ctx, cosmic.id, "2026-12-01", "R_PLUS", "3"));
    attendreReussite(
      await objectifs.fixerObjectif(
        { utilisateurId: bm.id, periodicite: "MOIS", debutPeriode: "2026-12-01", indicateur: "R_PLUS", cible: "2", prospectsSeulement: false },
        ctx,
        MAINTENANT,
      ),
    );
    const bilan = attendreReussite(await objectifs.reconduireObjectifsMoisPrecedent({ debutPeriode: "2027-01-01" }, ctx, MAINTENANT));
    expect(bilan.reconduits).toBe(2);
    const janvier = await objectifs.lireObjectifsSurPeriode({ utilisateurIds: [cosmic.id], debut: "2027-01-01", fin: "2027-01-31", indicateurs: ["R_PLUS"] });
    expect([Number(janvier[0].cible.n), Number(janvier[0].partPerso!.n)]).toEqual([5, 3]);
  });
});
