/**
 * =============================================================================
 *  Finance indicative (décision de Louis du 08/12/2026)
 * =============================================================================
 *  La saisie financière est MISE DE CÔTÉ : plus de CRA ni de facture saisis,
 *  plus de créances. L'espace Finance ne lit que le CRM — « Prévu » et « À
 *  date » (le CRA théorique jusqu'à aujourd'hui). Les charges, elles, se
 *  saisissent toujours : elles font l'EBITDA.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { fonctionActive } from "@/lib/interrupteurs";
import { enregistrerCra, enregistrerFacture } from "@/lib/services/finance-saisie";
import { saisirCharges } from "../charges-de-test";
import { facturerLesCraValides } from "@/lib/services/fin-de-mois";
import { lireEspaceFinance, lireSaisieFinance } from "@/lib/services/pilotage";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerMissionEnBase,
  creerUtilisateur,
} from "../outils";

const fondateur = async () => contexteDe((await creerUtilisateur("COSMIC_FOUNDER")).id);

async function missionDeTest() {
  const compte = await creerCompte(`Client ${Math.random().toString(36).slice(2, 7)}`);
  const candidat = await creerCandidatEnBase({});
  await db.candidat.update({ where: { id: candidat.id }, data: { statut: "CONSULTANT" } });
  const besoin = await creerBesoinEnBase({ compteId: compte.id, entite: "mistral" });
  const porteur = await creerUtilisateur("MANAGER");
  return creerMissionEnBase({
    candidatId: candidat.id,
    compteId: compte.id,
    besoinId: besoin.id,
    proprietaireId: porteur.id,
    entite: "mistral",
    tjmVendu: 600,
    coutJournalier: 400,
    demarragePrevuLe: new Date("2026-01-05T00:00:00"),
    finPrevueLe: new Date("2026-12-31T00:00:00"),
  });
}

const ANNEE_2026 = { vue: "MOIS", plage: "12", fin: "2026-12-15" };

describe("la finance indicative", () => {
  it("la saisie financière est mise de côté partout, poste compris", () => {
    expect(fonctionActive("FINANCE_SAISIE")).toBe(false);
    expect(fonctionActive("FIN_DE_MOIS_RAPIDE")).toBe(false);
  });

  it("aucun CRA ni facture ne se saisit, rien ne se facture, la page Saisie est introuvable", async () => {
    const contexte = await fondateur();
    const mission = await missionDeTest();
    const refus = [
      attendreEchec(await enregistrerCra({ missionId: mission.id, mois: "2026-05", jours: "15", valide: "on" }, contexte)),
      attendreEchec(
        await enregistrerFacture({ missionId: mission.id, mois: "2026-05", numero: "F-1", montantHt: "9 000", emiseLe: "2026-06-01" }, contexte),
      ),
      attendreEchec(await facturerLesCraValides({ societe: "mistral", annee: 2026, mois: 5 }, contexte)),
      attendreEchec(await lireSaisieFinance({ societe: "mistral", annee: 2026, mois: 5 }, contexte)),
    ];
    expect(refus.map((r) => r.code)).toEqual(["INTROUVABLE", "INTROUVABLE", "INTROUVABLE", "INTROUVABLE"]);
    expect(await db.factureClient.count({ where: { missionId: mission.id } })).toBe(0);
  });

  it("les charges se saisissent toujours : elles font l'EBITDA", async () => {
    const contexte = await fondateur();
    attendreReussite(
      await saisirCharges({ entite: "mistral", mois: "2026-03", chargesExploitation: "1 000", amortissements: "100" }, contexte),
    );
  });

  it("« à date » est le CRA théorique : un CRA présent en base ne change rien, et aucune créance", async () => {
    const contexte = await fondateur();
    const mission = await missionDeTest();
    const quand = new Date("2026-06-10T12:00:00");
    const avant = attendreReussite(await lireEspaceFinance({ societe: "mistral", ...ANNEE_2026 }, contexte, quand));
    expect(avant.indicative).toBe(true);
    // Un CRA arrivé par une autre porte (une ancienne saisie, Payfit) : ignoré.
    await db.craMensuel.create({
      data: {
        candidatId: mission.candidatId,
        salarieExterneId: "c-indicatif",
        mois: "2026-05",
        quantiteCentiemes: 500,
        statut: "VALIDE",
        sourceExterne: "PAYFIT",
        sourceExterneId: `payfit:c-indicatif:2026-05:${mission.id}`,
        synchroniseLe: new Date(),
      },
    });
    const apres = attendreReussite(await lireEspaceFinance({ societe: "mistral", ...ANNEE_2026 }, contexte, quand));
    expect(apres.periodes[4].caRealiseCentimes).toBe(avant.periodes[4].caRealiseCentimes);
    expect(apres.periodes[4].reelEstime).toBe(true);
    expect(apres.creancesTotal).toEqual({ echuCentimes: 0, nonEchuCentimes: 0 });
  });
});
