/**
 * =============================================================================
 *  Retour arrière dans Besoin & RT (17/12/2026, décision de Louis)
 * =============================================================================
 *  Pour corriger une erreur, un positionnement recule d'une étape :
 *
 *    · RT → Shooté : le refus « on ne revient pas au simple envoi de CV » est
 *      levé depuis le RT. La date du RT reste — elle dit ce qui a eu lieu.
 *    · R+ → RT : la mission « à démarrer » née du R+ s'annule d'abord, avec
 *      son motif (`annulerMission`, règle 62), puis le positionnement revient
 *      en RT (`changerEtapePositionnement`). Aucune mécanique nouvelle : les
 *      deux services existaient.
 *
 *  UN D+ VERROUILLE : une mission démarrée ne se défait pas en glissant.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { annulerMission } from "@/lib/services/missions";
import * as positionnements from "@/lib/services/positionnements";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  joindreDocument,
} from "../outils";

const contexte = contexteDe(null);

async function positionnementEnRt() {
  const compte = await creerCompte();
  const besoin = await creerBesoinEnBase({ compteId: compte.id, titre: "Développeur Java" });
  const candidat = await creerCandidatEnBase({});
  await joindreDocument(candidat.id, "CV");
  const positionnement = attendreReussite(
    await positionnements.positionnerCandidat({ besoinId: besoin.id, candidatId: candidat.id, etape: "RT" }, contexte),
  );
  return { besoin, candidat, positionnement };
}

async function enRPlus() {
  const situation = await positionnementEnRt();
  attendreReussite(
    await positionnements.changerEtapePositionnement(
      situation.positionnement.id,
      { etape: "R_PLUS", tjmVendu: 650, demarragePrevuLe: "2027-01-04" },
      contexte,
    ),
  );
  const mission = await db.mission.findUniqueOrThrow({ where: { positionnementId: situation.positionnement.id } });
  return { ...situation, mission };
}

const statutDe = async (id: string) => (await db.besoin.findUniqueOrThrow({ where: { id } })).statut;
const journalDe = (objet: string, objetId: string, champ: string) =>
  db.journalModification.findMany({ where: { objet, objetId, champ }, orderBy: { creeLe: "asc" } });

describe("RT → Shooté", () => {
  it("revient au simple envoi de CV, garde la date du RT, recalcule le besoin et journalise", async () => {
    const { besoin, positionnement } = await positionnementEnRt();
    expect(await statutDe(besoin.id)).toBe("RT");

    const recule = attendreReussite(
      await positionnements.changerEtapePositionnement(positionnement.id, { etape: "SHOOTE" }, contexte),
    );
    expect(recule.etape).toBe("SHOOTE");
    expect(recule.rtLe).toEqual(positionnement.rtLe);
    expect(await statutDe(besoin.id)).toBe("SHOOTE");

    const etapes = await journalDe("POSITIONNEMENT", positionnement.id, "etape");
    expect(etapes.at(-1)).toMatchObject({ ancienneValeur: "RT", nouvelleValeur: "SHOOTE" });
    const statuts = await journalDe("BESOIN", besoin.id, "statut");
    expect(statuts.at(-1)?.nouvelleValeur).toBe("SHOOTE");
  });

  it("depuis un R+, on ne saute pas au simple envoi de CV : on revient d'abord en RT", async () => {
    const { positionnement, mission } = await enRPlus();
    attendreReussite(await annulerMission(mission.id, { motifAnnulation: "PROJET_GELE" }, contexte));

    attendreEchec(await positionnements.changerEtapePositionnement(positionnement.id, { etape: "SHOOTE" }, contexte));
  });
});

describe("R+ → RT", () => {
  it("la mission non démarrée s'annule avec son motif, puis le positionnement revient en RT", async () => {
    const { besoin, positionnement, mission } = await enRPlus();
    expect(mission.statut).toBe("A_DEMARRER");
    expect(await statutDe(besoin.id)).toBe("R_PLUS");

    // Tant que la mission vit, le moteur refuse et dit quoi faire.
    const refus = attendreEchec(
      await positionnements.changerEtapePositionnement(positionnement.id, { etape: "RT" }, contexte),
    );
    expect(refus.message).toMatch(/Annulez-la/);

    // Le glisser arrière : annuler (motif), puis revenir en RT.
    attendreReussite(
      await annulerMission(mission.id, { motifAnnulation: "DESISTEMENT_CONSULTANT", commentaireFin: "erreur de saisie" }, contexte),
    );
    const recule = attendreReussite(
      await positionnements.changerEtapePositionnement(positionnement.id, { etape: "RT" }, contexte),
    );

    expect(recule.etape).toBe("RT");
    expect(recule.rPlusLe).not.toBeNull();
    expect((await db.mission.findUniqueOrThrow({ where: { id: mission.id } })).statut).toBe("ANNULEE_AVANT_DEMARRAGE");
    expect(await statutDe(besoin.id)).toBe("RT");

    expect((await journalDe("MISSION", mission.id, "statut")).at(-1)).toMatchObject({
      ancienneValeur: "A_DEMARRER",
      nouvelleValeur: "ANNULEE_AVANT_DEMARRAGE",
    });
    expect((await journalDe("POSITIONNEMENT", positionnement.id, "etape")).at(-1)).toMatchObject({
      ancienneValeur: "R_PLUS",
      nouvelleValeur: "RT",
    });
  });
});

describe("un D+ verrouille le retour arrière", () => {
  it("une mission démarrée refuse le retour en RT comme son annulation, avec un refus clair", async () => {
    const { besoin, positionnement, mission } = await enRPlus();
    // Le D+ (démarrage réel) : la mission est en cours.
    await db.mission.update({
      where: { id: mission.id },
      data: { statut: "EN_COURS", demarrageReelLe: new Date("2027-01-04T00:00:00") },
    });
    await db.besoin.update({ where: { id: besoin.id }, data: { statut: "D_PLUS" } });

    const refus = attendreEchec(
      await positionnements.changerEtapePositionnement(positionnement.id, { etape: "RT" }, contexte),
    );
    expect(refus.manques?.map((manque) => manque.code)).toContain("POSITIONNEMENT_MISSION_DEMARREE");
    attendreEchec(await annulerMission(mission.id, { motifAnnulation: "PROJET_GELE" }, contexte));

    // Rien n'a bougé.
    expect((await db.positionnement.findUniqueOrThrow({ where: { id: positionnement.id } })).etape).toBe("R_PLUS");
    expect((await db.mission.findUniqueOrThrow({ where: { id: mission.id } })).statut).toBe("EN_COURS");
    expect(await statutDe(besoin.id)).toBe("D_PLUS");
  });
});
