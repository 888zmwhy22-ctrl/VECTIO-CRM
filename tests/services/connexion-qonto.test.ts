/**
 * Lot « Connexions API » — l'API Qonto, sur réponses enregistrées (aucun
 * appel réseau). Les formes viennent de la documentation de Qonto relue le
 * 03/12/2026 : `client_invoices`, `meta.next_page`, montants en centimes.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { lireFactureQonto, sourceFacturationQonto, type Lecteur } from "@/lib/finance/qonto";
import { identifiantsQonto, typeConnecteurFacturation } from "@/lib/finance/source";
import { synchroniserFinance } from "@/lib/services/finance-synchro";
import { attendreEchec, attendreReussite, contexteDe, contexteDuCode, creerUtilisateur } from "../outils";

const IDENTIFIANTS = { identifiant: "vectio-1234", cleSecrete: "secret-de-test" };

function facture(numero: string, extra: Record<string, unknown> = {}) {
  return {
    id: `id-${numero}`,
    number: numero,
    status: "unpaid",
    issue_date: "2026-10-31",
    due_date: "2026-11-30",
    paid_at: null,
    currency: "EUR",
    total_amount: { value: "13200.00", currency: "EUR" },
    total_amount_cents: 1_320_000,
    vat_amount: { value: "2200.00", currency: "EUR" },
    vat_amount_cents: 220_000,
    amount_paid: { value: "0.00", currency: "EUR" },
    purchase_order: "BC-2026-17",
    items: [{ title: "Prestation octobre", quantity: "20", unit: "jour", unit_price: { value: "550.00" }, vat_rate: "0.2", subtotal: { value: "11000.00" } }],
    client: { id: "cli-1", name: "Méridien Tech", type: "company", email: "compta@meridien.fr", vat_number: "FR12345678901", tax_identification_number: null },
    ...extra,
  };
}

/** Un faux Qonto : des pages rejouées, et la liste des appels reçus. */
function fauxQonto(pages: unknown[][], statut = 200) {
  const appels: { adresse: string; entetes: Record<string, string> }[] = [];
  const lire: Lecteur = async (adresse, init) => {
    appels.push({ adresse, entetes: init.headers });
    const page = Number(new URL(adresse).searchParams.get("page"));
    return {
      ok: statut === 200,
      status: statut,
      json: async () => ({
        client_invoices: pages[page - 1] ?? [],
        meta: { current_page: page, next_page: page < pages.length ? page + 1 : null, total_pages: pages.length },
      }),
    };
  };
  return { lire, appels };
}

const OCTOBRE = { du: new Date(2026, 9, 1), au: new Date(2026, 9, 31, 23, 59, 59) };

describe("le connecteur Qonto", () => {
  it("lit toutes les pages, en lecture seule, avec la clé « identifiant:clé »", async () => {
    const { lire, appels } = fauxQonto([[facture("F-1")], [facture("F-2")]]);
    const lu = await sourceFacturationQonto(IDENTIFIANTS, lire).lireFactures(OCTOBRE);
    expect(lu.succes && lu.lignes.map((f) => f.numero)).toEqual(["F-1", "F-2"]);
    expect(appels).toHaveLength(2);
    expect(appels[0].entetes.Authorization).toBe("vectio-1234:secret-de-test");
    expect(appels[0].adresse).toContain("https://thirdparty.qonto.com/v2/client_invoices?");
  });

  it("le hors taxes est le total moins la TVA, en centimes ; la référence est le bon de commande", () => {
    const ligne = lireFactureQonto(facture("F-1"));
    expect(ligne).toMatchObject({
      sourceExterneId: "QONTO:facture:id-F-1",
      montantHtCentimes: 1_100_000,
      montantTvaCentimes: 220_000,
      montantTtcCentimes: 1_320_000,
      statut: "A_PAYER",
      reference: "BC-2026-17",
      tiersNumeroTva: "FR12345678901",
      postes: [{ quantiteCentiemes: 2_000, prixUnitaireCentimes: 55_000, montantHtCentimes: 1_100_000, tauxTvaCentiemes: 2_000 }],
    });
  });

  it("un statut inconnu est écarté et nommé, jamais deviné", () => {
    expect(lireFactureQonto(facture("F-3", { status: "pending" }))).toEqual({ repere: "F-3", motif: "Statut inconnu : « pending »." });
  });

  it("une facture marquée payée à la main (amount_paid à 0) est payée de son total, et donne un encaissement", async () => {
    const payee = facture("F-4", { status: "paid", paid_at: "2026-10-20T09:00:00Z" });
    const { lire } = fauxQonto([[payee]]);
    const lu = await sourceFacturationQonto(IDENTIFIANTS, lire).lirePaiements(OCTOBRE);
    expect(lu.succes && lu.lignes).toEqual([
      expect.objectContaining({ factureExterneId: "id-F-4", montantCentimes: 1_320_000, libelle: "Règlement de F-4" }),
    ]);
  });

  it("une clé refusée ou un Qonto qui ne répond pas donnent un message, pas un zéro", async () => {
    const refusee = await sourceFacturationQonto(IDENTIFIANTS, fauxQonto([[]], 401).lire).lireFactures(OCTOBRE);
    expect(refusee).toEqual({ succes: false, message: expect.stringContaining("refuse la clé") });
    const panne = await sourceFacturationQonto(IDENTIFIANTS, async () => {
      throw new Error("ECONNRESET");
    }).lireFactures(OCTOBRE);
    expect(panne).toEqual({ succes: false, message: expect.stringContaining("dernières données reçues restent affichées") });
  });
});

describe("la configuration", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("une référence de coffre non résolue vaut absence : « non configuré »", () => {
    vi.stubEnv("FINANCE_FACTURATION", "");
    vi.stubEnv("QONTO_IDENTIFIANT", "@Microsoft.KeyVault(VaultName=kv;SecretName=qonto-identifiant)");
    vi.stubEnv("QONTO_CLE_SECRETE", "@Microsoft.KeyVault(VaultName=kv;SecretName=qonto-cle-secrete)");
    expect(identifiantsQonto()).toBeNull();
    expect(typeConnecteurFacturation()).toBe("aucun");
  });

  it("sans clés, la synchronisation refuse sans laisser de trace", async () => {
    vi.stubEnv("FINANCE_FACTURATION", "qonto");
    vi.stubEnv("QONTO_IDENTIFIANT", "");
    vi.stubEnv("QONTO_CLE_SECRETE", "");
    const moi = await creerUtilisateur("COSMIC_FOUNDER");
    const avant = await db.synchroFinanciere.count();
    const refus = attendreEchec(
      await synchroniserFinance({ objet: "FACTURES", du: "2026-10-01", au: "2026-10-31" }, contexteDe(moi.id, { ...contexteDuCode("COSMIC_FOUNDER") })),
    );
    expect(refus.message).toContain("Qonto n'est pas configuré");
    expect(await db.synchroFinanciere.count()).toBe(avant);
  });

  it("avec les clés, les factures entrent une fois ; une panne ensuite laisse les données et une trace d'échec", async () => {
    vi.stubEnv("FINANCE_FACTURATION", "");
    vi.stubEnv("QONTO_IDENTIFIANT", IDENTIFIANTS.identifiant);
    vi.stubEnv("QONTO_CLE_SECRETE", IDENTIFIANTS.cleSecrete);
    const numero = `F-SYNC-${Date.now()}`;
    vi.stubGlobal("fetch", fauxQonto([[facture(numero)]]).lire);
    const moi = await creerUtilisateur("COSMIC_FOUNDER");
    const contexte = contexteDe(moi.id, { ...contexteDuCode("COSMIC_FOUNDER") });
    const demande = { objet: "FACTURES", du: "2026-10-01", au: "2026-10-31" };

    attendreReussite(await synchroniserFinance(demande, contexte));
    attendreReussite(await synchroniserFinance(demande, contexte));
    expect(await db.factureClient.count({ where: { numero } })).toBe(1);

    vi.stubGlobal("fetch", fauxQonto([[]], 503).lire);
    attendreEchec(await synchroniserFinance(demande, contexte));
    expect(await db.factureClient.count({ where: { numero, absenteDepuisLe: null } })).toBe(1);
    const derniere = await db.synchroFinanciere.findFirstOrThrow({ orderBy: { debutLe: "desc" } });
    expect(derniere).toMatchObject({ sourceExterne: "QONTO", succes: false });
  });
});
