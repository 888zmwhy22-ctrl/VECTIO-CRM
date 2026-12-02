/**
 * Payfit — le coût employeur par le journal comptable (`accounting-v2`), sur
 * réponses enregistrées (aucun appel réseau). Forme relue le 02/12/2026 sur
 * developers.payfit.io : tableau d'écritures, montants décimaux, `contractId`
 * et `employeeFullName` par écriture quand l'export est réglé par salarié.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { coutsDuJournal, sourcePaiePayfit, type LecteurPayfit } from "@/lib/finance/payfit";
import { identifiantsPayfit, typeConnecteurPaie } from "@/lib/finance/source";
import { synchroniserFinance } from "@/lib/services/finance-synchro";
import { attendreEchec, attendreReussite, contexteDe, contexteDuCode, creerUtilisateur } from "../outils";

const IDENTIFIANTS = { entreprise: "ent-42", cle: "cle-de-test" };

function ecriture(compte: string, debit: number | null, credit: number | null, contrat: string | null = "ctr-alice", nom: string | null = "Alice Adam") {
  return { operationDate: "2026-10-31", analyticCodes: [], employeeFullName: nom, contractId: contrat, accountId: compte, accountName: "x", debit, credit };
}

const JOURNAL = [
  ecriture("6411000", 4500, null),
  ecriture("6451000", 1890.25, null),
  // Une réduction de cotisations, passée au CRÉDIT d'un compte de charges.
  ecriture("6459000", null, 300.1),
  // Une dette, pas une charge : jamais comptée.
  ecriture("4210000", null, 3753.78),
  ecriture("6411000", 3000, null, "ctr-bob", "Bob Brun"),
];

function fauxPayfit(corps: unknown, statut = 200) {
  const appels: { adresse: string; entetes: Record<string, string> }[] = [];
  const lire: LecteurPayfit = async (adresse, init) => {
    appels.push({ adresse, entetes: init.headers });
    return { ok: statut === 200, status: statut, json: async () => corps };
  };
  return { lire, appels };
}

describe("le journal comptable de Payfit", () => {
  it("coût = débits − crédits des comptes 64, par contrat, en centimes exacts", () => {
    const { lignes, ecartees } = coutsDuJournal(JOURNAL, "2026-10");
    expect(ecartees).toEqual([]);
    expect(lignes).toEqual([
      expect.objectContaining({ salarieExterneId: "ctr-alice", salarieExterneNom: "Alice Adam", coutCentimes: 450_000 + 189_025 - 30_010, sourceExterneId: "PAYFIT:cout:ctr-alice:2026-10" }),
      expect.objectContaining({ salarieExterneId: "ctr-bob", coutCentimes: 300_000 }),
    ]);
  });

  it("appelle accounting-v2 du mois, en Bearer, une seule fois", async () => {
    const { lire, appels } = fauxPayfit(JOURNAL);
    const lu = await sourcePaiePayfit(IDENTIFIANTS, lire).lireCouts("2026-10");
    expect(lu.succes).toBe(true);
    expect(appels).toEqual([
      { adresse: "https://partner-api.payfit.com/companies/ent-42/accounting-v2?date=202610", entetes: expect.objectContaining({ Authorization: "Bearer cle-de-test" }) },
    ]);
  });

  it("un journal qui n'est pas détaillé par salarié est REFUSÉ, avec ce qu'il faut régler", async () => {
    const { lire } = fauxPayfit([ecriture("6411000", 9000, null, null, null)]);
    const lu = await sourcePaiePayfit(IDENTIFIANTS, lire).lireCouts("2026-10");
    expect(lu).toEqual({ succes: false, message: expect.stringContaining("n'est pas détaillé par salarié") });
  });

  it("une écriture sans contrat parmi d'autres est écartée et nommée", () => {
    const { lignes, ecartees } = coutsDuJournal([...JOURNAL, ecriture("6411000", 100, null, null, null)], "2026-10");
    expect(lignes).toHaveLength(2);
    expect(ecartees[0].motif).toContain("sans contrat");
  });

  it("les CRA ne se lisent pas par l'API : le dire, pas zéro jour", async () => {
    const lu = await sourcePaiePayfit(IDENTIFIANTS, fauxPayfit([]).lire).lireCra("2026-10");
    expect(lu).toEqual({ succes: false, message: expect.stringContaining("déposez l'export des temps") });
  });

  it("clé refusée, droit manquant, panne : un message, jamais un zéro", async () => {
    expect(await sourcePaiePayfit(IDENTIFIANTS, fauxPayfit([], 401).lire).lireCouts("2026-10")).toMatchObject({ message: expect.stringContaining("refuse la clé") });
    expect(await sourcePaiePayfit(IDENTIFIANTS, fauxPayfit([], 403).lire).lireCouts("2026-10")).toMatchObject({ message: expect.stringContaining("accounting:read") });
    const panne = await sourcePaiePayfit(IDENTIFIANTS, async () => {
      throw new Error("ECONNRESET");
    }).lireCouts("2026-10");
    expect(panne).toMatchObject({ message: expect.stringContaining("restent affichés") });
  });
});

describe("la configuration de Payfit", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("une référence de coffre non résolue vaut absence", () => {
    vi.stubEnv("FINANCE_PAIE", "");
    vi.stubEnv("PAYFIT_CLE_API", "@Microsoft.KeyVault(VaultName=kv;SecretName=payfit-cle-api)");
    vi.stubEnv("PAYFIT_ID_ENTREPRISE", "ent-42");
    expect(identifiantsPayfit()).toBeNull();
    expect(typeConnecteurPaie()).toBe("aucun");
  });

  it("avec la clé, les coûts entrent une fois dans le miroir ; sans, refus sans trace", async () => {
    const moi = await creerUtilisateur("COSMIC_FOUNDER");
    const contexte = contexteDe(moi.id, { ...contexteDuCode("COSMIC_FOUNDER") });
    const demande = { objet: "COUTS", mois: "2026-10" };

    vi.stubEnv("FINANCE_PAIE", "payfit");
    vi.stubEnv("PAYFIT_CLE_API", "");
    vi.stubEnv("PAYFIT_ID_ENTREPRISE", "");
    const avant = await db.synchroFinanciere.count();
    expect(attendreEchec(await synchroniserFinance(demande, contexte)).message).toContain("Payfit n'est pas configuré");
    expect(await db.synchroFinanciere.count()).toBe(avant);

    vi.stubEnv("FINANCE_PAIE", "");
    vi.stubEnv("PAYFIT_CLE_API", IDENTIFIANTS.cle);
    vi.stubEnv("PAYFIT_ID_ENTREPRISE", IDENTIFIANTS.entreprise);
    const contrat = `ctr-${Date.now()}`;
    vi.stubGlobal("fetch", fauxPayfit([ecriture("6411000", 4000, null, contrat, "Carla Cruz")]).lire);
    attendreReussite(await synchroniserFinance(demande, contexte));
    attendreReussite(await synchroniserFinance(demande, contexte));
    const couts = await db.coutConsultant.findMany({ where: { sourceExterneId: `PAYFIT:cout:${contrat}:2026-10` } });
    expect(couts).toHaveLength(1);
    expect(couts[0].coutCentimes).toBe(400_000);
  });
});
