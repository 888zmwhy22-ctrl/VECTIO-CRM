/**
 * =============================================================================
 *  Évaluation des prestataires (lot « Qualité ISO 9001 », sous-lot Q3a)
 * =============================================================================
 *  Un freelance ou un porté est évalué à la fin de chaque mission et réévalué
 *  chaque année ; une grille modifiée est une nouvelle version, et une
 *  évaluation garde la sienne. Un salarié n'est pas un prestataire.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { evaluationsAttendues, RYTHMES_QUALITE_PAR_DEFAUT } from "@/lib/suivi";
import * as evaluations from "@/lib/services/evaluations-prestataires";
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

const MAINTENANT = new Date("2026-11-19T10:00:00");

async function prestataireEnFinDeMission(typeContrat = "FREELANCE") {
  const porteur = await creerUtilisateur("MANAGER");
  const compte = await creerCompte("Méridien Tech");
  const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: porteur.id });
  const candidat = await creerCandidatEnBase({ proprietaireId: porteur.id, statut: "DISPONIBLE", typeContrat });
  const mission = await creerMissionEnBase({
    candidatId: candidat.id,
    compteId: compte.id,
    besoinId: besoin.id,
    proprietaireId: porteur.id,
    statut: "TERMINEE",
  });
  await db.mission.update({
    where: { id: mission.id },
    data: { demarrageReelLe: new Date("2026-03-02T00:00:00"), finReelleLe: new Date("2026-11-06T00:00:00") },
  });
  return { porteur, candidat, mission };
}

async function notesCompletes(note = "4") {
  const grille = await evaluations.lireGrilleEnVigueur(MAINTENANT);
  return Object.fromEntries((grille?.criteres ?? []).map((critere) => [`note_${critere.id}`, note]));
}

describe("les évaluations attendues, sans base", () => {
  it("une fin de mission récente sans évaluation, et une réévaluation douze mois après la dernière", () => {
    const missions = [
      { id: "m1", statut: "TERMINEE", demarrageReelLe: new Date("2026-03-02"), finReelleLe: new Date("2026-11-06T00:00:00") },
      { id: "m2", statut: "EN_COURS", demarrageReelLe: new Date("2025-10-01T00:00:00"), finReelleLe: null },
    ];
    const attendues = evaluationsAttendues(missions, [], RYTHMES_QUALITE_PAR_DEFAUT, MAINTENANT);
    expect(attendues.map((a) => a.motif).sort()).toEqual(["ANNUELLE", "FIN_MISSION"]);
    expect(attendues.find((a) => a.motif === "ANNUELLE")?.enRetard).toBe(true);

    const apres = evaluationsAttendues(missions, [{ missionId: "m1", evalueeLe: new Date("2026-11-10") }], RYTHMES_QUALITE_PAR_DEFAUT, MAINTENANT);
    expect(apres.map((a) => a.motif)).toEqual(["ANNUELLE"]);
    expect(apres[0].enRetard).toBe(false);
  });

  it("le début du suivi qualité efface ce qui le précède : ni fin de mission d'avant, ni retard annuel ancien", () => {
    const missions = [
      { id: "m1", statut: "TERMINEE", demarrageReelLe: new Date("2026-03-02"), finReelleLe: new Date("2026-11-06T00:00:00") },
      { id: "m2", statut: "EN_COURS", demarrageReelLe: new Date("2025-10-01T00:00:00"), finReelleLe: null },
    ];
    const rythmes = { ...RYTHMES_QUALITE_PAR_DEFAUT, suiviAPartirDu: new Date("2026-11-15T00:00:00") };
    const attendues = evaluationsAttendues(missions, [], rythmes, MAINTENANT);
    expect(attendues.map((a) => a.motif)).toEqual(["ANNUELLE"]);
    expect(attendues[0]).toMatchObject({ dueLe: new Date("2027-11-15T00:00:00"), enRetard: false });
  });
});

describe("évaluer", () => {
  it("évalue un freelance en fin de mission, note chaque critère de la grille en vigueur, au journal", async () => {
    const { porteur, candidat, mission } = await prestataireEnFinDeMission();
    const { id } = attendreReussite(
      await evaluations.evaluerPrestataire(
        {
          candidatId: candidat.id,
          missionId: mission.id,
          motif: "FIN_MISSION",
          evalueeLe: "2026-11-18",
          conclusion: "RECONDUIRE",
          commentaire: "Très bon retour du client.",
          ...(await notesCompletes()),
        },
        contexteDUn(porteur),
        MAINTENANT,
      ),
    );
    const grille = await evaluations.lireGrilleEnVigueur(MAINTENANT);
    expect(await db.noteEvaluation.count({ where: { evaluationId: id } })).toBe(grille!.criteres.length);
    expect(await db.journalModification.count({ where: { objet: "EVALUATION_PRESTATAIRE", objetId: id } })).toBe(1);

    const fiche = attendreReussite(await evaluations.lireEvaluationsPrestataire(candidat.id, contexteDUn(porteur), MAINTENANT));
    expect(fiche.evaluations[0].moyenne).toBe(4);
    expect(fiche.attendues.filter((a) => a.motif === "FIN_MISSION")).toHaveLength(0);
  });

  it("refuse un critère sans note, un salarié, une fin de mission sur une mission en cours", async () => {
    const { porteur, candidat, mission } = await prestataireEnFinDeMission();
    const notes = await notesCompletes();
    const [premier] = Object.keys(notes);
    const incomplet = attendreEchec(
      await evaluations.evaluerPrestataire(
        { candidatId: candidat.id, missionId: mission.id, motif: "FIN_MISSION", evalueeLe: "2026-11-18", conclusion: "RECONDUIRE", ...notes, [premier]: "" },
        contexteDUn(porteur),
        MAINTENANT,
      ),
    );
    expect(incomplet.erreurs?.[premier]).toBeDefined();

    const salarie = await prestataireEnFinDeMission("SALARIE");
    expect(
      attendreEchec(
        await evaluations.evaluerPrestataire(
          { candidatId: salarie.candidat.id, motif: "ANNUELLE", evalueeLe: "2026-11-18", conclusion: "RECONDUIRE", ...notes },
          contexteDUn(salarie.porteur),
          MAINTENANT,
        ),
      ).message,
    ).toMatch(/bilan annuel/);

    await db.mission.update({ where: { id: mission.id }, data: { statut: "EN_COURS", finReelleLe: null } });
    expect(
      attendreEchec(
        await evaluations.evaluerPrestataire(
          { candidatId: candidat.id, missionId: mission.id, motif: "FIN_MISSION", evalueeLe: "2026-11-18", conclusion: "RECONDUIRE", ...notes },
          contexteDUn(porteur),
          MAINTENANT,
        ),
      ).message,
    ).toMatch(/attend la fin/);
  });

  it("un porté est un prestataire comme un freelance", async () => {
    const { porteur, candidat } = await prestataireEnFinDeMission("PORTAGE");
    const fiche = attendreReussite(await evaluations.lireEvaluationsPrestataire(candidat.id, contexteDUn(porteur), MAINTENANT));
    expect(fiche.estPrestataire).toBe(true);
    expect(fiche.attendues.map((a) => a.motif)).toContain("FIN_MISSION");
  });

  it("qui ne voit pas la mission lit l'évaluation sans le client ni le commentaire", async () => {
    const { porteur, candidat, mission } = await prestataireEnFinDeMission();
    attendreReussite(
      await evaluations.evaluerPrestataire(
        { candidatId: candidat.id, missionId: mission.id, motif: "FIN_MISSION", evalueeLe: "2026-11-18", conclusion: "SOUS_RESERVE", commentaire: "Méridien a signalé des retards.", ...(await notesCompletes("3")) },
        contexteDUn(porteur),
        MAINTENANT,
      ),
    );
    const etranger = await creerUtilisateur("MANAGER");
    const vu = attendreReussite(await evaluations.lireEvaluationsPrestataire(candidat.id, contexteDUn(etranger), MAINTENANT));
    expect(vu.evaluations[0].mission).toBe("MASQUEE");
    expect(vu.evaluations[0].commentaire).toBeNull();
    expect(vu.evaluations[0].conclusion).toBe("SOUS_RESERVE");
    expect(JSON.stringify(vu)).not.toContain("Méridien");
  });
});

describe("la grille versionnée", () => {
  it("une nouvelle version ne réécrit pas une évaluation passée ; seul qui pilote la qualité la publie", async () => {
    const { porteur, candidat, mission } = await prestataireEnFinDeMission();
    const avant = await evaluations.lireGrilleEnVigueur(MAINTENANT);
    const { id } = attendreReussite(
      await evaluations.evaluerPrestataire(
        { candidatId: candidat.id, missionId: mission.id, motif: "FIN_MISSION", evalueeLe: "2026-11-18", conclusion: "RECONDUIRE", ...(await notesCompletes()) },
        contexteDUn(porteur),
        MAINTENANT,
      ),
    );

    attendreEchec(await evaluations.publierGrilleEvaluation({ criteres: "Qualité\nDélais" }, contexteDUn(porteur), MAINTENANT));
    const fondateur = await creerUtilisateur("COSMIC_FOUNDER");
    attendreEchec(await evaluations.publierGrilleEvaluation({ criteres: "Un seul critère" }, contexteDUn(fondateur), MAINTENANT));
    const publiee = attendreReussite(
      await evaluations.publierGrilleEvaluation(
        { criteres: "Qualité du code : revue par le client\nAutonomie\nRespect des délais" },
        contexteDUn(fondateur),
        MAINTENANT,
      ),
    );
    expect(publiee.version).toBe(avant!.version + 1);
    const enVigueur = await evaluations.lireGrilleEnVigueur(MAINTENANT);
    expect(enVigueur?.criteres.map((c) => c.libelle)).toEqual(["Qualité du code", "Autonomie", "Respect des délais"]);
    expect(enVigueur?.criteres[0].aide).toBe("revue par le client");
    // L'évaluation faite avant garde sa grille.
    expect((await db.evaluationPrestataire.findUniqueOrThrow({ where: { id } })).grilleId).toBe(avant!.id);
  });
});

describe("Ma journée", () => {
  it("rappelle l'évaluation de fin de mission au porteur de la mission", async () => {
    const { porteur, candidat } = await prestataireEnFinDeMission();
    const relances = await evaluations.lireRelancesEvaluation(contexteDUn(porteur), MAINTENANT);
    expect(relances).toEqual([expect.objectContaining({ candidatId: candidat.id, quoi: "EVALUATION_FIN_MISSION" })]);
    const autre = await creerUtilisateur("MANAGER");
    expect(await evaluations.lireRelancesEvaluation(contexteDUn(autre), MAINTENANT)).toEqual([]);
  });
});
