/**
 * =============================================================================
 *  Lot « Variable » — le service, sur des données réelles
 * =============================================================================
 *  Le calcul pur est éprouvé dans `variable-demarrages.test.ts`. Ici, on
 *  vérifie que le service LIT juste : les CRA validés ventilés sur la bonne
 *  mission, une facture sans quantité convertie au TJM, le porteur figé au D+
 *  et son poste ce jour-là.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { cleFacture } from "@/lib/finance/source";
import { calculerPrimesDeDemarrage } from "@/lib/services/variables";
import { creerBesoinEnBase, creerCandidatEnBase, creerMissionEnBase, creerUtilisateur } from "../outils";

const jour = (texte: string) => new Date(`${texte}T00:00:00`);

async function baremeBm() {
  const poste = await db.poste.findUniqueOrThrow({ where: { code: "BUSINESS_MANAGER" } });
  await db.bareme.create({
    data: {
      posteId: poste.id,
      dateEffet: "2026-01-01",
      composantes: {
        create: [
          { type: "PRIME_DEMARRAGE", active: true, montantCentimes: 100_000, joursAcquisition: 60 },
          { type: "PRIME_OUVERTURE", active: true, montantCentimes: 150_000 },
        ],
      },
    },
  });
  return poste;
}

/** Un BM, son poste, un consultant démarré le 5 janvier chez un compte qu'il a ouvert. */
async function situation() {
  const poste = await baremeBm();
  const bm = await creerUtilisateur("MANAGER", { prenom: "Bruno" });
  const sourceuse = await creerUtilisateur("MANAGER", { prenom: "Camille" });
  await db.posteUtilisateur.create({ data: { utilisateurId: bm.id, posteId: poste.id, du: "2026-01-01" } });
  const compte = await db.compte.create({ data: { nom: "Méridien Tech" } });
  const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: bm.id });
  const consultant = await creerCandidatEnBase({ proprietaireId: sourceuse.id });
  const mission = await creerMissionEnBase({
    candidatId: consultant.id,
    compteId: compte.id,
    besoinId: besoin.id,
    proprietaireId: bm.id,
    demarragePrevuLe: jour("2026-01-05"),
  });
  await db.mission.update({
    where: { id: mission.id },
    data: { demarrageReelLe: jour("2026-01-05"), porteurAuDPlusId: bm.id },
  });
  await db.ouvertureDeCompte.create({ data: { compteId: compte.id, missionId: mission.id, ouvertParId: bm.id } });
  return { bm, sourceuse, compte, consultant, mission };
}

async function cra(candidatId: string, mois: string, jours: number, statut = "VALIDE") {
  await db.craMensuel.create({
    data: {
      sourceExterne: "PAYFIT",
      sourceExterneId: `PAYFIT:cra:${candidatId}:${mois}`,
      synchroniseLe: jour("2026-10-01"),
      salarieExterneId: candidatId,
      candidatId,
      mois,
      quantiteCentiemes: jours * 100,
      statut,
    },
  });
}

describe("les primes de démarrage lues en base", () => {
  it("acquises au troisième mois de CRA validés, pour le porteur au D+ et pas pour qui a sourcé", async () => {
    const { bm, sourceuse, consultant } = await situation();
    await cra(consultant.id, "2026-01", 19);
    await cra(consultant.id, "2026-02", 20);
    await cra(consultant.id, "2026-03", 22);

    const { lignes } = await calculerPrimesDeDemarrage([bm.id, sourceuse.id], jour("2026-04-10"));
    expect(lignes.map((ligne) => [ligne.type, ligne.personneId, ligne.statut, ligne.acquisLe])).toEqual([
      ["PRIME_DEMARRAGE", bm.id, "ACQUISE", "2026-03"],
      ["PRIME_OUVERTURE", bm.id, "ACQUISE", "2026-03"],
    ]);
  });

  it("un CRA encore « saisi » ne compte pas : la prime reste en attente", async () => {
    const { bm, consultant } = await situation();
    await cra(consultant.id, "2026-01", 19);
    await cra(consultant.id, "2026-02", 20);
    await cra(consultant.id, "2026-03", 22, "SAISI");

    const { lignes } = await calculerPrimesDeDemarrage([bm.id], jour("2026-04-10"));
    expect(lignes[0].statut).toBe("EN_ATTENTE");
    expect(lignes[0].cumulCentiemes).toBe(3900);
    expect(lignes[0].prevueLe).not.toBeNull();
  });

  it("à défaut de CRA, une facture sans quantité se convertit au TJM", async () => {
    const { bm, compte, mission } = await situation();
    // 3 factures de 12 000 € HT à 600 €/jour = 3 × 20 jours.
    for (const [numero, emise] of [["F-1", "2026-02-02"], ["F-2", "2026-03-02"], ["F-3", "2026-04-01"]] as const) {
      await db.factureClient.create({
        data: {
          sourceExterne: "QONTO",
          sourceExterneId: cleFacture("QONTO", numero),
          synchroniseLe: jour("2026-04-02"),
          numero,
          compteId: compte.id,
          missionId: mission.id,
          emiseLe: jour(emise),
          montantHtCentimes: 1_200_000,
          montantTvaCentimes: 240_000,
          montantTtcCentimes: 1_440_000,
        },
      });
    }
    const { lignes } = await calculerPrimesDeDemarrage([bm.id], jour("2026-04-10"));
    expect(lignes[0].statut).toBe("ACQUISE");
    // Émise début avril pour la prestation de mars.
    expect(lignes[0].acquisLe).toBe("2026-03");
  });

  it("mission arrêtée avant 60 jours : pas de prime", async () => {
    const { bm, consultant, mission } = await situation();
    await cra(consultant.id, "2026-01", 19);
    await db.mission.update({
      where: { id: mission.id },
      data: { statut: "TERMINEE", finReelleLe: jour("2026-02-20"), motifFin: "INSATISFACTION_CLIENT" },
    });
    const { lignes } = await calculerPrimesDeDemarrage([bm.id], jour("2026-04-10"));
    expect(lignes.map((ligne) => ligne.statut)).toEqual(["PERDUE", "PERDUE"]);
  });
});
