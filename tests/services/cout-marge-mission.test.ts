/**
 * Corrections terrain V1, point 8 : le coût journalier et la marge d'une
 * mission, calculés quand le coût n'est pas saisi, montrés seulement à qui
 * voit le salaire (règle 19).
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { lireChiffres, lireCoutEtMargeMission } from "@/lib/services/pilotage";
import { contexteDUn, creerBesoinEnBase, creerCandidatEnBase, creerCompte, creerUtilisateur } from "../outils";

const PARAMETRES = {
  dateEffet: "2026-01-01",
  tauxChargesCentiemes: 4500,
  tauxStructureCentiemes: 1000,
  joursFacturablesParAn: 226,
  ticketsRestaurantCentimesParJour: 600,
  transportCentimesParJour: 400,
  mutuelleCentimesParJour: 0,
  transportCentimesParMois: 0,
};

async function mission(
  options: { coutJournalier?: number | null; contrat?: string; parametres?: boolean; porteur?: string } = {},
) {
  if (options.parametres !== false) await db.parametresFinanciers.create({ data: PARAMETRES });
  // Un Founder : coût et marge d'une mission sont aux Founders (08/12/2026).
  const porteur = await creerUtilisateur(options.porteur ?? "FOUNDER");
  const compte = await creerCompte();
  const candidat = await creerCandidatEnBase({ statut: "CONSULTANT" });
  await db.candidat.update({
    where: { id: candidat.id },
    data: { propositionContrat: options.contrat ?? "SALARIE", salaireAnnuelCentimes: 4_800_000, propositionTjm: 450 },
  });
  const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: porteur.id });
  const creee = await db.mission.create({
    data: {
      candidatId: candidat.id,
      compteId: compte.id,
      besoinId: besoin.id,
      proprietaireId: porteur.id,
      tjmVendu: 600,
      coutJournalier: options.coutJournalier ?? null,
      demarragePrevuLe: new Date("2026-01-05T00:00:00"),
      demarrageReelLe: new Date("2026-01-05T00:00:00"),
      statut: "EN_COURS",
    },
  });
  return { porteur, mission: creee };
}

/** Le porteur, mais SANS la permission de voir les salaires. */
function sansLesSalaires(porteur: { id: string; code: string }) {
  const contexte = contexteDUn(porteur);
  // Business Manager voit les rémunérations de SES missions (07/12/2026) :
  // les deux cases s'enlèvent pour éprouver le masque.
  const permissions = new Set(
    [...contexte.habilitation.permissions].filter((p) => p !== "FINANCE_VOIR_COUTS" && p !== "VOIR_REMUNERATIONS_MISSIONS"),
  );
  return { ...contexte, habilitation: { ...contexte.habilitation, permissions } };
}

const maintenant = new Date("2026-11-26T10:00:00");

describe("le coût et la marge d'une mission", () => {
  it("se calculent du salaire et des paramètres pour qui voit le salaire", async () => {
    const { porteur, mission: m } = await mission();
    const vue = await lireCoutEtMargeMission(m.id, contexteDUn(porteur), maintenant);
    expect(vue).toMatchObject({
      saisi: false,
      cout: { connu: true, origine: "SALAIRE", centimes: 34_876 },
      marge: { parJourCentimes: 25_124, pourcent: 42 },
    });
  });

  it("un freelance coûte son TJM d'achat", async () => {
    const { porteur, mission: m } = await mission({ contrat: "FREELANCE" });
    const vue = await lireCoutEtMargeMission(m.id, contexteDUn(porteur), maintenant);
    expect(vue).toMatchObject({ cout: { origine: "TJM_ACHAT", centimes: 45_000 }, marge: { parJourCentimes: 15_000, pourcent: 25 } });
  });

  it("un coût calculé reste réservé à qui ne voit pas les salaires — il dirait le salaire", async () => {
    const { porteur, mission: m } = await mission();
    expect(await lireCoutEtMargeMission(m.id, sansLesSalaires(porteur), maintenant)).toEqual({ cout: null, reserve: true });
  });

  it("dans l'autre sens : un Business Manager porteur ne voit ni le coût ni la marge, même saisis (08/12/2026)", async () => {
    const calcule = await mission({ porteur: "MANAGER" });
    expect(await lireCoutEtMargeMission(calcule.mission.id, contexteDUn(calcule.porteur), maintenant)).toEqual({ cout: null, reserve: true });
    const saisi = await mission({ porteur: "MANAGER", coutJournalier: 400, parametres: false });
    expect(await lireCoutEtMargeMission(saisi.mission.id, contexteDUn(saisi.porteur), maintenant)).toEqual({ cout: null, reserve: true });
  });

  it("un coût saisi sur la mission prime (règle 18)", async () => {
    const { porteur, mission: m } = await mission({ coutJournalier: 400 });
    expect(await lireCoutEtMargeMission(m.id, contexteDUn(porteur), maintenant)).toMatchObject({
      saisi: true,
      cout: { centimes: 40_000 },
      marge: { parJourCentimes: 20_000, pourcent: 33 },
    });
  });

  it("sans paramètres saisis, il le dit au lieu de compter zéro", async () => {
    const { porteur, mission: m } = await mission({ parametres: false });
    expect(await lireCoutEtMargeMission(m.id, contexteDUn(porteur), maintenant)).toEqual({
      cout: null,
      reserve: false,
      raison: "paramètres financiers non saisis",
    });
  });

  it("hors du périmètre, aucun chiffre", async () => {
    const { mission: m } = await mission();
    const voisin = await creerUtilisateur("MANAGER");
    expect(await lireCoutEtMargeMission(m.id, contexteDUn(voisin), maintenant)).toBeNull();
  });
});

describe("le coût calculé dans les tableaux de bord (décision du 02/12/2026)", () => {
  it("compte dans la marge du portefeuille pour qui voit le salaire, et pour lui seul", async () => {
    const { porteur, mission: m } = await mission();
    await db.mission.update({ where: { id: m.id }, data: { entite: "mistral" } });

    const vu = await lireChiffres({ portee: "mistral" }, contexteDUn(porteur), maintenant);
    expect(vu.missionsSansCout).toBe(0);
    expect(vu.margeParJour).toBe(600 - 349);

    const masque = await lireChiffres({ portee: "mistral" }, sansLesSalaires(porteur), maintenant);
    expect(masque.missionsSansCout).toBe(1);
  });
});
