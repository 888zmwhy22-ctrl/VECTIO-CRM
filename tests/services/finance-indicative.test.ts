/**
 * =============================================================================
 *  Finance indicative (décision de Louis du 08/12/2026)
 * =============================================================================
 *  La saisie financière est SUPPRIMÉE (lot 0) : plus de CRA ni de facture
 *  saisis, plus de créances. L'espace Finance ne lit que le CRM — « Prévu » et « À
 *  date » (le CRA théorique jusqu'à aujourd'hui). Les charges, elles, se
 *  saisissent toujours : elles font l'EBITDA.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { INTERRUPTEURS } from "@/lib/interrupteurs";
import * as acces from "@/lib/services/finance-acces";
import { saisirCharges } from "../charges-de-test";
import * as pilotage from "@/lib/services/pilotage";
import { lireEspaceFinance } from "@/lib/services/pilotage";
import {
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
  it("la saisie financière n'existe plus : ni interrupteur, ni service, ni lecture", () => {
    expect("FINANCE_SAISIE" in INTERRUPTEURS).toBe(false);
    expect("FIN_DE_MOIS_RAPIDE" in INTERRUPTEURS).toBe(false);
    expect("enregistrerCra" in acces).toBe(false);
    expect("enregistrerFacture" in acces).toBe(false);
    expect("lireSaisieFinance" in pilotage).toBe(false);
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
    expect("creancesTotal" in apres).toBe(false);
  });
});
