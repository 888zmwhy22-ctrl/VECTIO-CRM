/**
 * =============================================================================
 *  Les alertes du placement
 * =============================================================================
 *  LA CONTRAINTE QUI FAÇONNE TOUT CE FICHIER : la règle 16 interdit toute
 *  tâche planifiée. Les alertes de renouvellement naissent donc d'une ACTION
 *  HUMAINE — le D+, une correction de dates, un avenant — et le reste se
 *  calcule à l'affichage.
 *
 *  Ce qui est vérifié ici : les trois tâches sont bien posées au D+, elles ne
 *  se dupliquent JAMAIS quand la fin bouge, elles disparaissent quand la
 *  mission se clôt, et les alertes calculées voient ce qu'elles doivent voir.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { demarrageEnRetard, joursAvant, joursEntre, PALIERS_ALERTE_FIN } from "@/lib/missions";
import * as alertes from "@/lib/services/alertes";
import * as missions from "@/lib/services/missions";
import {
  attendreReussite,
  candidatPretPourEc1,
  contexteDUn,
  creerBesoinEnBase,
  creerCompte,
  creerUtilisateur,
  joindreDocument,
  jourLocal,
} from "../outils";

const LE = (texte: string) => new Date(`${texte}T00:00:00`);

/** Dans N jours à partir d'aujourd'hui, à minuit. */
function dans(jours: number): Date {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + jours);
  return date;
}


// -----------------------------------------------------------------------------
//  Les règles pures
// -----------------------------------------------------------------------------

describe("les règles, sans base de données", () => {
  it("compte les jours restants avant une date", () => {
    expect(joursAvant(LE("2026-04-10"), LE("2026-01-10"))).toBe(90);
    expect(joursAvant(LE("2026-01-05"), LE("2026-01-10"))).toBe(-5);
  });

  it("repère une mission à démarrer dont la date est passée", () => {
    const base = { statut: "A_DEMARRER", demarrageReelLe: null };

    expect(demarrageEnRetard({ ...base, demarragePrevuLe: LE("2026-01-05") }, LE("2026-02-01"))).toBe(true);
    expect(demarrageEnRetard({ ...base, demarragePrevuLe: LE("2026-03-05") }, LE("2026-02-01"))).toBe(false);
  });

  it("ne crie pas au retard sur une mission déjà démarrée", () => {
    expect(
      demarrageEnRetard(
        { statut: "EN_COURS", demarragePrevuLe: LE("2026-01-05"), demarrageReelLe: LE("2026-01-07") },
        LE("2026-02-01"),
      ),
    ).toBe(false);
  });
});

// -----------------------------------------------------------------------------
//  Les tâches de renouvellement
// -----------------------------------------------------------------------------

/** Amène une mission jusqu'au D+, avec la fin voulue. */
async function missionDemarree(finDansNJours: number) {
  const porteur = await creerUtilisateur("MANAGER");
  const contexte = contexteDUn(porteur);
  const compte = await creerCompte();
  const [candidat, besoin] = await Promise.all([
    candidatPretPourEc1(),
    creerBesoinEnBase({ compteId: compte.id, proprietaireId: porteur.id }),
  ]);

  const mission = await db.mission.create({
    data: {
      candidatId: candidat.id,
      compteId: compte.id,
      besoinId: besoin.id,
      proprietaireId: porteur.id,
      tjmVendu: 600,
      coutJournalier: 400,
      demarragePrevuLe: dans(-1),
      finPrevueLe: dans(finDansNJours),
      statut: "A_DEMARRER",
    },
  });

  await db.candidat.update({ where: { id: candidat.id }, data: { etape: "RH_PLUS" } });
  await joindreDocument(candidat.id, "ORDRE_MISSION", mission.id);
  // Le contrat signé est exigé au D+ (décision 1 de la simplification).
  await joindreDocument(candidat.id, "CONTRAT");

  attendreReussite(
    await missions.demarrerMission(
      mission.id,
      { demarrageReelLe: jourLocal(new Date()) },
      contexte,
    ),
  );

  return { porteur, contexte, compte, candidat, besoin, mission };
}

const alertesDe = (missionId: string) =>
  db.tache.findMany({
    where: { missionId, alerteJours: { not: null } },
    orderBy: { alerteJours: "desc" },
  });

describe("les tâches de renouvellement naissent du D+", () => {
  it("pose les trois paliers, pour le porteur", async () => {
    const { mission, porteur } = await missionDemarree(400);

    const posees = await alertesDe(mission.id);

    expect(posees.map((tache) => tache.alerteJours)).toEqual([...PALIERS_ALERTE_FIN]);
    // Pour LE PORTEUR : c'est lui qui renégocie.
    expect(posees.every((tache) => tache.assigneAId === porteur.id)).toBe(true);
    expect(posees.every((tache) => tache.statut === "A_FAIRE")).toBe(true);
  });

  it("date chaque palier par rapport à la fin", async () => {
    const { mission } = await missionDemarree(400);

    const posees = await alertesDe(mission.id);
    const fin = dans(400);

    for (const tache of posees) {
      expect(joursAvant(tache.echeanceLe, fin)).toBe(-tache.alerteJours!);
    }
  });

  it("ne pose pas un palier déjà passé", async () => {
    // Une mission qui démarre à 45 jours de sa fin n'a pas besoin d'une
    // alerte « à 90 jours » datée d'hier, qui arriverait d'emblée en retard.
    const { mission } = await missionDemarree(45);

    const posees = await alertesDe(mission.id);

    expect(posees.map((tache) => tache.alerteJours)).toEqual([30]);
  });

  it("n'en pose aucune quand la fin est inconnue", async () => {
    const porteur = await creerUtilisateur("MANAGER");
    const compte = await creerCompte();
    const [candidat, besoin] = await Promise.all([
      candidatPretPourEc1(),
      creerBesoinEnBase({ compteId: compte.id, proprietaireId: porteur.id }),
    ]);
    const mission = await db.mission.create({
      data: {
        candidatId: candidat.id,
        compteId: compte.id,
        besoinId: besoin.id,
        proprietaireId: porteur.id,
        tjmVendu: 600,
        demarragePrevuLe: dans(-1),
        finPrevueLe: null,
        statut: "A_DEMARRER",
      },
    });
    await db.candidat.update({ where: { id: candidat.id }, data: { etape: "RH_PLUS" } });
    await joindreDocument(candidat.id, "ORDRE_MISSION", mission.id);
    // Le contrat signé est exigé au D+ (décision 1 de la simplification).
    await joindreDocument(candidat.id, "CONTRAT");

    attendreReussite(
      await missions.demarrerMission(
        mission.id,
        { demarrageReelLe: jourLocal(new Date()) },
        contexteDUn(porteur),
      ),
    );

    expect(await alertesDe(mission.id)).toEqual([]);
  });

  it("les journalise comme toute création", async () => {
    const { mission } = await missionDemarree(400);
    const posees = await alertesDe(mission.id);

    const traces = await db.journalModification.findMany({
      where: { objet: "TACHE", objetId: { in: posees.map((tache) => tache.id) } },
    });

    expect(traces).toHaveLength(3);
    expect(traces.every((ligne) => ligne.action === "CREATION")).toBe(true);
  });
});

describe("quand la fin bouge, les alertes suivent sans se dupliquer", () => {
  it("une correction de dates redate les alertes, elle n'en ajoute pas", async () => {
    const { mission, compte, contexte } = await missionDemarree(400);

    attendreReussite(
      await missions.modifierMission(
        mission.id,
        {
          compteId: compte.id,
          tjmVendu: 600,
          demarragePrevuLe: jourLocal(mission.demarragePrevuLe),
          finPrevueLe: jourLocal(dans(500)),
        },
        contexte,
      ),
    );

    const posees = await alertesDe(mission.id);

    // Sans idempotence, « À faire » se remplirait de doublons à chaque
    // correction de date.
    expect(posees).toHaveLength(3);
    const fin = dans(500);
    for (const tache of posees) {
      expect(joursAvant(tache.echeanceLe, fin)).toBe(-tache.alerteJours!);
    }
  });

  it("une fin qui enjambe le changement d'heure ne décale pas les alertes", async () => {
    const { mission, compte, contexte } = await missionDemarree(400);

    // Le 1er juin 2027 moins 90 jours, c'est le 3 mars — et le passage à
    // l'heure d'été du 28 mars tombe dans l'intervalle. Calculée en tranches
    // de 24 heures, l'échéance atterrissait le 2 mars à 23 heures : une
    // alerte posée un jour trop tôt, à une heure que personne n'a choisie.
    attendreReussite(
      await missions.modifierMission(
        mission.id,
        {
          compteId: compte.id,
          tjmVendu: 600,
          demarragePrevuLe: jourLocal(mission.demarragePrevuLe),
          finPrevueLe: "2027-06-01",
        },
        contexte,
      ),
    );

    const posees = await alertesDe(mission.id);
    const fin = LE("2027-06-01");
    const a90 = posees.find((tache) => tache.alerteJours === 90);

    expect(a90?.echeanceLe.getMonth()).toBe(2);
    expect(a90?.echeanceLe.getDate()).toBe(3);
    expect(a90?.echeanceLe.getHours()).toBe(0);
    for (const tache of posees) {
      expect(joursEntre(tache.echeanceLe, fin)).toBe(tache.alerteJours);
    }
  });

  it("un avenant SIGNÉ repousse les alertes", async () => {
    const { mission, contexte } = await missionDemarree(100);

    attendreReussite(
      await missions.ajouterRenouvellement(
        mission.id,
        {
          prendEffetLe: jourLocal(dans(100)),
          finPrevueLe: jourLocal(dans(500)),
          signeLe: jourLocal(new Date()),
        },
        contexte,
      ),
    );

    const posees = await alertesDe(mission.id);
    const fin = dans(500);

    expect(posees).toHaveLength(3);
    for (const tache of posees) {
      expect(joursAvant(tache.echeanceLe, fin)).toBe(-tache.alerteJours!);
    }
  });

  it("un avenant NON signé ne fait pas taire les alertes", async () => {
    const { mission, contexte } = await missionDemarree(100);
    const avant = await alertesDe(mission.id);

    attendreReussite(
      await missions.ajouterRenouvellement(
        mission.id,
        {
          prendEffetLe: jourLocal(dans(100)),
          finPrevueLe: jourLocal(dans(500)),
        },
        contexte,
      ),
    );

    const apres = await alertesDe(mission.id);

    // L'alerte sert à déclencher la négociation : la taire sur une promesse
    // la supprimerait au moment précis où elle est utile.
    expect(apres.map((tache) => tache.echeanceLe)).toEqual(avant.map((tache) => tache.echeanceLe));
  });

  it("un avenant signé APRÈS COUP repousse les alertes", async () => {
    // LE DÉFAUT QUE CE TEST EMPÊCHE DE REVENIR. La signature arrive presque
    // toujours après la saisie de l'avenant : on enregistre le renouvellement
    // en discussion, puis on le signe quinze jours plus tard. Seule la
    // CRÉATION redatait les alertes — signer ensuite repoussait la date
    // affichée sur la fiche en laissant les trois relances sur l'ancienne.
    const { mission, contexte } = await missionDemarree(100);

    const avenant = attendreReussite(
      await missions.ajouterRenouvellement(
        mission.id,
        { prendEffetLe: jourLocal(dans(100)), finPrevueLe: jourLocal(dans(500)) },
        contexte,
      ),
    );

    attendreReussite(
      await missions.modifierRenouvellement(
        avenant.id,
        {
          prendEffetLe: jourLocal(dans(100)),
          finPrevueLe: jourLocal(dans(500)),
          signeLe: jourLocal(new Date()),
        },
        contexte,
      ),
    );

    const posees = await alertesDe(mission.id);
    const fin = dans(500);

    expect(posees).toHaveLength(3);
    for (const tache of posees) {
      expect(joursAvant(tache.echeanceLe, fin)).toBe(-tache.alerteJours!);
    }
  });

  it("archiver un avenant signé ramène les alertes, le restaurer les repousse", async () => {
    const { mission, contexte } = await missionDemarree(100);

    const avenant = attendreReussite(
      await missions.ajouterRenouvellement(
        mission.id,
        {
          prendEffetLe: jourLocal(dans(100)),
          finPrevueLe: jourLocal(dans(500)),
          signeLe: jourLocal(new Date()),
        },
        contexte,
      ),
    );

    attendreReussite(await missions.archiverRenouvellement(avenant.id, contexte));

    // L'avenant ne compte plus : la fin qui fait foi redevient celle de la
    // mission, et les relances avec elle. Sans ce recalcul, elles resteraient
    // à quatre cents jours d'une échéance qui en est à cent.
    for (const tache of await alertesDe(mission.id)) {
      if (tache.archiveLe) continue;
      expect(joursAvant(tache.echeanceLe, dans(100))).toBe(-tache.alerteJours!);
    }

    attendreReussite(await missions.restaurerRenouvellement(avenant.id, contexte));

    const rendues = await alertesDe(mission.id);
    expect(rendues).toHaveLength(3);
    for (const tache of rendues) {
      expect(joursAvant(tache.echeanceLe, dans(500))).toBe(-tache.alerteJours!);
    }
  });

  it("terminer la mission archive les alertes restantes", async () => {
    const { mission, contexte } = await missionDemarree(400);

    attendreReussite(
      await missions.terminerMission(
        mission.id,
        // Après le démarrage : une mission ne peut pas finir le jour où elle
        // commence, et le service le refuse à juste titre.
        { finReelleLe: jourLocal(dans(10)), motifFin: "FIN_PROJET" },
        contexte,
      ),
    );

    const posees = await alertesDe(mission.id);

    // Archivées, pas supprimées (règle 8) : elles ont existé.
    expect(posees).toHaveLength(3);
    expect(posees.every((tache) => tache.archiveLe !== null)).toBe(true);
  });

  it("annuler la mission les archive aussi", async () => {
    const { mission, contexte } = await missionDemarree(400);
    // On repasse la mission « à démarrer » pour pouvoir l'annuler.
    await db.mission.update({ where: { id: mission.id }, data: { statut: "A_DEMARRER" } });

    attendreReussite(
      await missions.annulerMission(mission.id, { motifAnnulation: "PROJET_GELE" }, contexte),
    );

    const posees = await alertesDe(mission.id);
    expect(posees.every((tache) => tache.archiveLe !== null)).toBe(true);
  });
});

// -----------------------------------------------------------------------------
//  Les alertes calculées
// -----------------------------------------------------------------------------

describe("les alertes calculées à l'affichage", () => {
  it("signale une mission à démarrer dont la date est passée", async () => {
    const porteur = await creerUtilisateur("MANAGER");
    const compte = await creerCompte();
    const [candidat, besoin] = await Promise.all([
      candidatPretPourEc1(),
      creerBesoinEnBase({ compteId: compte.id, proprietaireId: porteur.id }),
    ]);
    await db.mission.create({
      data: {
        candidatId: candidat.id,
        compteId: compte.id,
        besoinId: besoin.id,
        proprietaireId: porteur.id,
        tjmVendu: 600,
        demarragePrevuLe: dans(-12),
        statut: "A_DEMARRER",
      },
    });

    const resultat = await alertes.lireAlertes({ portee: "mistral" }, contexteDUn(porteur));

    expect(resultat.demarragesEnRetard).toHaveLength(1);
    expect(resultat.demarragesEnRetard[0].joursDeRetard).toBe(12);
  });

  it("signale une fin proche, et sa date", async () => {
    const { contexte } = await missionDemarree(40);

    const resultat = await alertes.lireAlertes({ portee: "mistral" }, contexte);

    expect(resultat.finsProches).toHaveLength(1);
    expect(resultat.finsProches[0].joursRestants).toBe(40);
    expect(resultat.finsProches[0].depassee).toBe(false);
  });

  it("ne signale pas une fin encore lointaine", async () => {
    const { contexte } = await missionDemarree(400);

    const resultat = await alertes.lireAlertes({ portee: "mistral" }, contexte);

    expect(resultat.finsProches).toEqual([]);
  });

  it("signale une mission dont la fin est passée sans être close", async () => {
    const { mission, contexte } = await missionDemarree(40);
    await db.mission.update({ where: { id: mission.id }, data: { finPrevueLe: dans(-5) } });

    const resultat = await alertes.lireAlertes({ portee: "mistral" }, contexte);

    // À signaler, pas à masquer : quelqu'un doit la clore.
    expect(resultat.finsProches[0].depassee).toBe(true);
  });

  it("signale un consultant en intercontrat", async () => {
    const { mission, candidat, contexte } = await missionDemarree(40);
    await db.mission.update({
      where: { id: mission.id },
      data: { statut: "TERMINEE", finReelleLe: dans(-20) },
    });
    await db.candidat.update({ where: { id: candidat.id }, data: { statut: "CONSULTANT" } });

    const resultat = await alertes.lireAlertes({ portee: "mistral" }, contexte);

    expect(resultat.intercontrats).toHaveLength(1);
    expect(resultat.intercontrats[0].jours).toBe(20);
  });

  it("n'alerte personne sur les affaires d'une autre équipe", async () => {
    await missionDemarree(40);
    const etranger = await creerUtilisateur("MANAGER");

    const resultat = await alertes.lireAlertes({ portee: "mistral" }, contexteDUn(etranger));

    // Alerter sur une mission qu'on ne peut pas toucher ne sert à rien.
    expect(resultat.total).toBe(0);
  });
});
