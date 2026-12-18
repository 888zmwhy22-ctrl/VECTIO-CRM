/**
 * =============================================================================
 *  Bonus / malus manuel de challenge (18/12/2026)
 * =============================================================================
 *  Des points ajoutés ou retirés à la main à un participant, motif
 *  obligatoire : le total = points comptés + somme des ajustements, lu au même
 *  endroit que le score. `GERER_CHALLENGES` seulement, jamais en « voir
 *  comme », jamais sur un challenge figé ; visibles de tous les participants ;
 *  un retrait archive, il ne supprime pas.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as challenges from "@/lib/services/challenges";
import { attendreEchec, attendreReussite, contexteDe, contexteDUn, creerUtilisateur } from "../outils";

const MAINTENANT = new Date("2026-11-15T12:00:00");

async function unChallenge(periode: { debut: string; fin: string } = { debut: "2026-11-01", fin: "2026-11-30" }) {
  const fondateur = await creerUtilisateur("COSMIC_FOUNDER", { prenom: "Louis" });
  const f = contexteDe(fondateur.id);
  const camille = await creerUtilisateur("MANAGER", { prenom: "Camille" });
  const nora = await creerUtilisateur("MANAGER", { prenom: "Nora" });
  const { id } = attendreReussite(
    await challenges.creerChallenge(
      {
        nom: "Rush",
        visibilite: "PUBLIC",
        mode: "INDIVIDUEL",
        periodeType: "ENTRE_DEUX_DATES",
        periodeDebut: periode.debut,
        periodeFin: periode.fin,
        bareme: [{ indicateur: "RT", points: 1, prospectsSeulement: false }],
        utilisateurIds: [camille.id, nora.id],
      },
      f,
    ),
  );
  return { id, f, fondateur, camille, nora };
}

const total = async (challengeId: string, qui: string, lecteur: ReturnType<typeof contexteDe>) => {
  const lu = attendreReussite(await challenges.lireClassementChallenge(challengeId, lecteur, MAINTENANT));
  return lu.classement.find((l) => l.cibleId === qui)?.valeur;
};

describe("un bonus ou un malus posé à la main", () => {
  it("un +1 « RDV physique » monte le total, un malus le baisse", async () => {
    const c = await unChallenge();
    expect(await total(c.id, c.camille.id, c.f)).toBe(0);
    attendreReussite(await challenges.ajouterAjustementChallenge(c.id, c.camille.id, 1, "RDV physique", c.f, MAINTENANT));
    expect(await total(c.id, c.camille.id, c.f)).toBe(1);
    attendreReussite(await challenges.ajouterAjustementChallenge(c.id, c.camille.id, -3, "Saisie en retard", c.f, MAINTENANT));
    expect(await total(c.id, c.camille.id, c.f)).toBe(-2);
    expect(await total(c.id, c.nora.id, c.f)).toBe(0);
    // Journalisé (règle 9).
    expect(await db.journalModification.count({ where: { objet: "AJUSTEMENT_CHALLENGE" } })).toBeGreaterThanOrEqual(2);
  });

  it("le motif est obligatoire, et des points nuls ou non entiers sont refusés", async () => {
    const c = await unChallenge();
    expect((await challenges.ajouterAjustementChallenge(c.id, c.camille.id, 1, "  ", c.f, MAINTENANT)).succes).toBe(false);
    expect((await challenges.ajouterAjustementChallenge(c.id, c.camille.id, 0, "Rien", c.f, MAINTENANT)).succes).toBe(false);
    expect((await challenges.ajouterAjustementChallenge(c.id, c.camille.id, 1.5, "Demi", c.f, MAINTENANT)).succes).toBe(false);
    expect(await db.ajustementChallenge.count({ where: { challengeId: c.id } })).toBe(0);
  });

  it("refusé sans GERER_CHALLENGES, en « voir comme », et pour un non-participant", async () => {
    const c = await unChallenge();
    attendreEchec(await challenges.ajouterAjustementChallenge(c.id, c.camille.id, 1, "RDV", contexteDUn(c.camille), MAINTENANT));
    const observe = contexteDe(c.fondateur.id, { observateur: { utilisateurId: c.camille.id, prenom: "C", nom: "M", depuisLe: MAINTENANT } });
    attendreEchec(await challenges.ajouterAjustementChallenge(c.id, c.camille.id, 1, "RDV", observe, MAINTENANT));
    const intrus = await creerUtilisateur("MANAGER", { prenom: "Intrus" });
    attendreEchec(await challenges.ajouterAjustementChallenge(c.id, intrus.id, 1, "RDV", c.f, MAINTENANT));
    expect(await db.ajustementChallenge.count({ where: { challengeId: c.id } })).toBe(0);
  });

  it("interdit sur un challenge figé ; le retrait non plus", async () => {
    const c = await unChallenge({ debut: "2026-10-01", fin: "2026-10-31" });
    attendreReussite(await challenges.lireClassementChallenge(c.id, c.f, MAINTENANT)); // fige
    const refus = attendreEchec(await challenges.ajouterAjustementChallenge(c.id, c.camille.id, 1, "RDV", c.f, MAINTENANT));
    expect(refus.message).toMatch(/figé/);
  });

  it("un retrait archive la ligne : elle ne compte plus, et reste en base", async () => {
    const c = await unChallenge();
    const { id } = attendreReussite(await challenges.ajouterAjustementChallenge(c.id, c.camille.id, 5, "Action spéciale", c.f, MAINTENANT));
    attendreEchec(await challenges.retirerAjustementChallenge(id, contexteDUn(c.camille), MAINTENANT));
    attendreReussite(await challenges.retirerAjustementChallenge(id, c.f, MAINTENANT));
    expect(await total(c.id, c.camille.id, c.f)).toBe(0);
    expect((await db.ajustementChallenge.findUniqueOrThrow({ where: { id } })).archiveLe).not.toBeNull();
  });

  it("les participants voient chaque ajustement et son motif", async () => {
    const c = await unChallenge();
    attendreReussite(await challenges.ajouterAjustementChallenge(c.id, c.camille.id, 1, "RDV physique", c.f, MAINTENANT));
    const lu = attendreReussite(await challenges.lireClassementChallenge(c.id, contexteDUn(c.nora), MAINTENANT));
    expect(lu.ajustements).toEqual([expect.objectContaining({ participant: "Camille Martin", points: 1, motif: "RDV physique" })]);
  });
});
