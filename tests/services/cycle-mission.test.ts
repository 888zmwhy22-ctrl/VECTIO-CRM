/**
 * =============================================================================
 *  Le cycle de vie d'une mission
 * =============================================================================
 *  Besoin → RT → R+ → « À démarrer » → D+ → « En cours » → « Terminée »
 *                                └→ « Annulée avant démarrage »
 *
 *  (docs/VISION.md, section 3 bis.)
 *
 *  CE QUI EST VÉRIFIÉ ICI, et qui est le cœur du lot 5 : la mission naît
 *  toute seule au R+, SANS RESSAISIE ; le D+ exige l'ordre de mission et le
 *  RH+ ; et il change QUATRE fiches d'un coup — mission, besoin, candidat,
 *  compte — dont trois sont calculées et jamais saisies.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as missions from "@/lib/services/missions";
import * as positionnements from "@/lib/services/positionnements";
import {
  attendreEchec,
  attendreReussite,
  candidatPretPourEc1,
  contexteDe,
  contexteDUn,
  contexteDuCode,
  creerBesoinEnBase,
  creerCompte,
  creerUtilisateur,
  joindreDocument,
} from "../outils";

/**
 * Prépare un R+ possible : un besoin, un candidat présentable (CV joint), et
 * le positionnement au RT.
 */
async function situationAvantRPlus(options: { dureeMois?: number } = {}) {
  const porteur = await creerUtilisateur("MANAGER");
  const compte = await creerCompte("Méridien Tech");
  const [candidat, besoin] = await Promise.all([
    candidatPretPourEc1(),
    db.besoin.create({
      data: {
        titre: "Data Engineer senior",
        compteId: compte.id,
        proprietaireId: porteur.id,
        statut: "PROPOSITION",
        entite: "mistral",
        dureeMois: options.dureeMois,
      },
    }),
  ]);

  const contexte = contexteDe(porteur.id, { ...contexteDuCode("MANAGER") });
  const positionnement = attendreReussite(
    await positionnements.positionnerCandidat(
      { besoinId: besoin.id, candidatId: candidat.id },
      contexte,
    ),
  );

  return { porteur, contexte, compte, candidat, besoin, positionnement };
}

const rPlus = { etape: "R_PLUS", tjmVendu: 620, demarragePrevuLe: "2026-12-01" };

/** Amène la situation jusqu'à la mission « À démarrer ». */
async function missionADemarrer(options: { dureeMois?: number } = {}) {
  const situation = await situationAvantRPlus(options);
  attendreReussite(
    await positionnements.changerEtapePositionnement(
      situation.positionnement.id,
      rPlus,
      situation.contexte,
    ),
  );
  const mission = await db.mission.findUniqueOrThrow({
    where: { positionnementId: situation.positionnement.id },
  });
  return { ...situation, mission };
}

// -----------------------------------------------------------------------------
//  R+ : la mission naît
// -----------------------------------------------------------------------------

describe("le R+ crée la mission, sans aucune ressaisie", () => {
  it("reprend le client, le besoin, l'entité, le TJM et la date du R+", async () => {
    const { positionnement, besoin, compte, candidat, porteur } = await missionADemarrer();

    const mission = await db.mission.findUniqueOrThrow({
      where: { positionnementId: positionnement.id },
    });

    expect(mission.statut).toBe("A_DEMARRER");
    expect(mission.besoinId).toBe(besoin.id);
    expect(mission.compteId).toBe(compte.id);
    expect(mission.candidatId).toBe(candidat.id);
    expect(mission.entite).toBe("mistral");
    expect(mission.proprietaireId).toBe(porteur.id);
    expect(mission.tjmVendu).toBe(620);
    expect(mission.demarragePrevuLe).toEqual(new Date("2026-12-01T00:00:00"));
  });

  it("déduit une première fin prévue de la durée annoncée du besoin", async () => {
    // Sans fin prévue, aucune alerte de renouvellement ne se déclencherait.
    const { mission } = await missionADemarrer({ dureeMois: 12 });

    expect(mission.finPrevueLe).toEqual(new Date("2027-12-01T00:00:00"));
  });

  it("reste sans fin prévue si le besoin n'annonce aucune durée", async () => {
    const { mission } = await missionADemarrer();

    expect(mission.finPrevueLe).toBeNull();
  });

  it("journalise la création de la mission", async () => {
    const { mission } = await missionADemarrer();

    const lignes = await db.journalModification.findMany({
      where: { objet: "MISSION", objetId: mission.id },
    });
    expect(lignes.map((ligne) => ligne.action)).toEqual(["CREATION"]);
  });

  it("refuse le R+ sans TJM vendu ni date de démarrage, et ne crée rien", async () => {
    const situation = await situationAvantRPlus();

    const refus = attendreEchec(
      await positionnements.changerEtapePositionnement(
        situation.positionnement.id,
        { etape: "R_PLUS" },
        situation.contexte,
      ),
    );

    expect(refus.message).toContain("le TJM vendu");
    expect(await db.mission.count()).toBe(0);
  });

  it("un R+ repris après un retour en arrière ne crée pas une seconde mission", async () => {
    const { positionnement, contexte, mission } = await missionADemarrer();

    // Revenir au RT exige d'abord d'annuler la mission : c'est la règle, et
    // c'est elle qui empêche une mission orpheline.
    attendreReussite(
      await missions.annulerMission(
        mission.id,
        { motifAnnulation: "DESISTEMENT_CONSULTANT" },
        contexte,
      ),
    );
    attendreReussite(
      await positionnements.changerEtapePositionnement(positionnement.id, { etape: "RT" }, contexte),
    );
    attendreReussite(
      await positionnements.changerEtapePositionnement(positionnement.id, rPlus, contexte),
    );

    expect(await db.mission.count()).toBe(1);
  });

  it("refuse de quitter un R+ dont la mission est toujours vivante", async () => {
    const { positionnement, contexte } = await missionADemarrer();

    const refus = attendreEchec(
      await positionnements.changerEtapePositionnement(
        positionnement.id,
        { etape: "REFUSE", motifRefus: "TARIF" },
        contexte,
      ),
    );

    // Sans cette règle, on laisserait une mission « à démarrer » sur un besoin
    // que plus rien ne retient.
    expect(refus.message).toContain("Annulez-la d'abord");
  });
});

// -----------------------------------------------------------------------------
//  D+ : les conditions
// -----------------------------------------------------------------------------

describe("le D+ exige ses conditions", () => {
  const demarrage = { demarrageReelLe: "2026-12-01" };

  it("refuse sans ordre de mission ni RH+, et dit TOUT ce qui manque", async () => {
    const { mission, contexte } = await missionADemarrer();

    const refus = attendreEchec(await missions.demarrerMission(mission.id, demarrage, contexte));

    expect(refus.message).toContain("l'ordre de mission en pièce jointe");
    expect(refus.message).toContain("RH+");
  });

  it("refuse le D+ d'un candidat qui n'est pas en RH+ (règle de jonction)", async () => {
    const { mission, candidat, contexte } = await missionADemarrer();
    await joindreDocument(candidat.id, "ORDRE_MISSION", mission.id);

    const refus = attendreEchec(await missions.demarrerMission(mission.id, demarrage, contexte));

    expect(refus.message).toContain("pas de D+ sans RH+");
  });

  it("accepte un freelance dont le contrat signé est joint", async () => {
    const { mission, candidat, contexte } = await missionADemarrer();
    await db.candidat.update({
      where: { id: candidat.id },
      data: { typeContrat: "FREELANCE", etape: "PROPAL" },
    });
    await joindreDocument(candidat.id, "ORDRE_MISSION", mission.id);
    await joindreDocument(candidat.id, "CONTRAT");

    // Un freelance n'a pas de parcours RH interne : son contrat en tient lieu.
    const demarree = attendreReussite(
      await missions.demarrerMission(mission.id, demarrage, contexte),
    );
    expect(demarree.statut).toBe("EN_COURS");
  });

  it("refuse un ordre de mission rattaché à la mission d'un autre consultant", async () => {
    const { mission, contexte } = await missionADemarrer();
    const autre = await candidatPretPourEc1();

    // Le document part sur le bon candidat mais la mauvaise mission : sans
    // contrôle, il validerait un D+ qui ne doit pas l'être.
    const refus = attendreEchec(
      await (
        await import("@/lib/services/documents")
      ).deposerDocument(
        { candidatId: autre.id, type: "ORDRE_MISSION", missionId: mission.id },
        { nom: "om.pdf", tailleOctets: 4, contenu: new Uint8Array([0x25, 0x50, 0x44, 0x46]) },
        contexte,
      ),
    );
    expect(refus.message).toContain("un autre consultant");
  });
});

// -----------------------------------------------------------------------------
//  D+ : ce qu'il change
// -----------------------------------------------------------------------------

/** Amène jusqu'au D+ réalisé. */
async function missionDemarree() {
  const situation = await missionADemarrer({ dureeMois: 12 });
  await db.candidat.update({ where: { id: situation.candidat.id }, data: { etape: "RH_PLUS" } });
  await joindreDocument(situation.candidat.id, "ORDRE_MISSION", situation.mission.id);

  const demarree = attendreReussite(
    await missions.demarrerMission(
      situation.mission.id,
      { demarrageReelLe: "2026-12-07" },
      situation.contexte,
    ),
  );
  return { ...situation, mission: demarree };
}

describe("le D+ change quatre fiches d'un coup", () => {
  it("passe la mission « En cours » et date son démarrage réel", async () => {
    const { mission } = await missionDemarree();

    expect(mission.statut).toBe("EN_COURS");
    expect(mission.demarrageReelLe).toEqual(new Date("2026-12-07T00:00:00"));
  });

  it("fait passer le besoin à « Gagné »", async () => {
    const { besoin } = await missionDemarree();

    const relu = await db.besoin.findUniqueOrThrow({ where: { id: besoin.id } });
    expect(relu.statut).toBe("GAGNE");
  });

  it("fait du candidat un CONSULTANT, daté de son premier démarrage", async () => {
    const { candidat } = await missionDemarree();

    const relu = await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } });
    expect(relu.statut).toBe("CONSULTANT");
    expect(relu.consultantDepuisLe).toEqual(new Date("2026-12-07T00:00:00"));
  });

  it("fait du compte un CLIENT — calculé, jamais saisi", async () => {
    const { compte } = await missionDemarree();

    const relu = await db.compte.findUniqueOrThrow({ where: { id: compte.id } });
    expect(relu.statut).toBe("CLIENT");
  });

  it("journalise les trois changements automatiques", async () => {
    const { besoin, candidat, compte } = await missionDemarree();

    // Personne n'a saisi ces trois changements : sans trace, nul ne
    // comprendrait d'où ils viennent trois mois plus tard.
    const [surLeBesoin, surLeCandidat, surLeCompte] = await Promise.all([
      db.journalModification.findMany({ where: { objet: "BESOIN", objetId: besoin.id, champ: "statut" } }),
      db.journalModification.findMany({ where: { objet: "CANDIDAT", objetId: candidat.id, champ: "statut" } }),
      db.journalModification.findMany({ where: { objet: "COMPTE", objetId: compte.id, champ: "statut" } }),
    ]);

    expect(surLeBesoin[0]?.nouvelleValeur).toBe("GAGNE");
    expect(surLeCandidat[0]?.nouvelleValeur).toBe("CONSULTANT");
    expect(surLeCompte[0]?.nouvelleValeur).toBe("CLIENT");
  });

  it("ne réécrit pas l'ancienneté d'un consultant déjà en poste", async () => {
    const { candidat, compte, porteur, contexte } = await missionDemarree();

    // Deuxième mission, chez un autre client, plus tard.
    const besoin2 = await creerBesoinEnBase({
      compteId: (await creerCompte("Nova Retail")).id,
      proprietaireId: porteur.id,
    });
    const positionnement2 = attendreReussite(
      await positionnements.positionnerCandidat(
        { besoinId: besoin2.id, candidatId: candidat.id },
        contexte,
      ),
    );
    attendreReussite(
      await positionnements.changerEtapePositionnement(
        positionnement2.id,
        { ...rPlus, demarragePrevuLe: "2028-01-04" },
        contexte,
      ),
    );
    const mission2 = await db.mission.findUniqueOrThrow({
      where: { positionnementId: positionnement2.id },
    });
    await joindreDocument(candidat.id, "ORDRE_MISSION", mission2.id);

    attendreReussite(
      await missions.demarrerMission(mission2.id, { demarrageReelLe: "2028-01-04" }, contexte),
    );

    const relu = await db.candidat.findUniqueOrThrow({ where: { id: candidat.id } });
    // Son ancienneté date du PREMIER D+, et ne se réécrit jamais.
    expect(relu.consultantDepuisLe).toEqual(new Date("2026-12-07T00:00:00"));

    // Le premier client le reste, et le second le devient à son tour.
    const [premier, second] = await Promise.all([
      db.compte.findUniqueOrThrow({ where: { id: compte.id } }),
      db.compte.findUniqueOrThrow({ where: { id: mission2.compteId } }),
    ]);
    expect([premier.statut, second.statut]).toEqual(["CLIENT", "CLIENT"]);
  });

  it("refuse un second D+ sur la même mission", async () => {
    const { mission, contexte } = await missionDemarree();

    const refus = attendreEchec(
      await missions.demarrerMission(mission.id, { demarrageReelLe: "2027-01-04" }, contexte),
    );
    expect(refus.message).toContain("À démarrer");
  });

  it("refuse le D+ hors périmètre", async () => {
    const { mission } = await missionDemarree();
    const etranger = await creerUtilisateur("MANAGER");

    const refus = attendreEchec(
      await missions.demarrerMission(
        mission.id,
        { demarrageReelLe: "2027-01-04" },
        contexteDe(etranger.id, { ...contexteDuCode("MANAGER") }),
      ),
    );
    expect(refus.message).toContain("périmètre");
  });
});

// -----------------------------------------------------------------------------
//  Annulation et fin
// -----------------------------------------------------------------------------

describe("annulation avant démarrage", () => {
  it("exige un motif", async () => {
    const { mission, contexte } = await missionADemarrer();

    const refus = attendreEchec(await missions.annulerMission(mission.id, {}, contexte));
    expect(refus.erreurs?.motifAnnulation).toBeDefined();
  });

  it("rouvre le besoin, et le remet en « Proposition envoyée »", async () => {
    const { mission, besoin, contexte } = await missionADemarrer();
    await db.besoin.update({ where: { id: besoin.id }, data: { statut: "GAGNE" } });

    attendreReussite(
      await missions.annulerMission(mission.id, { motifAnnulation: "PROJET_GELE" }, contexte),
    );

    const relu = await db.besoin.findUniqueOrThrow({ where: { id: besoin.id } });
    // Des profils ONT été présentés : repartir d'« Ouvert » fausserait
    // l'entonnoir et le délai moyen de staffing.
    expect(relu.statut).toBe("PROPOSITION");
  });

  it("laisse le R+ en place : il a eu lieu", async () => {
    const { mission, positionnement, contexte } = await missionADemarrer();

    attendreReussite(
      await missions.annulerMission(mission.id, { motifAnnulation: "BUDGET_ANNULE" }, contexte),
    );

    const relu = await db.positionnement.findUniqueOrThrow({ where: { id: positionnement.id } });
    expect(relu.etape).toBe("R_PLUS");
    expect(relu.rPlusLe).not.toBeNull();
  });

  it("refuse d'annuler une mission qui a démarré", async () => {
    const { mission, contexte } = await missionDemarree();

    const refus = attendreEchec(
      await missions.annulerMission(mission.id, { motifAnnulation: "PROJET_GELE" }, contexte),
    );
    expect(refus.message).toContain("on la termine");
  });
});

describe("fin de mission", () => {
  const fin = { finReelleLe: "2027-11-30", motifFin: "FIN_PROJET" };

  it("exige un motif et une date", async () => {
    const { mission, contexte } = await missionDemarree();

    const refus = attendreEchec(await missions.terminerMission(mission.id, {}, contexte));
    expect(refus.erreurs?.motifFin).toBeDefined();
    expect(refus.erreurs?.finReelleLe).toBeDefined();
  });

  it("termine la mission avec son motif", async () => {
    const { mission, contexte } = await missionDemarree();

    const terminee = attendreReussite(await missions.terminerMission(mission.id, fin, contexte));

    expect(terminee.statut).toBe("TERMINEE");
    expect(terminee.motifFin).toBe("FIN_PROJET");
    expect(terminee.finReelleLe).toEqual(new Date("2027-11-30T00:00:00"));
  });

  it("refuse une fin antérieure au démarrage réel", async () => {
    const { mission, contexte } = await missionDemarree();

    const refus = attendreEchec(
      await missions.terminerMission(mission.id, { ...fin, finReelleLe: "2026-01-04" }, contexte),
    );
    expect(refus.erreurs?.finReelleLe).toBeDefined();
  });

  it("refuse de terminer une mission qui n'a jamais démarré", async () => {
    const { mission, contexte } = await missionADemarrer();

    const refus = attendreEchec(await missions.terminerMission(mission.id, fin, contexte));
    expect(refus.message).toContain("annulez-la plutôt");
  });

  it("laisse le compte client : il le reste", async () => {
    const { mission, compte, contexte } = await missionDemarree();

    attendreReussite(await missions.terminerMission(mission.id, fin, contexte));

    const relu = await db.compte.findUniqueOrThrow({ where: { id: compte.id } });
    expect(relu.statut).toBe("CLIENT");
  });
});
