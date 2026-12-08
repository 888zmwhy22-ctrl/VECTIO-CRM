/**
 * LOT A — LES HNO AU PLUS SIMPLE (décision de Louis du 08/12/2026) : deux
 * montants par mission et par mois, que l'on corrige, journalisés sur la
 * mission, saisis par qui peut modifier la mission et en voir la finance
 * (les Founders, depuis le 08/12/2026).
 */
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { enregistrerHnoDuMois, lireFicheMission } from "@/lib/services/missions";
import {
  attendreEchec,
  attendreReussite,
  contexteDUn,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerMissionEnBase,
  creerUtilisateur,
} from "../outils";

// Depuis le 08/12/2026, les HNO sont la finance de la mission : aux Founders.
async function situation(role = "FOUNDER") {
  const porteur = await creerUtilisateur(role);
  const compte = await creerCompte(`Client HNO ${Math.random().toString(36).slice(2, 7)}`);
  const candidat = await creerCandidatEnBase({});
  const besoin = await creerBesoinEnBase({ compteId: compte.id, entite: "mistral" });
  const mission = await creerMissionEnBase({
    candidatId: candidat.id,
    compteId: compte.id,
    besoinId: besoin.id,
    proprietaireId: porteur.id,
    demarragePrevuLe: new Date("2026-01-05T00:00:00"),
  });
  return { porteur, mission };
}

describe("les HNO d'une mission", () => {
  it("le porteur saisit un mois, le corrige, et chaque geste laisse une ligne au journal", async () => {
    const { porteur, mission } = await situation();
    const contexte = contexteDUn(porteur);
    attendreReussite(
      await enregistrerHnoDuMois(mission.id, { mois: "2026-03", factureEnPlus: "400", payeEnPlus: "250,50", commentaire: "Astreinte du 14" }, contexte),
    );
    attendreReussite(await enregistrerHnoDuMois(mission.id, { mois: "2026-03", factureEnPlus: "450", payeEnPlus: "" }, contexte));

    const lignes = await db.hnoMensuel.findMany({ where: { missionId: mission.id } });
    expect(lignes).toHaveLength(1);
    expect(lignes[0]).toMatchObject({ mois: "2026-03", factureEnPlusCentimes: 45_000, payeEnPlusCentimes: 0, commentaire: null, saisiParId: porteur.id });

    const journal = await db.journalModification.findMany({ where: { objet: "MISSION", objetId: mission.id, champ: "hnoDuMois" } });
    expect(journal).toHaveLength(2);

    const fiche = attendreReussite(await lireFicheMission(mission.id, contexte));
    expect(fiche.hnoMensuels.map((l) => l.mois)).toEqual(["2026-03"]);
  });

  it("refuse un mois d'avant le démarrage, un montant illisible et qui n'est pas dans le périmètre", async () => {
    const { porteur, mission } = await situation();
    const contexte = contexteDUn(porteur);
    expect(attendreEchec(await enregistrerHnoDuMois(mission.id, { mois: "2025-12", factureEnPlus: "100" }, contexte)).message).toContain(
      "pas commencé",
    );
    attendreEchec(await enregistrerHnoDuMois(mission.id, { mois: "2026-03", factureEnPlus: "beaucoup" }, contexte));
    const autre = await creerUtilisateur("MANAGER");
    attendreEchec(await enregistrerHnoDuMois(mission.id, { mois: "2026-03", factureEnPlus: "100" }, contexteDUn(autre)));
    expect(await db.hnoMensuel.count({ where: { missionId: mission.id } })).toBe(0);
  });

  it("dans l'autre sens : un Business Manager porteur ne saisit ni ne lit les HNO (08/12/2026)", async () => {
    const { mission } = await situation();
    await db.hnoMensuel.create({
      data: { missionId: mission.id, mois: "2026-03", factureEnPlusCentimes: 40_000, payeEnPlusCentimes: 25_000 },
    });
    const bm = await creerUtilisateur("MANAGER");
    await db.mission.update({ where: { id: mission.id }, data: { proprietaireId: bm.id } });

    const refus = attendreEchec(await enregistrerHnoDuMois(mission.id, { mois: "2026-04", factureEnPlus: "100" }, contexteDUn(bm)));
    expect(refus.message).toContain("Founders");
    const fiche = attendreReussite(await lireFicheMission(mission.id, contexteDUn(bm)));
    expect(fiche.hnoMensuels).toEqual([]);
    expect(fiche.tjmVendu).not.toBeNull();
    expect(fiche.marge).toBeNull();
  });
});
