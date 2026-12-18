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
import * as listes from "@/lib/services/listes";
import {
  enProduction,
  attendreEchec,
  attendreReussite,
  candidatPretPourEc1,
  contexteDe,
  contexteDUn,
  contexteDuCode,
  creerBesoinEnBase,
  creerCompte,
  creerContact,
  creerUtilisateur,
  joindreDocument,
  joindrePiecesDeVigilance,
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
        statut: "OUVERT",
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

  it("refuse sans contrat signé, et dit ce qui manque", async () => {
    const { mission, contexte } = await missionADemarrer();

    // Depuis la simplification, l'ordre de mission est un rappel ; le contrat
    // signé reste exigé au D+ (règle 63).
    const refus = attendreEchec(await missions.demarrerMission(mission.id, demarrage, contexte));

    expect(refus.message).toContain("le contrat signé");
    expect(refus.message).toContain("RH+");
  });

  it("refuse le D+ d'un candidat qui n'est pas en RH+ (règle de jonction)", async () => {
    const { mission, candidat, contexte } = await missionADemarrer();
    await joindreDocument(candidat.id, "ORDRE_MISSION", mission.id);

    // Règle éteinte (production) : allumée, le D+ fait lui-même le consultant.
    const refus = attendreEchec(
      await enProduction(() => missions.demarrerMission(mission.id, demarrage, contexte)),
    );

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
    // Lot 11b : un sous-traitant fournit ses pièces de vigilance.
    await joindrePiecesDeVigilance(candidat.id, mission.id);
    // Sa sélection se trace (ISO 9001) : un EC1 « go », comme pour un salarié.
    await db.entretien.create({
      data: { candidatId: candidat.id, niveau: 1, dateEntretien: new Date("2026-10-01T10:00:00"), compteRendu: "Bien", avis: "GO" },
    });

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
  // Le contrat signé est exigé au D+ (décision 1 de la simplification).
  await joindreDocument(situation.candidat.id, "CONTRAT");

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

  it("fait passer le besoin en D+", async () => {
    const { besoin } = await missionDemarree();

    const relu = await db.besoin.findUniqueOrThrow({ where: { id: besoin.id } });
    expect(relu.statut).toBe("D_PLUS");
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

    // Sans tri, l'ordre des lignes n'est pas garanti : on cherche la valeur
    // parmi les changements du besoin plutôt que de lire « la dernière ».
    expect(surLeBesoin.map((ligne) => ligne.nouvelleValeur)).toContain("D_PLUS");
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

    // Lot 11b : la première mission est encore en cours — c'est un conflit,
    // que qui suit le candidat confirme lui-même.
    attendreReussite(
      await missions.demarrerMission(
        mission2.id,
        { demarrageReelLe: "2028-01-04", confirmerMalgreConflit: true },
        contexte,
      ),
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

  it("rouvre le besoin, et le remet en « Shooté »", async () => {
    const { mission, besoin, contexte } = await missionADemarrer();

    attendreReussite(
      await missions.annulerMission(mission.id, { motifAnnulation: "PROJET_GELE" }, contexte),
    );

    const relu = await db.besoin.findUniqueOrThrow({ where: { id: besoin.id } });
    // Des profils ONT été présentés : repartir d'« Ouvert » fausserait
    // l'entonnoir et le délai moyen de staffing.
    expect(relu.statut).toBe("SHOOTE");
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

// -----------------------------------------------------------------------------
//  Le D+ OUVRE le compte (lot 9b)
// -----------------------------------------------------------------------------
//
//  Quatre conséquences de plus, dans la MÊME transaction : le compte est
//  attribué à qui a fait le D+, lui et tous ses contacts quittent les listes
//  de prospection, l'ouverture est consignée — une seule fois par compte,
//  garanti par la base — et c'est elle que l'annonce diffusera.
//

/** Une mission prête à démarrer, chez un compte encore prospect. */
async function pretPourLeDPlus() {
  const situation = await missionADemarrer({ dureeMois: 12 });
  await db.candidat.update({ where: { id: situation.candidat.id }, data: { etape: "RH_PLUS" } });
  await joindreDocument(situation.candidat.id, "ORDRE_MISSION", situation.mission.id);
  // Le contrat signé est exigé au D+ (décision 1 de la simplification).
  await joindreDocument(situation.candidat.id, "CONTRAT");
  return situation;
}

/** Une SECONDE mission prête à démarrer chez le même compte, portée par un autre. */
async function secondeMissionChez(
  compteId: string,
  autre: { id: string; code: string },
) {
  const [candidat, besoin] = await Promise.all([
    candidatPretPourEc1(),
    creerBesoinEnBase({ compteId, proprietaireId: autre.id, statut: "SHOOTE" }),
  ]);
  const contexte = contexteDUn(autre);
  const positionnement = attendreReussite(
    await positionnements.positionnerCandidat(
      { besoinId: besoin.id, candidatId: candidat.id },
      contexte,
    ),
  );
  attendreReussite(
    await positionnements.changerEtapePositionnement(positionnement.id, rPlus, contexte),
  );
  const mission = await db.mission.findUniqueOrThrow({
    where: { positionnementId: positionnement.id },
  });
  await db.candidat.update({ where: { id: candidat.id }, data: { etape: "RH_PLUS" } });
  await joindreDocument(candidat.id, "ORDRE_MISSION", mission.id);
  // Le contrat signé est exigé au D+ (décision 1 de la simplification).
  await joindreDocument(candidat.id, "CONTRAT");
  return { mission, contexte };
}

describe("le D+ ouvre le compte", () => {
  it("le passe client, l'attribue à qui a fait le D+, et consigne l'ouverture", async () => {
    const { mission, compte, porteur, contexte } = await pretPourLeDPlus();

    attendreReussite(
      await missions.demarrerMission(mission.id, { demarrageReelLe: "2026-12-07" }, contexte),
    );

    const relu = await db.compte.findUniqueOrThrow({ where: { id: compte.id } });
    expect(relu.statut).toBe("CLIENT");
    // « Un compte client attribué est un compte ouvert à travailler », et
    // celui qui l'a ouvert est celui qui le connaît.
    expect(relu.proprietaireId).toBe(porteur.id);

    const ouverture = await db.ouvertureDeCompte.findUniqueOrThrow({
      where: { compteId: compte.id },
    });
    expect(ouverture.ouvertParId).toBe(porteur.id);
    expect(ouverture.missionId).toBe(mission.id);
  });

  it("journalise le passage en client ET le changement de porteur", async () => {
    const { mission, compte, porteur, contexte } = await pretPourLeDPlus();

    attendreReussite(
      await missions.demarrerMission(mission.id, { demarrageReelLe: "2026-12-07" }, contexte),
    );

    // Aucun de ces deux changements n'a été saisi par personne : ils doivent
    // d'autant plus figurer au journal, sinon nul ne comprendrait d'où ils
    // viennent (règle 9).
    const traces = await db.journalModification.findMany({
      where: { objet: "COMPTE", objetId: compte.id },
      select: { champ: true, nouvelleValeur: true },
    });
    const parChamp = new Map(traces.map((trace) => [trace.champ, trace.nouvelleValeur]));
    expect(parChamp.get("statut")).toBe("CLIENT");
    expect(parChamp.get("proprietaireId")).toBe(porteur.id);
  });

  it("sort TOUS ses contacts des listes, périmètre non compris", async () => {
    const { mission, compte, porteur, contexte } = await pretPourLeDPlus();
    const [liste, etranger] = await Promise.all([
      db.liste.create({ data: { nom: `Campagne-${Date.now()}` } }),
      creerUtilisateur("MANAGER", { prenom: "Victor" }),
    ]);
    const [sien, ailleurs] = await Promise.all([
      creerContact({ nom: "Sien", compteId: compte.id, proprietaireId: porteur.id }),
      creerContact({ nom: "Ailleurs", compteId: compte.id, proprietaireId: etranger.id }),
    ]);
    await db.contactDansListe.createMany({
      data: [
        { contactId: sien.id, listeId: liste.id },
        { contactId: ailleurs.id, listeId: liste.id },
      ],
    });

    attendreReussite(
      await missions.demarrerMission(mission.id, { demarrageReelLe: "2026-12-07" }, contexte),
    );

    // Filtrer par périmètre laisserait dans la liste les interlocuteurs suivis
    // par une autre équipe, qui recevraient la campagne suivante. Une règle de
    // démarchage n'est pas une information commerciale, elle ne se cloisonne
    // pas (même raisonnement que l'opposition RGPD, règle 17).
    expect(await db.contactDansListe.count({ where: { listeId: liste.id } })).toBe(0);
  });

  it("ne touche pas aux listes des autres comptes", async () => {
    const { mission, porteur, contexte } = await pretPourLeDPlus();
    const [liste, voisin] = await Promise.all([
      db.liste.create({ data: { nom: `Campagne-${Date.now()}` } }),
      creerCompte(`Voisin-${Date.now()}`),
    ]);
    const contactVoisin = await creerContact({
      nom: "Voisin",
      compteId: voisin.id,
      proprietaireId: porteur.id,
    });
    await db.contactDansListe.create({
      data: { contactId: contactVoisin.id, listeId: liste.id },
    });

    attendreReussite(
      await missions.demarrerMission(mission.id, { demarrageReelLe: "2026-12-07" }, contexte),
    );

    expect(await db.contactDansListe.count({ where: { listeId: liste.id } })).toBe(1);
  });

  // 18/12/2026 (règle 80) : à la main, « client » est une case de la porte.
  it("ensuite, la case « clients » les tient hors d'une liste ; décochée, ils entrent", async () => {
    const { mission, compte, porteur, contexte } = await pretPourLeDPlus();
    const [liste, contact] = await Promise.all([
      // Créée PAR le porteur : sans cela c'est le contrôle des droits qui
      // refuse, avant la règle de prospection, et le test vérifierait autre
      // chose que ce qu'il annonce.
      db.liste.create({ data: { nom: `Campagne-${Date.now()}`, creeParId: porteur.id } }),
      creerContact({ nom: "Revenu", compteId: compte.id, proprietaireId: porteur.id }),
    ]);

    attendreReussite(
      await missions.demarrerMission(mission.id, { demarrageReelLe: "2026-12-07" }, contexte),
    );

    const echec = attendreEchec(
      await listes.basculerContactDansListe(
        { contactId: contact.id, listeId: liste.id, present: true, filtres: { exclureClients: true, exclureRdvAVenir: false, exclureAppelesRecemment: false, exclureReservesCollegue: true } },
        contexte,
      ),
    );

    expect(echec.message).toMatch(/^Client/);
    expect(await db.contactDansListe.count({ where: { listeId: liste.id } })).toBe(0);
    attendreReussite(await listes.basculerContactDansListe({ contactId: contact.id, listeId: liste.id, present: true }, contexte));
    expect(await db.contactDansListe.count({ where: { listeId: liste.id } })).toBe(1);
  });

  it("n'ouvre le compte qu'UNE fois, même au second D+", async () => {
    const premier = await pretPourLeDPlus();
    attendreReussite(
      await missions.demarrerMission(
        premier.mission.id,
        { demarrageReelLe: "2026-12-07" },
        premier.contexte,
      ),
    );

    const autre = await creerUtilisateur("MANAGER", { prenom: "Sofia" });
    const seconde = await secondeMissionChez(premier.compte.id, autre);
    attendreReussite(
      await missions.demarrerMission(
        seconde.mission.id,
        { demarrageReelLe: "2026-12-08" },
        seconde.contexte,
      ),
    );

    // L'IDEMPOTENCE VIENT DE LA BASE (`compteId` unique) : l'annonce ne peut
    // pas partir deux fois. Et le compte ne change pas de main au second D+ —
    // il appartient à qui l'a OUVERT.
    const ouvertures = await db.ouvertureDeCompte.findMany({
      where: { compteId: premier.compte.id },
    });
    expect(ouvertures).toHaveLength(1);
    expect(ouvertures[0].ouvertParId).toBe(premier.porteur.id);

    const relu = await db.compte.findUniqueOrThrow({ where: { id: premier.compte.id } });
    expect(relu.proprietaireId).toBe(premier.porteur.id);
  });
});
