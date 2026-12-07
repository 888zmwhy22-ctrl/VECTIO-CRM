/**
 * Lot 19 — « X profils correspondent » : le décompte complet, les vingt
 * premiers, les consultants en intercontrat en tête à score proche, et
 * l'alerte de Ma journée qui relit le même calcul.
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as positionnements from "@/lib/services/positionnements";
import { lireMaJournee } from "@/lib/services/ma-journee";
import {
  attendreReussite,
  contexteDe,
  contexteDUn,
  creerCandidatEnBase,
  creerCompte,
  creerMissionEnBase,
  creerUtilisateur,
  joindreDocument,
} from "../outils";

/** Des compétences propres à chaque test : la base est partagée par la suite. */
function motsUniques() {
  const marque = Math.random().toString(36).slice(2, 8);
  return { a: `zorg${marque}`, b: `plix${marque}`, c: `vrak${marque}` };
}

async function besoinSur(competences: string, proprietaireId?: string) {
  const compte = await creerCompte();
  return db.besoin.create({
    data: { titre: "Profil rare", compteId: compte.id, competences, proprietaireId, entite: "mistral" },
  });
}

/** Un consultant salarié sans mission depuis cette date. */
async function consultantEnIntercontrat(competences: string, depuis: Date, typeContrat = "CDI") {
  const consultant = await creerCandidatEnBase({ competences, statut: "CONSULTANT", typeContrat });
  await db.candidat.update({ where: { id: consultant.id }, data: { consultantDepuisLe: depuis } });
  await joindreDocument(consultant.id, "CV");
  return consultant;
}

describe("profils qui correspondent à un besoin (lot 19)", () => {
  it("met l'intercontrat en tête à compétences égales, avec sa date", async () => {
    const m = motsUniques();
    const besoin = await besoinSur(`${m.a}, ${m.b}`);
    const candidat = await creerCandidatEnBase({ competences: `${m.a}, ${m.b}`, nom: "Aaron" });
    await joindreDocument(candidat.id, "CV");
    const depuis = new Date("2026-11-03T00:00:00");
    const consultant = await consultantEnIntercontrat(`${m.a}, ${m.b}`, depuis);

    const { total, profils } = attendreReussite(await positionnements.lireCorrespondances(besoin.id, contexteDe(null)));

    expect(total).toBe(2);
    expect(profils[0].candidat.id).toBe(consultant.id);
    expect(profils[0].intercontrat?.depuis?.getTime()).toBe(depuis.getTime());
    expect(profils[0].raisons).toContain("disponible");
    expect(profils[1].intercontrat).toBeNull();
  });

  it("ne fait pas passer devant un intercontrat qui a une compétence de moins", async () => {
    const m = motsUniques();
    const besoin = await besoinSur(`${m.a}, ${m.b}, ${m.c}`);
    const complet = await creerCandidatEnBase({ competences: `${m.a}, ${m.b}, ${m.c}` });
    await consultantEnIntercontrat(`${m.a}, ${m.b}`, new Date("2026-10-01T00:00:00"));

    const { profils } = attendreReussite(await positionnements.lireCorrespondances(besoin.id, contexteDe(null)));
    expect(profils[0].candidat.id).toBe(complet.id);
  });

  it("écarte un consultant en mission et un freelance sans mission", async () => {
    const m = motsUniques();
    const besoin = await besoinSur(m.a);
    const enMission = await consultantEnIntercontrat(m.a, new Date("2026-01-05T00:00:00"));
    const mission = await creerMissionEnBase({
      candidatId: enMission.id,
      compteId: besoin.compteId,
      besoinId: besoin.id,
      demarragePrevuLe: new Date("2026-02-02T00:00:00"),
    });
    await db.mission.update({ where: { id: mission.id }, data: { demarrageReelLe: new Date("2026-02-02T00:00:00") } });
    const freelance = await consultantEnIntercontrat(m.a, new Date("2026-01-05T00:00:00"), "FREELANCE");

    const { profils } = attendreReussite(await positionnements.lireCorrespondances(besoin.id, contexteDe(null)));
    const ids = profils.map((p) => p.candidat.id);
    expect(ids).not.toContain(enMission.id);
    expect(ids).not.toContain(freelance.id);
  });

  it("reconnaît l'intercontrat d'une consultante revenue « en veille » après sa mission", async () => {
    const m = motsUniques();
    const besoin = await besoinSur(m.a);
    const ancienne = await creerCandidatEnBase({ competences: m.a, statut: "EN_VEILLE", typeContrat: "CDI" });
    const mission = await creerMissionEnBase({
      candidatId: ancienne.id,
      compteId: besoin.compteId,
      besoinId: besoin.id,
      demarragePrevuLe: new Date("2026-03-02T00:00:00"),
      finPrevueLe: new Date("2026-06-30T00:00:00"),
      statut: "TERMINEE",
    });
    await db.mission.update({
      where: { id: mission.id },
      data: { demarrageReelLe: new Date("2026-03-02T00:00:00"), finReelleLe: new Date("2026-06-30T00:00:00") },
    });

    const { profils } = attendreReussite(await positionnements.lireCorrespondances(besoin.id, contexteDe(null)));
    const profil = profils.find((p) => p.candidat.id === ancienne.id);
    expect(profil?.intercontrat).not.toBeNull();
    expect(profil?.intercontrat?.depuis).not.toBeNull();
  });

  it("compte tout, mais n'en rend que vingt ; l'ancienne carte en garde huit", async () => {
    const m = motsUniques();
    const besoin = await besoinSur(m.a);
    for (let i = 0; i < 22; i++) await creerCandidatEnBase({ competences: m.a });

    const { total, profils } = attendreReussite(await positionnements.lireCorrespondances(besoin.id, contexteDe(null)));
    expect(total).toBe(22);
    expect(profils).toHaveLength(positionnements.PROFILS_MAX);
    const suggestions = attendreReussite(await positionnements.suggererCandidats(besoin.id, contexteDe(null)));
    expect(suggestions).toHaveLength(8);
    expect(suggestions.map((s) => s.candidat.id)).toEqual(profils.slice(0, 8).map((p) => p.candidat.id));
  });

  it("Ma journée annonce le même nombre que la carte du besoin", async () => {
    const m = motsUniques();
    const bm = await creerUtilisateur("MANAGER");
    const besoin = await besoinSur(`${m.a}, ${m.b}`, bm.id);
    await creerCandidatEnBase({ competences: m.a });
    await creerCandidatEnBase({ competences: `${m.a}, ${m.b}` });

    const carte = attendreReussite(await positionnements.lireCorrespondances(besoin.id, contexteDUn(bm)));
    const journee = attendreReussite(await lireMaJournee(contexteDUn(bm)));
    const ligne = journee?.besoinsAStaffer.find((b) => b.id === besoin.id);
    expect(carte.total).toBe(2);
    expect(ligne?.profilsQuiCorrespondent).toBe(carte.total);
  });

  it("un besoin qu'on ne voit pas ne compte aucun profil", async () => {
    const m = motsUniques();
    const [porteur, autre] = await Promise.all([creerUtilisateur("MANAGER"), creerUtilisateur("MANAGER")]);
    const besoin = await besoinSur(m.a, porteur.id);
    await creerCandidatEnBase({ competences: m.a });

    const comptes = await positionnements.compterCorrespondances([besoin.id], contexteDUn(autre));
    expect(comptes.get(besoin.id)).toBe(0);
  });
});
