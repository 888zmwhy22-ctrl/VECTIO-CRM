/**
 * Objectifs PERSONNELS saisissables à toutes les échelles (décision de Louis
 * du 18/12/2026). Un objectif tapé au trimestre ou à l'année s'écrit dans ses
 * mois — depuis le 23/12/2026, le RESTE, exactement (`repartirLeReste`,
 * `src/lib/periodes-objectifs.ts`), pour se relire tel quel — sans écraser un
 * mois TAPÉ ni un mois PASSÉ ; le trimestre et l'année se lisent comme la
 * somme de leurs mois.
 */
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { partsDesMois } from "@/lib/periodes-objectifs";
import { enNombre } from "@/lib/rythmes-objectifs";
import * as objectifs from "@/lib/services/objectifs";
import * as cascade from "@/lib/services/objectifs-cascade";
import { attendreEchec, attendreReussite, contexteDUn, creerUtilisateur, rattacherA } from "../outils";

/** Le 15 décembre 2025 : toute l'année 2026 est devant. */
const AVANT_2026 = new Date(2025, 11, 15, 10);
/** Le 10 mai 2026 : janvier à avril sont passés. */
const EN_MAI = new Date(2026, 4, 10, 10);

async function equipe() {
  const founder = await creerUtilisateur("FOUNDER");
  const chef = await creerUtilisateur("MANAGER", { responsableId: founder.id, prenom: "Chef" });
  const ines = await creerUtilisateur("MANAGER", { responsableId: chef.id, prenom: "Inès" });
  for (const personne of [chef, ines]) await rattacherA(personne.id, "mistral");
  return { founder, chef, ines };
}

const fixer = (
  ctx: ReturnType<typeof contexteDUn>,
  utilisateurId: string,
  periodicite: string,
  debutPeriode: string,
  cible: string,
  maintenant = AVANT_2026,
) =>
  objectifs.fixerObjectif(
    { utilisateurId, periodicite, debutPeriode, indicateur: "R_PLUS", cible, prospectsSeulement: false },
    ctx,
    maintenant,
  );

async function moisEnBase(utilisateurId: string) {
  const lignes = await db.objectifMensuel.findMany({
    where: { objectif: { utilisateurId, annee: 2026, indicateur: "R_PLUS" } },
    orderBy: { mois: "asc" },
    select: { mois: true, valeur: true, origine: true, partPerso: true },
  });
  return new Map(lignes.map((l) => [l.mois, l]));
}

const lireSur = async (utilisateurId: string, debut: string, fin: string) =>
  (await objectifs.lireObjectifsSurPeriode({ utilisateurIds: [utilisateurId], debut, fin, indicateurs: ["R_PLUS"] }))[0];

describe("la division, un seul calcul pour la société et la personne", () => {
  it("l'année se divise en douze mois, arrondis au-dessus (année → trimestres → mois)", () => {
    const parts = partsDesMois({ periodicite: "ANNEE", debut: "2026-01-01" }, BigInt(100));
    expect(parts).toHaveLength(12);
    // 100 ÷ 4 = 25 par trimestre, 25 ÷ 3 → 9 par mois : la somme, 108, est
    // la valeur tapée arrondie au-dessus — jamais en dessous.
    expect(parts.every((p) => p.valeur === BigInt(9))).toBe(true);
    const trimestre = partsDesMois({ periodicite: "TRIMESTRE", debut: "2026-04-01" }, BigInt(10));
    expect(trimestre.map((p) => p.mois.mois)).toEqual([4, 5, 6]);
    expect(trimestre.map((p) => Number(p.valeur))).toEqual([4, 4, 4]);
  });
});

describe("un objectif personnel se saisit au trimestre et à l'année", () => {
  it("tapé à l'année, il remplit ses douze mois ; l'année se lit comme leur somme", async () => {
    const { chef, ines } = await equipe();
    attendreReussite(await fixer(contexteDUn(chef), ines.id, "ANNEE", "2026-01-01", "120"));
    const mois = await moisEnBase(ines.id);
    expect(mois.size).toBe(12);
    expect([...mois.values()].every((m) => m.valeur === BigInt(10))).toBe(true);
    const annee = await lireSur(ines.id, "2026-01-01", "2026-12-31");
    expect(enNombre(annee.cible)).toBe(120);
    // Fixé par quelqu'un, à n'importe quelle échelle : en noir.
    expect(annee.proposee).toBe(false);
    const t2 = await lireSur(ines.id, "2026-04-01", "2026-06-30");
    expect(enNombre(t2.cible)).toBe(30);
  });

  it("un mois déjà TAPÉ n'est pas écrasé ; un mois divisé l'est par une nouvelle saisie", async () => {
    const { chef, ines } = await equipe();
    attendreReussite(await fixer(contexteDUn(chef), ines.id, "MOIS", "2026-03-01", "2"));
    attendreReussite(await fixer(contexteDUn(chef), ines.id, "ANNEE", "2026-01-01", "120"));
    let mois = await moisEnBase(ines.id);
    expect(mois.get(3)?.valeur).toBe(BigInt(2));
    // 23/12/2026 : mars compte déjà 2 ; les 118 qui restent vont aux onze
    // autres mois, exactement (10 × 4 + 11 × 7) — l'année se relit 120.
    expect(mois.get(1)?.valeur).toBe(BigInt(11));
    expect(mois.get(12)?.valeur).toBe(BigInt(10));
    expect(enNombre((await lireSur(ines.id, "2026-01-01", "2026-12-31")).cible)).toBe(120);
    // Retaper l'année remplace ce qu'elle avait divisé, jamais mars.
    attendreReussite(await fixer(contexteDUn(chef), ines.id, "ANNEE", "2026-01-01", "240"));
    mois = await moisEnBase(ines.id);
    expect(mois.get(3)?.valeur).toBe(BigInt(2));
    expect(enNombre((await lireSur(ines.id, "2026-01-01", "2026-12-31")).cible)).toBe(240);
    // 238 ÷ 11 = 21, reste 7 : les sept premiers mois libres ont 22.
    expect(mois.get(1)?.valeur).toBe(BigInt(22));
    expect(mois.get(4)?.valeur).toBe(BigInt(22));
    expect(mois.get(12)?.valeur).toBe(BigInt(21));
    // Le trimestre 1 = 22 + 22 + 2.
    expect(enNombre((await lireSur(ines.id, "2026-01-01", "2026-03-31")).cible)).toBe(46);
    // Vidée, l'année retire ce qu'elle avait mis ; mars reste.
    attendreReussite(await fixer(contexteDUn(chef), ines.id, "ANNEE", "2026-01-01", ""));
    mois = await moisEnBase(ines.id);
    expect(mois.get(3)?.valeur).toBe(BigInt(2));
    expect(mois.get(4)?.valeur).toBeNull();
  });

  it("un mois PASSÉ n'est pas touché : seuls les mois en cours et à venir reçoivent leur part", async () => {
    const { chef, ines } = await equipe();
    attendreReussite(await fixer(contexteDUn(chef), ines.id, "MOIS", "2026-01-01", "5"));
    attendreReussite(await fixer(contexteDUn(chef), ines.id, "ANNEE", "2026-01-01", "120", EN_MAI));
    const mois = await moisEnBase(ines.id);
    expect(mois.get(1)?.valeur).toBe(BigInt(5));
    for (const m of [2, 3, 4]) expect(mois.get(m)).toBeUndefined();
    // Janvier compte 5 : les 115 qui restent vont aux huit mois ouverts
    // (15 × 3 + 14 × 5), et l'année se relit 120 — pas 85.
    expect([5, 6, 7].map((m) => mois.get(m)?.valeur)).toEqual([BigInt(15), BigInt(15), BigInt(15)]);
    for (const m of [8, 9, 10, 11, 12]) expect(mois.get(m)?.valeur).toBe(BigInt(14));
    expect(enNombre((await lireSur(ines.id, "2026-01-01", "2026-12-31")).cible)).toBe(120);
  });

  it("un trimestre entièrement passé refuse ; un trimestre se divise en trois mois", async () => {
    const { chef, ines } = await equipe();
    attendreEchec(await fixer(contexteDUn(chef), ines.id, "TRIMESTRE", "2026-01-01", "9", EN_MAI));
    attendreReussite(await fixer(contexteDUn(chef), ines.id, "TRIMESTRE", "2026-07-01", "9", EN_MAI));
    const mois = await moisEnBase(ines.id);
    expect([7, 8, 9].map((m) => Number(mois.get(m)?.valeur))).toEqual([3, 3, 3]);
  });

  it("la semaine se propose depuis le mois divisé, et le mois ne bouge pas quand on tape une semaine", async () => {
    const { chef, ines } = await equipe();
    attendreReussite(await fixer(contexteDUn(chef), ines.id, "ANNEE", "2026-01-01", "120"));
    // Janvier 2026 a cinq semaines : 10 ÷ 5 = 2, proposé.
    const semaine = await lireSur(ines.id, "2026-01-12", "2026-01-18");
    expect(enNombre(semaine.cible)).toBe(2);
    expect(semaine.proposee).toBe(true);
    attendreReussite(await fixer(contexteDUn(chef), ines.id, "SEMAINE", "2026-01-12", "7"));
    expect((await moisEnBase(ines.id)).get(1)?.valeur).toBe(BigInt(10));
  });

  it("la part perso se choisit aussi à l'année, sans écraser un mois choisi", async () => {
    const { chef } = await equipe();
    const part = (periodicite: string, debutPeriode: string, cible: string) =>
      objectifs.fixerPartPerso({ periodicite, debutPeriode, indicateur: "R_PLUS", cible }, contexteDUn(chef), AVANT_2026);
    attendreReussite(await part("MOIS", "2026-02-01", "1"));
    attendreReussite(await part("ANNEE", "2026-01-01", "24"));
    const mois = await moisEnBase(chef.id);
    expect(mois.get(2)?.partPerso).toBe(BigInt(1));
    expect(mois.get(6)?.partPerso).toBe(BigInt(2));
  });
});

describe("l'écran Objectifs saisit le grand chiffre dans les quatre vues", () => {
  it("Semaine, Mois, Trimestre, Année : la part perso et les N-1 se saisissent, le total (une somme) non", async () => {
    const { founder, chef } = await equipe();
    for (const [periodicite, debutPeriode] of [
      ["SEMAINE", "2026-01-12"],
      ["MOIS", "2026-01-01"],
      ["TRIMESTRE", "2026-01-01"],
      ["ANNEE", "2026-01-01"],
    ] as const) {
      const lu = await cascade.lireCascade({ periodicite, debutPeriode, personne: chef.id }, contexteDUn(founder), AVANT_2026);
      if (!lu.succes) throw new Error(lu.message);
      expect(lu.donnees.saisissable, periodicite).toBe(true);
      expect(lu.donnees.tableau?.perimetre.R_PLUS.modifiable, periodicite).toBe(false);
      expect(lu.donnees.tableau?.perso?.R_PLUS.modifiable, periodicite).toBe(true);
      expect(lu.donnees.tableau?.n1.every((ligne) => ligne.cases.R_PLUS.modifiable), periodicite).toBe(true);
    }
  });
});
