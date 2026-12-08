/**
 * Point 7 de la nuit du 08/12/2026 : la table unique des coûts d'un
 * consultant. Les quatre lecteurs (fiche mission, fiche consultant, coûts
 * visibles des tableaux de bord et de l'espace Finance, marge réelle des
 * objectifs et du variable) la lisent ; ce test vérifie qu'elle rend
 * EXACTEMENT ce que chacun calculait avant elle, aux deux moments.
 * `scripts/non-regression-couts.ts` fait la même preuve à l'écran, sur la
 * base de démonstration.
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { coutJournalierDe } from "@/lib/cout-employeur";
import { lireTableDesCouts } from "@/lib/services/couts-consultants";
import { creerCandidatEnBase } from "../outils";

const JANVIER = {
  dateEffet: "2026-01-01",
  tauxChargesCentiemes: 4500,
  tauxStructureCentiemes: 1000,
  joursFacturablesParAn: 226,
  ticketsRestaurantCentimesParJour: 600,
  transportCentimesParJour: 400,
  mutuelleCentimesParJour: 0,
  transportCentimesParMois: 0,
};
/** Une seconde version, au 1er juillet : les charges montent. */
const JUILLET = { ...JANVIER, dateEffet: "2026-07-01", tauxChargesCentiemes: 5000 };

async function consultant(contrat = "SALARIE", salaire = 4_800_000) {
  const candidat = await creerCandidatEnBase({ statut: "CONSULTANT" });
  return db.candidat.update({
    where: { id: candidat.id },
    data: { propositionContrat: contrat, salaireAnnuelCentimes: salaire, propositionTjm: 450 },
  });
}

/** Une augmentation, telle que le journal l'écrit. */
async function augmentation(candidatId: string, de: number, a: number, le: string) {
  await db.journalModification.create({
    data: {
      evenementId: `aug-${candidatId}-${le}`,
      objet: "CANDIDAT",
      objetId: candidatId,
      action: "MODIFICATION",
      champ: "salaireAnnuelCentimes",
      ancienneValeur: String(de),
      nouvelleValeur: String(a),
      creeLe: new Date(`${le}T12:00:00`),
    },
  });
}

describe("la table unique des coûts", () => {
  it("aujourd'hui : le salaire actuel et les paramètres en vigueur ce jour", async () => {
    await db.parametresFinanciers.createMany({ data: [JANVIER, JUILLET] });
    const c = await consultant();
    const table = await lireTableDesCouts([c.id]);
    expect(table.coutJournalier(c.id, { aujourdhui: new Date("2026-03-10T10:00:00") })).toEqual(coutJournalierDe(c, JANVIER));
    expect(table.coutJournalier(c.id, { aujourdhui: new Date("2026-11-26T10:00:00") })).toEqual(coutJournalierDe(c, JUILLET));
    // Le chiffre que la fiche mission affichait déjà (cout-marge-mission.test.ts).
    expect(table.coutJournalier(c.id, { aujourdhui: new Date("2026-03-10T10:00:00") })).toMatchObject({ centimes: 34_876 });
  });

  it("un mois : le salaire relu au journal et les paramètres de son premier jour", async () => {
    await db.parametresFinanciers.createMany({ data: [JANVIER, JUILLET] });
    const c = await consultant("SALARIE", 6_000_000);
    await augmentation(c.id, 4_800_000, 5_400_000, "2026-09-15");
    await augmentation(c.id, 5_400_000, 6_000_000, "2026-11-10");
    const table = await lireTableDesCouts([c.id], { avecHistorique: true });
    const enSeptembre = { ...c, salaireAnnuelCentimes: 5_400_000 };
    const avantAugmentation = { ...c, salaireAnnuelCentimes: 4_800_000 };

    // Septembre : l'augmentation du 15 compte (salaire à la FIN du mois), paramètres de juillet.
    expect(table.coutJournalier(c.id, { mois: "2026-09" })).toEqual(coutJournalierDe(enSeptembre, JUILLET));
    // Novembre : la seconde augmentation, le salaire actuel.
    expect(table.coutJournalier(c.id, { mois: "2026-11" })).toEqual(coutJournalierDe(c, JUILLET));
    // Mars : paramètres de janvier, et le salaire EN VIGUEUR alors — celui que
    // la première augmentation a remplacé (correction de Louis du 08/12/2026).
    expect(table.coutJournalier(c.id, { mois: "2026-03" })).toEqual(coutJournalierDe(avantAugmentation, JANVIER));
    // Avant la toute première version des paramètres, c'est elle qui vaut (décision du 02/12/2026).
    expect(table.coutJournalier(c.id, { mois: "2025-11" })).toEqual(coutJournalierDe(avantAugmentation, JANVIER));
  });

  it("un salaire saisi tard (il était vide) vaut aussi pour les mois d'avant", async () => {
    await db.parametresFinanciers.create({ data: JANVIER });
    const c = await consultant("SALARIE", 4_800_000);
    await db.journalModification.create({
      data: {
        evenementId: `saisie-${c.id}`,
        objet: "CANDIDAT",
        objetId: c.id,
        action: "MODIFICATION",
        champ: "salaireAnnuelCentimes",
        ancienneValeur: null,
        nouvelleValeur: "4800000",
        creeLe: new Date("2026-09-15T12:00:00"),
      },
    });
    const table = await lireTableDesCouts([c.id], { avecHistorique: true });
    expect(table.coutJournalier(c.id, { mois: "2026-03" })).toEqual(coutJournalierDe(c, JANVIER));
  });

  it("sans l'historique demandé, un mois garde le salaire actuel", async () => {
    await db.parametresFinanciers.create({ data: JANVIER });
    const c = await consultant("SALARIE", 5_400_000);
    await augmentation(c.id, 4_800_000, 5_400_000, "2026-09-15");
    const table = await lireTableDesCouts([c.id]);
    expect(table.coutJournalier(c.id, { mois: "2026-03" })).toEqual(coutJournalierDe(c, JANVIER));
  });

  it("un freelance coûte son TJM d'achat, à tout moment", async () => {
    await db.parametresFinanciers.create({ data: JANVIER });
    const c = await consultant("FREELANCE");
    const table = await lireTableDesCouts([c.id], { avecHistorique: true });
    expect(table.coutJournalier(c.id, { mois: "2026-03" })).toMatchObject({ connu: true, origine: "TJM_ACHAT", centimes: 45_000 });
    expect(table.coutJournalier(c.id, { aujourdhui: new Date("2026-03-10T10:00:00") })).toMatchObject({ centimes: 45_000 });
  });

  it("sans paramètres, un salarié n'a pas de coût — jamais zéro", async () => {
    const c = await consultant();
    const table = await lireTableDesCouts([c.id], { avecHistorique: true });
    expect(table.coutJournalier(c.id, { mois: "2026-03" })).toEqual(coutJournalierDe(c, null));
    expect(table.coutJournalier(c.id, { mois: "2026-03" }).connu).toBe(false);
  });

  it("une personne hors de la table n'a pas de coût", async () => {
    const table = await lireTableDesCouts([]);
    expect(table.coutJournalier("inconnu", { aujourdhui: new Date() }).connu).toBe(false);
  });
});
