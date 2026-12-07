/**
 * =============================================================================
 *  Lot 17 — l'espace Finance : saisir sans Qonto ni Payfit, lire prévu et réel
 * =============================================================================
 *  Décisions de Louis du 07/12/2026 :
 *    - CRA, factures et charges se saisissent par les Founders seuls
 *      (`SAISIR_FINANCE`), dans les MÊMES tables que les connexions ;
 *    - Qonto, allumé, ne fait que cocher « réglée » sur la facture de même
 *      numéro : aucune facture en double, un écart de montant nommé ;
 *    - le Groupe est la SOMME de ses sociétés ;
 *    - un coût inconnu n'est jamais compté zéro, et l'EBITDA qui en
 *      découlerait n'est pas calculé.
 * =============================================================================
 */

import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { HABILITATIONS_INITIALES } from "@/lib/habilitations-initiales";
import { resultatsExploitation, sommeConnue } from "@/lib/finance";
import {
  enregistrerCharges,
  enregistrerCra,
  enregistrerFacture,
  lireChargesDeLAnnee,
  numeroNormalise,
  tvaDe,
} from "@/lib/services/finance-saisie";
import { synchroniserFinance, type ExportFinancier } from "@/lib/services/finance-synchro";
import { lireEspaceFinance, SOCIETE_GROUPE } from "@/lib/services/pilotage";
import {
  attendreEchec,
  attendreReussite,
  avecFinance,
  contexteDe,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerMissionEnBase,
  creerUtilisateur,
  societesDe,
} from "../outils";

const fondateur = async () => {
  const moi = await creerUtilisateur("COSMIC_FOUNDER");
  return contexteDe(moi.id);
};

async function missionDeTest(options: { entite?: string; coutJournalier?: number | null; tjmVendu?: number } = {}) {
  const compte = await creerCompte(`Client ${Math.random().toString(36).slice(2, 7)}`);
  const candidat = await creerCandidatEnBase({});
  // Un consultant : c'est par ce statut que les chiffres le retiennent.
  await db.candidat.update({ where: { id: candidat.id }, data: { statut: "CONSULTANT" } });
  const besoin = await creerBesoinEnBase({ compteId: compte.id, entite: options.entite ?? "mistral" });
  const porteur = await creerUtilisateur("MANAGER");
  return creerMissionEnBase({
    candidatId: candidat.id,
    compteId: compte.id,
    besoinId: besoin.id,
    proprietaireId: porteur.id,
    entite: options.entite ?? "mistral",
    tjmVendu: options.tjmVendu ?? 600,
    coutJournalier: options.coutJournalier === undefined ? 400 : options.coutJournalier,
    demarragePrevuLe: new Date("2026-01-05T00:00:00"),
    finPrevueLe: new Date("2026-12-31T00:00:00"),
  });
}

describe("le calcul, sans base", () => {
  it("EBITDA = marge − charges ; EBIT = EBITDA − amortissements ; un inconnu reste inconnu", () => {
    const charges = { chargesExploitationCentimes: 300_000, amortissementsCentimes: 50_000 };
    expect(resultatsExploitation(1_000_000, charges)).toEqual({ ebitdaCentimes: 700_000, ebitCentimes: 650_000 });
    expect(resultatsExploitation(null, charges)).toEqual({ ebitdaCentimes: null, ebitCentimes: null });
    expect(resultatsExploitation(1_000_000, null)).toEqual({ ebitdaCentimes: null, ebitCentimes: null });
    expect(resultatsExploitation(1_000_000, { ...charges, amortissementsCentimes: null })).toEqual({
      ebitdaCentimes: 700_000,
      ebitCentimes: null,
    });
    expect(sommeConnue([1, 2, 3])).toBe(6);
    expect(sommeConnue([1, null, 3])).toBeNull();
  });

  it("la TVA d'une facture saisie, et un numéro comparé sans casse ni espaces", () => {
    expect(tvaDe(1_200_000, 2000)).toBe(240_000);
    expect(tvaDe(1_000, 550)).toBe(55);
    expect(numeroNormalise(" fa-2026 12 ")).toBe(numeroNormalise("FA-202612"));
  });
});

describe("qui saisit", () => {
  it("SAISIR_FINANCE n'est livrée qu'aux deux Founders, dans le code comme en base", async () => {
    for (const habilitation of HABILITATIONS_INITIALES) {
      const porte = habilitation.permissions.includes("SAISIR_FINANCE");
      expect(porte, habilitation.code).toBe(habilitation.code === "COSMIC_FOUNDER" || habilitation.code === "FOUNDER");
    }
    const lignes = await db.permissionHabilitation.findMany({
      where: { permission: "SAISIR_FINANCE", habilitation: { code: { not: null } } },
      select: { habilitation: { select: { code: true } } },
    });
    expect(new Set(lignes.map((ligne) => ligne.habilitation.code))).toEqual(new Set(["COSMIC_FOUNDER", "FOUNDER"]));
  });

  it("refuse un ingénieur d'affaires, même avec la finance en lecture", async () => {
    const mission = await missionDeTest();
    const manager = await creerUtilisateur("MANAGER");
    const refus = attendreEchec(
      await enregistrerCra({ missionId: mission.id, mois: "2026-03", jours: "20" }, contexteDe(manager.id, avecFinance("MANAGER"))),
    );
    expect(refus.code).toBe("DROIT");
    expect(await db.craMensuel.count()).toBe(0);
  });
});

describe("le CRA saisi", () => {
  it("va dans cra_mensuels, source SAISIE, porte sa mission, et se journalise", async () => {
    const contexte = await fondateur();
    const mission = await missionDeTest();
    const { id } = attendreReussite(
      await enregistrerCra({ missionId: mission.id, mois: "2026-03", jours: "18,5", recu: "on" }, contexte),
    );
    const cra = await db.craMensuel.findUniqueOrThrow({ where: { id } });
    expect(cra).toMatchObject({ sourceExterne: "SAISIE", missionId: mission.id, quantiteCentiemes: 1850, statut: "SAISI" });
    expect(cra.recuLe).not.toBeNull();

    // Une seconde saisie MET À JOUR la même ligne : validé.
    attendreReussite(await enregistrerCra({ missionId: mission.id, mois: "2026-03", jours: "18,5", valide: "on" }, contexte));
    expect(await db.craMensuel.count()).toBe(1);
    expect((await db.craMensuel.findUniqueOrThrow({ where: { id } })).statut).toBe("VALIDE");
    expect(await db.journalModification.count({ where: { objet: "CRA_SAISI", objetId: id } })).toBeGreaterThan(0);
  });

  it("refuse un second CRA à côté de celui de Payfit", async () => {
    const contexte = await fondateur();
    const mission = await missionDeTest();
    await db.craMensuel.create({
      data: {
        candidatId: mission.candidatId,
        salarieExterneId: "c-1",
        mois: "2026-03",
        quantiteCentiemes: 2000,
        statut: "VALIDE",
        sourceExterne: "PAYFIT",
        sourceExterneId: `payfit:c-1:2026-03:${mission.id}`,
        synchroniseLe: new Date(),
      },
    });
    const refus = attendreEchec(await enregistrerCra({ missionId: mission.id, mois: "2026-03", jours: "20" }, contexte));
    expect(refus.message).toContain("Payfit");
  });
});

describe("la facture saisie", () => {
  it("calcule la TVA et le TTC, passe « réglée » avec sa date, et refuse un numéro déjà pris", async () => {
    const contexte = await fondateur();
    const mission = await missionDeTest();
    const { id } = attendreReussite(
      await enregistrerFacture(
        { missionId: mission.id, mois: "2026-03", numero: "FA-2026-031", montantHt: "12 000", emiseLe: "2026-04-01" },
        contexte,
      ),
    );
    let facture = await db.factureClient.findUniqueOrThrow({ where: { id } });
    expect(facture).toMatchObject({
      sourceExterne: "SAISIE",
      missionId: mission.id,
      compteId: mission.compteId,
      montantHtCentimes: 1_200_000,
      montantTvaCentimes: 240_000,
      montantTtcCentimes: 1_440_000,
      statut: "A_PAYER",
    });

    attendreReussite(
      await enregistrerFacture(
        { id, missionId: mission.id, mois: "2026-03", numero: "FA-2026-031", montantHt: "12000", emiseLe: "2026-04-01", payeeLe: "2026-05-02" },
        contexte,
      ),
    );
    facture = await db.factureClient.findUniqueOrThrow({ where: { id } });
    expect(facture).toMatchObject({ statut: "PAYEE", montantPayeCentimes: 1_440_000, reglementSource: "SAISIE" });

    const doublon = attendreEchec(
      await enregistrerFacture(
        { missionId: mission.id, mois: "2026-04", numero: "fa-2026-031 ", montantHt: "100", emiseLe: "2026-05-01" },
        contexte,
      ),
    );
    expect(doublon.code).toBe("ETAT");
    expect(await db.factureClient.count()).toBe(1);
  });

  it("le numéro est obligatoire", async () => {
    const contexte = await fondateur();
    const mission = await missionDeTest();
    const refus = attendreEchec(
      await enregistrerFacture({ missionId: mission.id, mois: "2026-03", numero: "", montantHt: "100", emiseLe: "2026-04-01" }, contexte),
    );
    expect(refus.erreurs?.numero?.[0]).toContain("obligatoire");
  });
});

/** Un export Qonto déposé, comme l'écran de synchronisation le remet au service. */
async function exportQonto(lignes: (string | number)[][]): Promise<ExportFinancier> {
  const classeur = new ExcelJS.Workbook();
  const feuille = classeur.addWorksheet("Export");
  feuille.addRow(["Numéro de facture", "Client", "Date d'émission", "Échéance", "Statut", "Date de paiement", "Intitulé", "Quantité", "Prix unitaire"]);
  for (const ligne of lignes) feuille.addRow(ligne);
  const brut = (await classeur.xlsx.writeBuffer()) as unknown as Buffer;
  const contenu = brut.buffer.slice(brut.byteOffset, brut.byteOffset + brut.byteLength) as ArrayBuffer;
  return { outil: "QONTO", nom: "export.xlsx", tailleOctets: contenu.byteLength, contenu };
}

describe("Qonto allumé un jour", () => {
  it("coche « réglée » sur la facture saisie de même numéro, sans en créer une seconde, et nomme un écart de montant", async () => {
    const contexte = await fondateur();
    const mission = await missionDeTest();
    const { id } = attendreReussite(
      await enregistrerFacture(
        { missionId: mission.id, mois: "2026-10", numero: "F-777", montantHt: "12000", emiseLe: "2026-10-15", echeanceLe: "2026-11-30" },
        contexte,
      ),
    );

    const bilan = attendreReussite(
      await synchroniserFinance(
        { objet: "FACTURES", du: "2026-10-01", au: "2026-10-31" },
        contexte,
        // 20 jours × 610 € = 12 200 € HT : un écart de 200 € avec la saisie.
        await exportQonto([["f-777 ", "Client", "2026-10-15", "2026-11-30", "paid", "2026-11-20", "Prestation", "20", "610"]]),
      ),
    );

    expect(await db.factureClient.count()).toBe(1);
    const facture = await db.factureClient.findUniqueOrThrow({ where: { id } });
    expect(facture).toMatchObject({ statut: "PAYEE", reglementSource: "QONTO", sourceExterne: "SAISIE" });
    expect(facture.payeeLe).not.toBeNull();
    // La saisie n'est pas remplacée : l'écart est NOMMÉ.
    expect(facture.montantHtCentimes).toBe(1_200_000);
    expect(bilan.ecartees.some((ligne) => ligne.motif.includes("montant différent"))).toBe(true);

    // « Réglée » dit par Qonto ne se réécrit plus à la main.
    attendreReussite(
      await enregistrerFacture(
        { id, missionId: mission.id, mois: "2026-10", numero: "F-777", montantHt: "12000", emiseLe: "2026-10-15", payeeLe: "" },
        contexte,
      ),
    );
    expect((await db.factureClient.findUniqueOrThrow({ where: { id } })).statut).toBe("PAYEE");
  });
});

describe("les charges mensuelles", () => {
  it("se saisissent par société, jamais pour le Groupe, et un mois vide propose le précédent", async () => {
    const contexte = await fondateur();
    attendreReussite(
      await enregistrerCharges({ entite: "mistral", mois: "2026-02", chargesExploitation: "30 000", amortissements: "2 000" }, contexte),
    );
    const refus = attendreEchec(await enregistrerCharges({ entite: "groupe", mois: "2026-02", chargesExploitation: "1" }, contexte));
    expect(refus.code).toBe("ETAT");

    const lignes = attendreReussite(await lireChargesDeLAnnee({ entite: "mistral", annee: 2026 }, contexte));
    expect(lignes[0]).toMatchObject({ mois: "2026-01", chargesExploitationCentimes: null, reprise: true });
    expect(lignes[1]).toMatchObject({ mois: "2026-02", chargesExploitationCentimes: 3_000_000, reprise: false });
    expect(lignes[2]).toMatchObject({ mois: "2026-03", chargesExploitationCentimes: 3_000_000, reprise: true });
    // Proposé seulement : rien n'est écrit pour mars.
    expect(await db.chargesMensuelles.count()).toBe(1);
  });
});

describe("l'espace Finance", () => {
  const MARS_CLOS = new Date("2026-04-15T12:00:00");

  it("le Groupe est la somme de ses sociétés, mois par mois", async () => {
    // Deux sociétés seulement : une société sans charges saisies rendrait,
    // à juste titre, l'EBITDA du Groupe inconnu.
    const contexte = { ...(await fondateur()), societes: societesDe("mistral", "consulting") };
    await missionDeTest({ entite: "mistral", tjmVendu: 600 });
    await missionDeTest({ entite: "consulting", tjmVendu: 800 });
    attendreReussite(await enregistrerCharges({ entite: "mistral", mois: "2026-03", chargesExploitation: "1000", amortissements: "100" }, contexte));
    attendreReussite(await enregistrerCharges({ entite: "consulting", mois: "2026-03", chargesExploitation: "2000", amortissements: "200" }, contexte));

    const lire = async (societe: string) =>
      attendreReussite(await lireEspaceFinance({ societe, annee: 2026, mois: 3 }, contexte, MARS_CLOS));
    const [groupe, mistral, consulting] = await Promise.all([lire(SOCIETE_GROUPE), lire("mistral"), lire("consulting")]);

    for (let i = 0; i < 12; i += 1) {
      expect(groupe.lignes[i].caPrevuCentimes).toBe(mistral.lignes[i].caPrevuCentimes + consulting.lignes[i].caPrevuCentimes);
      expect(groupe.lignes[i].margePrevueCentimes).toBe(mistral.lignes[i].margePrevueCentimes + consulting.lignes[i].margePrevueCentimes);
    }
    expect(groupe.lignes[2].caPrevuCentimes).toBeGreaterThan(0);
    // EBITDA prévu de mars = marge prévue − charges, et le Groupe en est la somme.
    expect(mistral.lignes[2].ebitdaPrevuCentimes).toBe(mistral.lignes[2].margePrevueCentimes - 100_000);
    expect(groupe.lignes[2].ebitdaPrevuCentimes).toBe(
      (mistral.lignes[2].ebitdaPrevuCentimes ?? 0) + (consulting.lignes[2].ebitdaPrevuCentimes ?? 0),
    );
    expect(groupe.lignes[2].ebitPrevuCentimes).toBe((groupe.lignes[2].ebitdaPrevuCentimes ?? 0) - 30_000);
    // Avril n'a pas de charges : pas d'EBITDA, jamais un zéro.
    expect(groupe.lignes[3].ebitdaPrevuCentimes).toBeNull();
  });

  it("un coût inconnu n'est jamais compté zéro : marge prévue incomplète, pas d'EBITDA prévu", async () => {
    const contexte = await fondateur();
    await missionDeTest({ entite: "mistral", coutJournalier: null });
    attendreReussite(await enregistrerCharges({ entite: "mistral", mois: "2026-03", chargesExploitation: "1000" }, contexte));
    const espace = attendreReussite(await lireEspaceFinance({ societe: "mistral", annee: 2026, mois: 3 }, contexte, MARS_CLOS));
    expect(espace.lignes[2].margePrevueComplete).toBe(false);
    expect(espace.lignes[2].ebitdaPrevuCentimes).toBeNull();
  });

  it("montre les missions du mois avec leurs saisies, et les créances échues", async () => {
    const contexte = await fondateur();
    const mission = await missionDeTest({ entite: "mistral" });
    attendreReussite(await enregistrerCra({ missionId: mission.id, mois: "2026-03", jours: "20", valide: "on" }, contexte));
    attendreReussite(
      await enregistrerFacture(
        { missionId: mission.id, mois: "2026-03", numero: "F-1", montantHt: "12000", emiseLe: "2026-03-31", echeanceLe: "2026-04-10" },
        contexte,
      ),
    );
    const espace = attendreReussite(await lireEspaceFinance({ societe: "mistral", annee: 2026, mois: 3 }, contexte, MARS_CLOS));
    const ligne = espace.missions.find((m) => m.id === mission.id);
    expect(ligne?.cra).toMatchObject({ joursCentiemes: 2000, valide: true, recu: true });
    expect(ligne?.factures.map((f) => f.numero)).toEqual(["F-1"]);
    expect(espace.lignes[2].caRealiseCentimes).toBe(1_200_000);
    expect(espace.lignes[2].caFactureCentimes).toBe(1_200_000);
    expect(espace.creancesTotal.echuCentimes).toBe(1_440_000);
  });

  it("est fermé à qui ne voit pas la finance", async () => {
    const manager = await creerUtilisateur("MANAGER");
    const refus = attendreEchec(await lireEspaceFinance({ annee: 2026, mois: 3 }, contexteDe(manager.id, { habilitation: { id: "x", nom: "x", permissions: new Set(), portee: "SOI" } })));
    expect(refus.code).toBe("INTROUVABLE");
  });
});
