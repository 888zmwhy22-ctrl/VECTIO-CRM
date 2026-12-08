/**
 * =============================================================================
 *  Missions — le modèle, la marge et le cloisonnement
 * =============================================================================
 *  Ce que ce fichier NE teste pas : la naissance d'une mission au R+, son
 *  passage « En cours » au D+, son annulation. Ces règles de cycle de vie
 *  arrivent à l'étape suivante du lot 5, et auront leurs propres tests. Ici,
 *  on vérifie le modèle lui-même : ce qu'il sait calculer, ce qu'il refuse, et
 *  qui a le droit de le voir.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  calculerMarge,
  cumulerMarges,
  estActive,
  finQuiFaitFoi,
  joursAvant,
  joursEntre,
  reculerDe,
} from "@/lib/missions";
import * as missions from "@/lib/services/missions";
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

// -----------------------------------------------------------------------------
//  La marge : des fonctions pures, testées sans base
// -----------------------------------------------------------------------------

describe("calcul de la marge", () => {
  it("soustrait le coût journalier du TJM vendu", () => {
    expect(calculerMarge({ tjmVendu: 600, coutJournalier: 420 })).toEqual({
      parJour: 180,
      pourcent: 30,
      coutInconnu: false,
    });
  });

  it("distingue un coût INCONNU d'une marge NULLE", () => {
    // Les deux situations n'appellent pas la même réaction : l'une se règle
    // par une saisie, l'autre par une négociation. Les confondre afficherait
    // une marge de zéro là où personne n'a encore rien dit.
    const inconnu = calculerMarge({ tjmVendu: 600, coutJournalier: null });
    const nulle = calculerMarge({ tjmVendu: 600, coutJournalier: 600 });

    expect(inconnu).toEqual({ parJour: null, pourcent: null, coutInconnu: true });
    expect(nulle).toEqual({ parJour: 0, pourcent: 0, coutInconnu: false });
  });

  it("laisse une marge négative négative", () => {
    // Cela arrive — un consultant coûteux placé pour garder un client — et
    // c'est précisément ce qu'un tableau de bord doit montrer.
    expect(calculerMarge({ tjmVendu: 400, coutJournalier: 520 }).parJour).toBe(-120);
  });

  it("ne divise pas par un TJM vendu nul", () => {
    expect(calculerMarge({ tjmVendu: 0, coutJournalier: 0 }).pourcent).toBeNull();
  });

  it("cumule en comptant à part les missions au coût inconnu", () => {
    const total = cumulerMarges([
      { tjmVendu: 600, coutJournalier: 400 },
      { tjmVendu: 500, coutJournalier: 350 },
      { tjmVendu: 700, coutJournalier: null },
    ]);

    // 1 800 € vendus par jour, 350 € de marge sur les deux missions chiffrées,
    // et une troisième signalée plutôt que comptée à zéro.
    expect(total).toEqual({ tjmVendu: 1800, marge: 350, sansCout: 1 });
  });

  it("sait quels statuts comptent encore", () => {
    expect(["A_DEMARRER", "EN_COURS"].every(estActive)).toBe(true);
    expect(["TERMINEE", "ANNULEE_AVANT_DEMARRAGE"].some(estActive)).toBe(false);
  });
});

describe("compter des jours : ni l'heure ni la saison ne doivent compter", () => {
  // Deux défauts trouvés en vrai, à trois jours d'intervalle, par la suite de
  // tests lancée à des heures différentes. Les deux venaient de la même
  // facilité : soustraire deux dates et diviser par 24 heures.

  it("le même écart donne le même nombre de jours, du matin au soir", () => {
    const fin = new Date(2026, 10, 30);
    const matin = new Date(2026, 9, 21, 8, 30);
    const soir = new Date(2026, 9, 21, 23, 45);

    // Sans quoi un intercontrat annonçait 20 jours le matin et 21 le soir.
    expect(joursAvant(fin, matin)).toBe(joursAvant(fin, soir));
  });

  it("un jour de 25 heures ne crée pas un jour de plus", () => {
    // Le dernier dimanche d'octobre, la France repasse à l'heure d'hiver :
    // ce dimanche-là dure 25 heures. En millisecondes divisées par 24 h,
    // « dans 40 jours » en annonçait 41 dès que l'intervalle l'enjambait.
    const depart = new Date(2026, 9, 22);
    const arrivee = new Date(2026, 11, 1);

    expect(joursEntre(depart, arrivee)).toBe(40);
  });

  it("un jour de 23 heures non plus", () => {
    // Le passage à l'heure d'été, le dernier dimanche de mars.
    expect(joursEntre(new Date(2026, 2, 25), new Date(2026, 3, 4))).toBe(10);
  });

  it("reculer de 90 jours garde l'heure, et le bon jour", () => {
    // LE DÉFAUT CORRIGÉ : `fin - 90 × 24 h` depuis le 1er juin tombait le
    // 2 mars à 23 heures, parce que le passage à l'heure d'été du 28 mars
    // raccourcit une journée de l'intervalle. L'alerte de renouvellement
    // était donc posée un jour trop tôt, à une heure que personne n'a
    // choisie.
    const fin = new Date(2027, 5, 1);
    const echeance = reculerDe(fin, 90);

    expect(echeance.getFullYear()).toBe(2027);
    expect(echeance.getMonth()).toBe(2);
    expect(echeance.getDate()).toBe(3);
    expect(echeance.getHours()).toBe(0);
    expect(joursEntre(echeance, fin)).toBe(90);
  });

  it("reculer enjambe aussi le passage à l'heure d'hiver", () => {
    // L'autre sens : la journée de 25 heures du dernier dimanche d'octobre
    // décalait l'échéance à 1 heure du matin.
    const fin = new Date(2026, 11, 15, 9, 0);
    const echeance = reculerDe(fin, 60);

    expect(echeance.getMonth()).toBe(9);
    expect(echeance.getDate()).toBe(16);
    expect(echeance.getHours()).toBe(9);
    expect(joursEntre(echeance, fin)).toBe(60);
  });

  it("reculer traverse les mois et les années sans compter faux", () => {
    expect(joursEntre(reculerDe(new Date(2028, 1, 29), 365), new Date(2028, 1, 29))).toBe(365);
    expect(reculerDe(new Date(2027, 0, 10), 30).getMonth()).toBe(11);
  });

  it("compte en jours de calendrier, pas en tranches de 24 heures", () => {
    // Une échéance à minuit, regardée à 23 h : c'est demain, pas dans 0 jour.
    expect(joursAvant(new Date(2026, 9, 22), new Date(2026, 9, 21, 23, 0))).toBe(1);
    // Et aujourd'hui, c'est aujourd'hui, à n'importe quelle heure.
    expect(joursAvant(new Date(2026, 9, 21), new Date(2026, 9, 21, 23, 0))).toBe(0);
  });

  it("une date passée donne un nombre négatif, pour dire le retard", () => {
    expect(joursAvant(new Date(2026, 9, 16), new Date(2026, 9, 21, 9, 0))).toBe(-5);
  });
});

describe("la date de fin qui fait foi", () => {
  const finDeMission = new Date("2027-06-30T00:00:00");

  it("est celle de la mission quand aucun avenant n'est signé", () => {
    expect(
      finQuiFaitFoi({
        finPrevueLe: finDeMission,
        renouvellements: [{ finPrevueLe: new Date("2028-06-30T00:00:00"), signeLe: null }],
      }),
    ).toEqual(finDeMission);
  });

  it("suit le dernier avenant SIGNÉ", () => {
    const prolongee = new Date("2028-06-30T00:00:00");

    expect(
      finQuiFaitFoi({
        finPrevueLe: finDeMission,
        renouvellements: [
          { finPrevueLe: new Date("2027-12-31T00:00:00"), signeLe: new Date("2027-05-02T00:00:00") },
          { finPrevueLe: prolongee, signeLe: new Date("2027-11-02T00:00:00") },
        ],
      }),
    ).toEqual(prolongee);
  });

  it("ne raccourcit jamais une mission", () => {
    // Un avenant corrigé à la baisse ne doit pas faire croire à une fin
    // imminente : on garde la date la plus lointaine.
    expect(
      finQuiFaitFoi({
        finPrevueLe: finDeMission,
        renouvellements: [
          { finPrevueLe: new Date("2027-01-31T00:00:00"), signeLe: new Date("2026-12-01T00:00:00") },
        ],
      }),
    ).toEqual(finDeMission);
  });
});

// -----------------------------------------------------------------------------
//  Le service : cloisonnement et règles d'écriture
// -----------------------------------------------------------------------------

/** Une mission portée par `porteur`, avec tout ce qu'elle exige. */
async function missionDe(porteur: { id: string }, surcharge: Record<string, unknown> = {}) {
  const compte = await creerCompte();
  const [candidat, besoin] = await Promise.all([
    creerCandidatEnBase({ statut: "CONSULTANT" }),
    creerBesoinEnBase({ compteId: compte.id, proprietaireId: porteur.id }),
  ]);
  const mission = await creerMissionEnBase({
    candidatId: candidat.id,
    compteId: compte.id,
    besoinId: besoin.id,
    proprietaireId: porteur.id,
    ...surcharge,
  });
  return { mission, compte, candidat, besoin };
}


describe("lecture : une mission est cloisonnée comme un besoin", () => {
  it("un ingénieur d'affaires ne voit pas la mission d'un collègue", async () => {
    const [moi, collegue] = await Promise.all([
      creerUtilisateur("MANAGER"),
      creerUtilisateur("MANAGER"),
    ]);
    await missionDe(collegue);

    const vues = await missions.listerMissions({ portee: "mistral" }, contexteDUn(moi));

    expect(vues).toEqual([]);
  });

  it("son responsable la voit", async () => {
    const responsable = await creerUtilisateur("RESPONSABLE");
    const collaborateur = await creerUtilisateur("MANAGER", { responsableId: responsable.id });
    await missionDe(collaborateur);

    const vues = await missions.listerMissions({ portee: "mistral" }, contexteDUn(responsable));

    expect(vues).toHaveLength(1);
  });

  it("le SERVICE refuse la fiche, pas seulement l'écran", async () => {
    const [moi, collegue] = await Promise.all([
      creerUtilisateur("MANAGER"),
      creerUtilisateur("MANAGER"),
    ]);
    const { mission } = await missionDe(collegue);

    const refus = attendreEchec(await missions.lireFicheMission(mission.id, contexteDUn(moi)));
    expect(refus.message).toContain("périmètre");

    // Même l'intitulé reste caché : « Hugo Lemoine chez Méridien » dirait déjà
    // quel consultant est placé chez quel client.
    attendreEchec(await missions.lireMission(mission.id, contexteDUn(moi)));
  });

  it("la liste porte la marge, calculée une seule fois — pour un Founder", async () => {
    const porteur = await creerUtilisateur("FOUNDER");
    await missionDe(porteur, { tjmVendu: 650, coutJournalier: 455 });

    const [vue] = await missions.listerMissions({ portee: "mistral" }, contexteDUn(porteur));

    expect(vue.marge).toEqual({ parJour: 195, pourcent: 30, coutInconnu: false });
    expect(vue.financeMasquee).toBe(false);
  });

  it("dans l'autre sens : un Business Manager garde le TJM vendu de sa mission, sans coût ni marge", async () => {
    const porteur = await creerUtilisateur("MANAGER");
    await missionDe(porteur, { tjmVendu: 650, coutJournalier: 455 });

    const [vue] = await missions.listerMissions({ portee: "mistral" }, contexteDUn(porteur));

    expect(vue.tjmVendu).toBe(650);
    expect(vue.coutJournalier).toBeNull();
    expect(vue.marge).toBeNull();
    expect(vue.chiffresMasques).toBe(false);
    expect(vue.financeMasquee).toBe(true);
  });

  it("la portée d'entité s'ajoute au périmètre, elle ne le remplace pas", async () => {
    const porteur = await creerUtilisateur("MANAGER");
    await missionDe(porteur, { entite: "consulting" });

    const [surMistral, surLeGroupe] = await Promise.all([
      missions.listerMissions({ portee: "mistral" }, contexteDUn(porteur)),
      missions.listerMissions({ portee: "groupe" }, contexteDUn(porteur)),
    ]);

    expect(surMistral).toEqual([]);
    expect(surLeGroupe).toHaveLength(1);
  });
});

describe("écriture : corriger une mission", () => {
  const correction = (compteId: string) => ({
    compteId,
    tjmVendu: 700,
    demarragePrevuLe: "2026-11-02",
    finPrevueLe: "2027-11-02",
  });

  it("enregistre la correction et la journalise", async () => {
    const porteur = await creerUtilisateur("MANAGER");
    const { mission, compte } = await missionDe(porteur);

    const modifiee = attendreReussite(
      await missions.modifierMission(mission.id, correction(compte.id), contexteDUn(porteur)),
    );

    expect(modifiee.tjmVendu).toBe(700);

    // Le TJM fait la marge : sa correction doit être attribuable.
    const lignes = await db.journalModification.findMany({
      where: { objet: "MISSION", objetId: mission.id, champ: "tjmVendu" },
    });
    expect(lignes).toHaveLength(1);
    expect([lignes[0].ancienneValeur, lignes[0].nouvelleValeur]).toEqual(["600", "700"]);
  });

  it("refuse une correction hors périmètre", async () => {
    const [moi, collegue] = await Promise.all([
      creerUtilisateur("MANAGER"),
      creerUtilisateur("MANAGER"),
    ]);
    const { mission, compte } = await missionDe(collegue);

    const refus = attendreEchec(
      await missions.modifierMission(mission.id, correction(compte.id), contexteDUn(moi)),
    );
    expect(refus.message).toContain("périmètre");
  });

  it("refuse une fin antérieure au démarrage", async () => {
    const porteur = await creerUtilisateur("MANAGER");
    const { mission, compte } = await missionDe(porteur);

    const refus = attendreEchec(
      await missions.modifierMission(
        mission.id,
        { ...correction(compte.id), finPrevueLe: "2026-01-02" },
        contexteDUn(porteur),
      ),
    );
    expect(refus.erreurs?.finPrevueLe).toBeDefined();
  });

  it("exige un TJM vendu", async () => {
    const porteur = await creerUtilisateur("MANAGER");
    const { mission, compte } = await missionDe(porteur);

    const refus = attendreEchec(
      await missions.modifierMission(
        mission.id,
        { compteId: compte.id, demarragePrevuLe: "2026-11-02" },
        contexteDUn(porteur),
      ),
    );
    expect(refus.erreurs?.tjmVendu).toBeDefined();
  });

  it("garde l'entité porteuse quand elle n'est pas précisée", async () => {
    const porteur = await creerUtilisateur("MANAGER");
    const { mission, compte } = await missionDe(porteur, { entite: "consulting" });

    // Entrée MINIMALE, comme l'enverra l'API : l'entité est ABSENTE, pas vide.
    const modifiee = attendreReussite(
      await missions.modifierMission(mission.id, correction(compte.id), contexteDUn(porteur)),
    );

    expect(modifiee.entite).toBe("consulting");
  });

  it("refuse de corriger une mission archivée", async () => {
    const porteur = await creerUtilisateur("MANAGER");
    const { mission, compte } = await missionDe(porteur);
    attendreReussite(await missions.archiverMission(mission.id, contexteDUn(porteur)));

    const refus = attendreEchec(
      await missions.modifierMission(mission.id, correction(compte.id), contexteDUn(porteur)),
    );
    expect(refus.message).toContain("archivée");
  });

  it("archive et restaure sans rien supprimer", async () => {
    const porteur = await creerUtilisateur("MANAGER");
    const { mission } = await missionDe(porteur);

    attendreReussite(await missions.archiverMission(mission.id, contexteDUn(porteur)));
    expect(await missions.listerMissions({ portee: "mistral" }, contexteDUn(porteur))).toEqual([]);

    attendreReussite(await missions.restaurerMission(mission.id, contexteDUn(porteur)));
    expect(await missions.listerMissions({ portee: "mistral" }, contexteDUn(porteur))).toHaveLength(1);
  });
});

describe("renouvellements : l'historique des avenants", () => {
  const avenant = {
    prendEffetLe: "2027-11-03",
    finPrevueLe: "2028-11-02",
    tjmVendu: 680,
    signeLe: "2027-09-15",
  };

  it("s'empile sans écraser la date de fin de la mission", async () => {
    const porteur = await creerUtilisateur("MANAGER");
    const { mission } = await missionDe(porteur);

    attendreReussite(
      await missions.ajouterRenouvellement(mission.id, avenant, contexteDUn(porteur)),
    );

    const fiche = attendreReussite(await missions.lireFicheMission(mission.id, contexteDUn(porteur)));

    // La mission garde SA date : l'historique des prolongations est une
    // information en soi, qu'une date écrasée effacerait.
    expect(fiche.finPrevueLe).toEqual(new Date("2027-11-02T00:00:00"));
    // Mais la date qui fait foi, elle, suit l'avenant signé.
    expect(fiche.finQuiFaitFoi).toEqual(new Date("2028-11-02T00:00:00"));
    expect(fiche.renouvellements).toHaveLength(1);
  });

  it("un avenant NON signé ne fait pas taire l'échéance", async () => {
    const porteur = await creerUtilisateur("MANAGER");
    const { mission } = await missionDe(porteur);

    attendreReussite(
      await missions.ajouterRenouvellement(
        mission.id,
        { ...avenant, signeLe: "" },
        contexteDUn(porteur),
      ),
    );

    const fiche = attendreReussite(await missions.lireFicheMission(mission.id, contexteDUn(porteur)));

    // L'alerte de fin sert justement à déclencher la négociation : la taire
    // sur une promesse la supprimerait au moment où elle est utile.
    expect(fiche.finQuiFaitFoi).toEqual(new Date("2027-11-02T00:00:00"));
  });

  it("refuse une fin antérieure à la prise d'effet", async () => {
    const porteur = await creerUtilisateur("MANAGER");
    const { mission } = await missionDe(porteur);

    const refus = attendreEchec(
      await missions.ajouterRenouvellement(
        mission.id,
        { ...avenant, finPrevueLe: "2027-01-02" },
        contexteDUn(porteur),
      ),
    );
    expect(refus.erreurs?.finPrevueLe).toBeDefined();
  });

  it("refuse un avenant sur une mission qui n'a pas démarré", async () => {
    const porteur = await creerUtilisateur("MANAGER");
    const { mission } = await missionDe(porteur, { statut: "A_DEMARRER" });

    const refus = attendreEchec(
      await missions.ajouterRenouvellement(mission.id, avenant, contexteDUn(porteur)),
    );
    expect(refus.message).toContain("en cours");
  });

  it("refuse un avenant hors périmètre", async () => {
    const [moi, collegue] = await Promise.all([
      creerUtilisateur("MANAGER"),
      creerUtilisateur("MANAGER"),
    ]);
    const { mission } = await missionDe(collegue);

    const refus = attendreEchec(
      await missions.ajouterRenouvellement(mission.id, avenant, contexteDUn(moi)),
    );
    expect(refus.message).toContain("périmètre");
  });

  it("suit les droits de sa mission, et se journalise", async () => {
    const responsable = await creerUtilisateur("RESPONSABLE");
    const collaborateur = await creerUtilisateur("MANAGER", { responsableId: responsable.id });
    const { mission } = await missionDe(collaborateur);

    const cree = attendreReussite(
      await missions.ajouterRenouvellement(mission.id, avenant, contexteDUn(responsable)),
    );

    const lignes = await db.journalModification.findMany({
      where: { objet: "RENOUVELLEMENT", objetId: cree.id },
    });
    expect(lignes).toHaveLength(1);
    expect(lignes[0].action).toBe("CREATION");

    // Et le responsable peut aussi le corriger.
    attendreReussite(
      await missions.modifierRenouvellement(
        cree.id,
        { ...avenant, tjmVendu: 700 },
        contexteDUn(responsable),
      ),
    );
  });

  it("s'archive sans disparaître de l'historique", async () => {
    const porteur = await creerUtilisateur("MANAGER");
    const { mission } = await missionDe(porteur);
    const cree = attendreReussite(
      await missions.ajouterRenouvellement(mission.id, avenant, contexteDUn(porteur)),
    );

    attendreReussite(await missions.archiverRenouvellement(cree.id, contexteDUn(porteur)));

    const fiche = attendreReussite(await missions.lireFicheMission(mission.id, contexteDUn(porteur)));
    expect(fiche.renouvellements).toEqual([]);
    // Rien n'est supprimé : la ligne existe toujours en base.
    expect(await db.renouvellement.count()).toBe(1);
  });
});
