/**
 * =============================================================================
 *  Audit « Business first » — la fin de mois en cinq minutes
 * =============================================================================
 *  Valider les CRA prévus, facturer les CRA validés, cocher des règlements,
 *  reprendre les charges : chaque geste passe par la saisie ordinaire, nomme
 *  ce qu'il écarte, et ne refait rien quand on le rejoue. Et aucune saisie
 *  avant le D+.
 * =============================================================================
 */

import { format } from "date-fns";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { enregistrerCra, enregistrerFacture } from "@/lib/services/finance-saisie";
import { saisirCharges } from "../charges-de-test";
import {
  facturerLesCraValides,
  listerFacturesARegler,
  marquerFacturesReglees,
  reprendreChargesDuMoisPrecedent,
  validerLesCraPrevus,
} from "@/lib/services/fin-de-mois";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  contexteDUn,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerMissionEnBase,
  creerUtilisateur,
  rallumerPendantCeFichier,
} from "../outils";

// La saisie financière est MISE DE CÔTÉ le 08/12/2026 (Finance indicative) :
// son code reste, ses tests aussi, pour le jour où Payfit et Qonto reviennent.
rallumerPendantCeFichier("FINANCE_SAISIE", "FIN_DE_MOIS_RAPIDE");

let numero = 0;
const unique = () => `${Date.now()}-${++numero}`;
const MAINTENANT = new Date("2026-04-02T10:00:00");
const MARS = { annee: 2026, mois: 3 };

/** Une société jetable : ses missions et ses numéros ne croisent aucun autre test. */
async function societe() {
  const code = `f${unique().replace(/\D/g, "").slice(-8)}`;
  await db.societe.create({ data: { code, nom: `VECTIO ${code.toUpperCase()}` } });
  return code;
}

async function mission(entite: string, options: { statut?: string; demarrageReelLe?: Date | null } = {}) {
  const compte = await creerCompte(`Client ${unique()}`);
  const candidat = await creerCandidatEnBase({});
  await db.candidat.update({ where: { id: candidat.id }, data: { statut: "CONSULTANT" } });
  const besoin = await creerBesoinEnBase({ compteId: compte.id, entite });
  const creee = await creerMissionEnBase({
    candidatId: candidat.id,
    compteId: compte.id,
    besoinId: besoin.id,
    entite,
    tjmVendu: 600,
    statut: options.statut ?? "EN_COURS",
    demarragePrevuLe: new Date("2026-01-05T00:00:00"),
    finPrevueLe: new Date("2026-12-31T00:00:00"),
  });
  const demarrageReelLe = options.demarrageReelLe === undefined ? new Date("2026-01-05T00:00:00") : options.demarrageReelLe;
  return db.mission.update({ where: { id: creee.id }, data: { demarrageReelLe } });
}

async function fondateur() {
  return contexteDe((await creerUtilisateur("COSMIC_FOUNDER")).id);
}

describe("la fin de mois groupée", () => {
  it("valide les CRA prévus, facture, numérote par société, et ne refait rien quand on rejoue", async () => {
    const code = await societe();
    const contexte = await fondateur();
    const premiere = await mission(code);
    const seconde = await mission(code);
    const demande = { societe: code, ...MARS };

    expect(attendreReussite(await validerLesCraPrevus(demande, contexte, MAINTENANT))).toEqual({ faits: 2, ecartes: [] });
    const cra = await db.craMensuel.findFirstOrThrow({ where: { missionId: premiere.id, mois: "2026-03" } });
    expect(cra.statut).toBe("VALIDE");
    // Mars 2026 : 22 jours ouvrés.
    expect(cra.quantiteCentiemes).toBe(2200);
    expect(attendreReussite(await validerLesCraPrevus(demande, contexte, MAINTENANT)).faits).toBe(0);

    expect(attendreReussite(await facturerLesCraValides(demande, contexte, MAINTENANT))).toEqual({ faits: 2, ecartes: [] });
    const factures = await db.factureClient.findMany({
      where: { missionId: { in: [premiere.id, seconde.id] } },
      orderBy: { numero: "asc" },
    });
    expect(factures.map((facture) => facture.numero)).toEqual([`${code.toUpperCase()}-2026-0001`, `${code.toUpperCase()}-2026-0002`]);
    expect(factures[0]).toMatchObject({ montantHtCentimes: 22 * 60_000, statut: "A_PAYER" });
    expect(factures[0].echeanceLe ? format(factures[0].echeanceLe, "yyyy-MM-dd") : null).toBe("2026-05-02");
    expect(await db.journalModification.count({ where: { objet: "FACTURE_SAISIE", objetId: factures[0].id, action: "CREATION" } })).toBe(1);
    expect(attendreReussite(await facturerLesCraValides(demande, contexte, MAINTENANT)).faits).toBe(0);

    const aRegler = await listerFacturesARegler({ societe: code, codes: [code] }, contexte);
    expect(aRegler.map((facture) => facture.id).sort()).toEqual(factures.map((facture) => facture.id).sort());
    const reglement = attendreReussite(
      await marquerFacturesReglees({ factureIds: [factures[0].id], payeeLe: "2026-04-20" }, contexte),
    );
    expect(reglement).toEqual({ faits: 1, ecartes: [] });
    expect(await db.factureClient.findUniqueOrThrow({ where: { id: factures[0].id } })).toMatchObject({
      statut: "PAYEE",
      reglementSource: "SAISIE",
      montantPayeCentimes: factures[0].montantTtcCentimes,
    });
    expect(
      attendreReussite(await marquerFacturesReglees({ factureIds: [factures[0].id], payeeLe: "2026-04-20" }, contexte)).ecartes[0].raison,
    ).toContain("Déjà réglée");
  });

  it("un numéro tapé à la main dans le même motif est respecté", async () => {
    const code = await societe();
    const contexte = await fondateur();
    const tapee = await mission(code);
    attendreReussite(await enregistrerCra({ missionId: tapee.id, mois: "2026-03", jours: "20", valide: "on" }, contexte, MAINTENANT));
    attendreReussite(
      await enregistrerFacture(
        { missionId: tapee.id, mois: "2026-02", numero: `${code.toUpperCase()}-2026-0041`, montantHt: "1000", emiseLe: "2026-03-01" },
        contexte,
      ),
    );
    const autre = await mission(code);
    attendreReussite(await enregistrerCra({ missionId: autre.id, mois: "2026-03", jours: "10", valide: "on" }, contexte, MAINTENANT));

    const bilan = attendreReussite(await facturerLesCraValides({ societe: code, ...MARS }, contexte, MAINTENANT));
    expect(bilan).toEqual({ faits: 2, ecartes: [] });
    const numeros = (await db.factureClient.findMany({ where: { missionId: { in: [tapee.id, autre.id] } }, select: { numero: true } }))
      .map((facture) => facture.numero)
      .sort();
    expect(numeros).toEqual([`${code.toUpperCase()}-2026-0041`, `${code.toUpperCase()}-2026-0042`, `${code.toUpperCase()}-2026-0043`]);
  });

  it("reprend les charges du mois précédent, sans écraser un mois déjà saisi", async () => {
    const code = await societe();
    const contexte = await fondateur();
    attendreReussite(await saisirCharges({ entite: code, mois: "2026-02", chargesExploitation: "12000", amortissements: "800" }, contexte));
    expect(attendreReussite(await reprendreChargesDuMoisPrecedent({ societe: code, ...MARS }, contexte, MAINTENANT)).faits).toBe(1);
    const mars = await db.montantCharge.findMany({ where: { mois: "2026-03", poste: { entite: code } }, select: { montantCentimes: true } });
    expect(mars.map((m) => m.montantCentimes).sort((a, b) => (a ?? 0) - (b ?? 0))).toEqual([80_000, 1_200_000]);
    const rejoue = attendreReussite(await reprendreChargesDuMoisPrecedent({ societe: code, ...MARS }, contexte, MAINTENANT));
    expect(rejoue.faits).toBe(0);
    expect(rejoue.ecartes[0].raison).toContain("déjà saisies");
  });

  it("une mission sans D+ n'est ni comptée ni touchée", async () => {
    const code = await societe();
    const contexte = await fondateur();
    const aDemarrer = await mission(code, { statut: "A_DEMARRER", demarrageReelLe: null });
    expect(attendreReussite(await validerLesCraPrevus({ societe: code, ...MARS }, contexte, MAINTENANT))).toEqual({ faits: 0, ecartes: [] });
    expect(await db.craMensuel.count({ where: { missionId: aDemarrer.id } })).toBe(0);
  });

  it("est réservée à qui saisit la Finance", async () => {
    const code = await societe();
    const bm = await creerUtilisateur("MANAGER");
    expect(attendreEchec(await validerLesCraPrevus({ societe: code, ...MARS }, contexteDUn(bm), MAINTENANT)).code).toBe("DROIT");
  });
});

describe("aucun CRA ni facture avant le D+", () => {
  it("refuse une mission à démarrer, et un mois antérieur au démarrage réel", async () => {
    const code = await societe();
    const contexte = await fondateur();
    const aDemarrer = await mission(code, { statut: "A_DEMARRER", demarrageReelLe: null });
    expect(attendreEchec(await enregistrerCra({ missionId: aDemarrer.id, mois: "2026-03", jours: "5" }, contexte)).message).toContain("pas de D+");
    expect(
      attendreEchec(
        await enregistrerFacture({ missionId: aDemarrer.id, mois: "2026-03", numero: `X-${unique()}`, montantHt: "100", emiseLe: "2026-03-31" }, contexte),
      ).code,
    ).toBe("ETAT");

    const demarree = await mission(code, { demarrageReelLe: new Date("2026-03-16T00:00:00") });
    expect(attendreEchec(await enregistrerCra({ missionId: demarree.id, mois: "2026-02", jours: "5" }, contexte)).message).toContain("2026-03");
    attendreReussite(await enregistrerCra({ missionId: demarree.id, mois: "2026-03", jours: "11" }, contexte));
  });
});
