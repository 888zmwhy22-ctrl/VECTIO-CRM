/**
 * =============================================================================
 *  Le pilotage — entonnoir, chiffres, et comparaisons
 * =============================================================================
 *  TROIS ÉCRANS, UN SEUL CALCUL. Ce que vérifient ces tests, c'est surtout
 *  que les filtres s'AJOUTENT au périmètre et ne l'élargissent jamais :
 *  demander le tableau d'un collègue hors de son équipe ne doit rien montrer,
 *  pas tout montrer.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { construireEntonnoir, pipelinePondere } from "@/lib/business";
import { PORTEE_GROUPE } from "@/lib/entite";
import * as pilotage from "@/lib/services/pilotage";
import {
  contexteDUn,
  creerAgenceEnBase,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerUtilisateur,
} from "../outils";


/** Il y a N jours, à midi — à l'abri des bascules de fuseau. */
function ilYA(jours: number): Date {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() - jours);
  return date;
}

function dans(jours: number): Date {
  return ilYA(-jours);
}

// -----------------------------------------------------------------------------
//  Les calculs purs
// -----------------------------------------------------------------------------

describe("construction de l'entonnoir", () => {
  it("calcule le taux entre deux marches consécutives", () => {
    const marches = construireEntonnoir({
      COLD_CALL: 100,
      P_PLUS: 25,
      RDV: 10,
      RT: 8,
      R_PLUS: 4,
      D_PLUS: 3,
    });

    expect(marches.map((marche) => marche.tauxDePassage)).toEqual([null, 25, 40, 80, 50, 75]);
  });

  it("ne divise pas par une marche vide", () => {
    const marches = construireEntonnoir({ COLD_CALL: 0, P_PLUS: 3 });

    // Un taux « infini » n'apprendrait rien : on n'affiche rien.
    expect(marches[1].tauxDePassage).toBeNull();
  });

  it("accepte un taux supérieur à 100 %", () => {
    // Un R+ de cette semaine peut venir d'un cold call du trimestre dernier :
    // ce n'est pas un suivi de cohorte, et ce n'est pas une anomalie.
    const marches = construireEntonnoir({ RT: 2, R_PLUS: 3 });

    expect(marches.find((marche) => marche.valeur === "R_PLUS")?.tauxDePassage).toBe(150);
  });

  it("compte zéro pour une marche absente", () => {
    const marches = construireEntonnoir({});

    expect(marches.every((marche) => marche.nombre === 0)).toBe(true);
  });
});

describe("pipeline pondéré", () => {
  it("pondère chaque besoin par la probabilité de son statut", () => {
    // Un besoin est UNIQUE : il pèse pour lui-même, sans nombre de postes.
    // Deux postes identiques font deux besoins, donc deux lignes ici.
    const total = pipelinePondere([
      { statut: "OUVERT", tjmMin: 500, tjmMax: 600 }, // 600 × 0,1 = 60
      { statut: "SHOOTE", tjmMin: 500, tjmMax: 600 }, // 600 × 0,25 = 150
      { statut: "SHOOTE", tjmMin: 500, tjmMax: 600 }, // le second poste, son jumeau
      { statut: "RT", tjmMin: 500, tjmMax: null }, // 500 × 0,5 = 250
      { statut: "R_PLUS", tjmMin: 500, tjmMax: 700 }, // 700 × 0,9 = 630
    ]);

    // Lot 10a : les probabilités de la maquette validée « RT & besoins ».
    expect(total).toBe(1240);
  });

  it("ignore les besoins qui ne sont plus dans le pipeline", () => {
    expect(
      pipelinePondere([
        { statut: "D_PLUS", tjmMin: 500, tjmMax: 600 },
        { statut: "PERDU", tjmMin: 500, tjmMax: 600 },
        { statut: "ANNULE", tjmMin: 500, tjmMax: 600 },
      ]),
    ).toBe(0);
  });
});

// -----------------------------------------------------------------------------
//  Le service
// -----------------------------------------------------------------------------

/** Une organisation à deux niveaux, avec de quoi remplir un entonnoir. */
async function organisation() {
  const responsable = await creerUtilisateur("RESPONSABLE", { prenom: "Rachid" });
  const [ia1, ia2] = await Promise.all([
    creerUtilisateur("MANAGER", { responsableId: responsable.id, prenom: "Inès" }),
    creerUtilisateur("MANAGER", { responsableId: responsable.id, prenom: "Clara" }),
  ]);
  const agence = await creerAgenceEnBase({ responsableId: responsable.id });
  await db.utilisateur.updateMany({
    where: { id: { in: [responsable.id, ia1.id, ia2.id] } },
    data: { agenceId: agence.id },
  });

  const compte = await creerCompte();
  return { responsable, ia1, ia2, agence, compte };
}

/** Une mission en cours portée par quelqu'un. */
async function missionEnCours(
  porteur: { id: string },
  compte: { id: string },
  options: {
    tjm?: number;
    cout?: number | null;
    agenceId?: string;
    demarreIlYA?: number;
    entite?: string;
  } = {},
) {
  const [candidat, besoin] = await Promise.all([
    creerCandidatEnBase({ statut: "CONSULTANT" }),
    creerBesoinEnBase({ compteId: compte.id, proprietaireId: porteur.id }),
  ]);
  return db.mission.create({
    data: {
      candidatId: candidat.id,
      compteId: compte.id,
      besoinId: besoin.id,
      proprietaireId: porteur.id,
      agenceId: options.agenceId,
      entite: options.entite,
      tjmVendu: options.tjm ?? 600,
      coutJournalier: options.cout === undefined ? 400 : options.cout,
      demarragePrevuLe: ilYA(options.demarreIlYA ?? 30),
      demarrageReelLe: ilYA(options.demarreIlYA ?? 30),
      finPrevueLe: dans(300),
      statut: "EN_COURS",
    },
  });
}

describe("les chiffres sont cloisonnés par périmètre", () => {
  it("un ingénieur d'affaires ne voit que son CA", async () => {
    const { ia1, ia2, compte } = await organisation();
    await missionEnCours(ia1, compte, { tjm: 600, cout: 400 });
    await missionEnCours(ia2, compte, { tjm: 700, cout: 500 });

    const chiffres = await pilotage.lireChiffres({ portee: "mistral" }, contexteDUn(ia1));

    expect(chiffres.caParJour).toBe(600);
    expect(chiffres.margeParJour).toBe(200);
    expect(chiffres.missionsEnCours).toBe(1);
  });

  it("son responsable voit les deux", async () => {
    const { responsable, ia1, ia2, compte } = await organisation();
    await missionEnCours(ia1, compte, { tjm: 600, cout: 400 });
    await missionEnCours(ia2, compte, { tjm: 700, cout: 500 });

    const chiffres = await pilotage.lireChiffres({ portee: "mistral" }, contexteDUn(responsable));

    expect(chiffres.caParJour).toBe(1300);
    // 600 − 400, plus 700 − 500.
    expect(chiffres.margeParJour).toBe(400);
  });

  it("le filtre « ingénieur d'affaires » RESTREINT le périmètre", async () => {
    const { responsable, ia1, ia2, compte } = await organisation();
    await missionEnCours(ia1, compte, { tjm: 600, cout: 400 });
    await missionEnCours(ia2, compte, { tjm: 700, cout: 500 });

    const chiffres = await pilotage.lireChiffres(
      { portee: "mistral", proprietaireId: ia2.id },
      contexteDUn(responsable),
    );

    expect(chiffres.caParJour).toBe(700);
  });

  it("il ne l'ÉLARGIT jamais", async () => {
    const { ia1, compte } = await organisation();
    const etranger = await creerUtilisateur("MANAGER", { prenom: "Étranger" });
    await missionEnCours(etranger, compte, { tjm: 900, cout: 100 });

    // Demander le tableau de quelqu'un hors de son équipe ne doit rien
    // montrer, surtout pas tout montrer.
    const chiffres = await pilotage.lireChiffres(
      { portee: "mistral", proprietaireId: etranger.id },
      contexteDUn(ia1),
    );

    expect(chiffres.caParJour).toBe(0);
    expect(chiffres.missionsEnCours).toBe(0);
  });

  it("compte à part les missions au coût non renseigné", async () => {
    const { ia1, compte } = await organisation();
    await missionEnCours(ia1, compte, { tjm: 600, cout: 400 });
    await missionEnCours(ia1, compte, { tjm: 500, cout: null });

    const chiffres = await pilotage.lireChiffres({ portee: "mistral" }, contexteDUn(ia1));

    // Le CA compte les deux, la marge une seule, et l'écart est signalé.
    expect(chiffres.caParJour).toBe(1100);
    expect(chiffres.margeParJour).toBe(200);
    expect(chiffres.missionsSansCout).toBe(1);
  });

  it("classe les fins de mission dans le palier le plus serré", async () => {
    const { ia1, compte } = await organisation();
    const mission = await missionEnCours(ia1, compte);
    await db.mission.update({ where: { id: mission.id }, data: { finPrevueLe: dans(20) } });

    const chiffres = await pilotage.lireChiffres({ portee: "mistral" }, contexteDUn(ia1));

    // Une fin à 20 jours compte dans « 30 jours », pas dans les trois.
    expect(chiffres.finsParPalier[30]).toBe(1);
    expect(chiffres.finsParPalier[60]).toBe(0);
    expect(chiffres.finsParPalier[90]).toBe(0);
  });

  it("calcule le taux d'intercontrat du périmètre", async () => {
    const { ia1, compte } = await organisation();
    await missionEnCours(ia1, compte);
    const terminee = await missionEnCours(ia1, compte);
    await db.mission.update({
      where: { id: terminee.id },
      data: { statut: "TERMINEE", finReelleLe: ilYA(10) },
    });

    const chiffres = await pilotage.lireChiffres({ portee: "mistral" }, contexteDUn(ia1));

    expect(chiffres.consultants).toBe(2);
    expect(chiffres.enIntercontrat).toBe(1);
    expect(chiffres.tauxIntercontrat).toBe(50);
  });

  it("l'intercontrat suit la portée, comme le reste du tableau", async () => {
    // DÉFAUT QUE CE TEST EMPÊCHE DE REVENIR, et que seul l'écran révélait :
    // la requête des consultants recevait le filtre d'AGENCE mais pas celui de
    // PORTÉE. La colonne « intercontrat » du tableau « Par entité » ne pouvait
    // donc pas varier — les deux marques affichaient le même taux par
    // construction, et la comparaison ne comparait rien.
    //
    // Ce qui est borné ici, c'est l'ENSEMBLE des consultants comptés ; le
    // calcul de leur occupation porte toujours sur toutes leurs missions
    // (règle 19), ce que vérifie le test précédent.
    const { ia1, compte } = await organisation();
    await missionEnCours(ia1, compte);
    await missionEnCours(ia1, compte, { entite: "consulting" });

    const [mistral, consulting, groupe] = await Promise.all([
      pilotage.lireChiffres({ portee: "mistral" }, contexteDUn(ia1)),
      pilotage.lireChiffres({ portee: "consulting" }, contexteDUn(ia1)),
      pilotage.lireChiffres({ portee: PORTEE_GROUPE }, contexteDUn(ia1)),
    ]);

    expect(mistral.consultants).toBe(1);
    expect(consulting.consultants).toBe(1);
    expect(groupe.consultants).toBe(2);
  });
});

describe("l'entonnoir compte chaque marche à sa date", () => {
  it("compte les échanges, les RT, les R+ et les D+ du périmètre", async () => {
    const { ia1, compte } = await organisation();
    const [candidat, besoin] = await Promise.all([
      creerCandidatEnBase({}),
      creerBesoinEnBase({ compteId: compte.id, proprietaireId: ia1.id }),
    ]);

    await db.activite.createMany({
      data: [
        {
          type: "APPEL",
          sens: "SORTANT",
          sujet: "Cold call",
          dateActivite: ilYA(3),
          compteId: compte.id,
          auteurId: ia1.id,
          etapeBusiness: "COLD_CALL",
        },
        {
          type: "RDV",
          sens: "SORTANT",
          sujet: "P+",
          dateActivite: ilYA(2),
          compteId: compte.id,
          auteurId: ia1.id,
          // Lot 10a : un P+ se compte à sa date de PRISE ; il n'est RDV
          // qu'une fois réalisé.
          etapeBusiness: "P_PLUS",
          etatRendezVous: "PRIS",
          rendezVousPrisLe: ilYA(2),
          natureCompte: "PROSPECT",
        },
      ],
    });
    await db.positionnement.create({
      data: {
        besoinId: besoin.id,
        candidatId: candidat.id,
        proprietaireId: ia1.id,
        creeLe: ilYA(1),
        rtLe: ilYA(1),
        rPlusLe: ilYA(1),
        etape: "R_PLUS",
      },
    });

    const { entonnoir } = await pilotage.lireEntonnoir({ portee: "mistral" }, contexteDUn(ia1));
    const parMarche = Object.fromEntries(
      entonnoir.map((marche) => [marche.valeur, marche.nombre]),
    );

    expect(parMarche).toMatchObject({ COLD_CALL: 1, P_PLUS: 1, RDV: 0, RT: 1, R_PLUS: 1, D_PLUS: 0 });
  });

  it("ne compte pas l'activité d'une autre équipe", async () => {
    const { ia1, ia2, compte } = await organisation();
    await db.activite.create({
      data: {
        type: "APPEL",
        sens: "SORTANT",
        sujet: "Cold call de Clara",
        dateActivite: ilYA(2),
        compteId: compte.id,
        auteurId: ia2.id,
        etapeBusiness: "COLD_CALL",
      },
    });

    const { entonnoir } = await pilotage.lireEntonnoir({ portee: "mistral" }, contexteDUn(ia1));

    expect(entonnoir[0].nombre).toBe(0);
  });

  it("ignore ce qui précède la période demandée", async () => {
    const { ia1, compte } = await organisation();
    await db.activite.create({
      data: {
        type: "APPEL",
        sens: "SORTANT",
        sujet: "Cold call ancien",
        dateActivite: ilYA(120),
        compteId: compte.id,
        auteurId: ia1.id,
        etapeBusiness: "COLD_CALL",
      },
    });

    const { entonnoir, semaines } = await pilotage.lireEntonnoir(
      { portee: "mistral", semaines: 4 },
      contexteDUn(ia1),
    );

    expect(entonnoir[0].nombre).toBe(0);
    expect(semaines).toHaveLength(4);
  });

  it("répartit les marches par semaine", async () => {
    const { ia1, compte } = await organisation();
    await db.activite.createMany({
      data: [1, 2, 9].map((jours, index) => ({
        type: "APPEL",
        sens: "SORTANT",
        sujet: `Cold call ${index}`,
        dateActivite: ilYA(jours),
        compteId: compte.id,
        auteurId: ia1.id,
        etapeBusiness: "COLD_CALL",
      })),
    });

    const { semaines } = await pilotage.lireEntonnoir({ portee: "mistral" }, contexteDUn(ia1));
    const total = semaines.reduce(
      (somme, semaine) => somme + (semaine.parMarche.COLD_CALL ?? 0),
      0,
    );

    expect(total).toBe(3);
    // Les trois ne sont pas dans la même semaine : au moins deux semaines
    // portent un chiffre.
    expect(semaines.filter((semaine) => (semaine.parMarche.COLD_CALL ?? 0) > 0).length).toBeGreaterThan(1);
  });
});

describe("les comparaisons", () => {
  it("détaille par personne, sans les lignes vides", async () => {
    const { responsable, ia1, compte } = await organisation();
    await missionEnCours(ia1, compte, { tjm: 600, cout: 400 });

    const detail = await pilotage.lireDetailParPersonne({ portee: "mistral" }, contexteDUn(responsable));

    // Une liste de zéros masquerait les lignes qui comptent.
    expect(detail).toHaveLength(1);
    expect(detail[0].personne.id).toBe(ia1.id);
    expect(detail[0].chiffres.caParJour).toBe(600);
  });

  it("détaille par agence pour la direction", async () => {
    const direction = await creerUtilisateur("DIRECTEUR");
    const { ia1, agence, compte } = await organisation();
    await missionEnCours(ia1, compte, { tjm: 600, cout: 400, agenceId: agence.id });

    const detail = await pilotage.lireDetailParAgence({ portee: "mistral" }, contexteDUn(direction));
    const ligne = detail.find((entree) => entree.agence.id === agence.id);

    expect(ligne?.chiffres.caParJour).toBe(600);
  });

  it("le filtre d'agence s'applique AUSSI au pipeline et aux consultants", async () => {
    const direction = await creerUtilisateur("DIRECTEUR");
    const { ia1, agence, compte } = await organisation();
    await missionEnCours(ia1, compte, { tjm: 600, cout: 400, agenceId: agence.id });
    // Un besoin porté par quelqu'un d'une AUTRE agence.
    const ailleurs = await creerUtilisateur("MANAGER");
    await db.besoin.create({
      data: {
        titre: "Besoin d'une autre agence",
        compteId: compte.id,
        proprietaireId: ailleurs.id,
        statut: "SHOOTE",
        tjmMax: 1000,
      },
    });

    const detail = await pilotage.lireDetailParAgence({ portee: "mistral" }, contexteDUn(direction));
    const ligne = detail.find((entree) => entree.agence.id === agence.id);

    // Sans ce filtre, le pipeline était identique pour toutes les agences,
    // puisque les besoins ne portent pas d'agence : ils en héritent par leur
    // porteur.
    expect(ligne?.chiffres.pipelinePondere).toBe(0);
  });

  it("détaille les deux entités séparément", async () => {
    const direction = await creerUtilisateur("DIRECTEUR");
    const { ia1, compte } = await organisation();
    const mission = await missionEnCours(ia1, compte, { tjm: 600, cout: 400 });
    await db.mission.update({ where: { id: mission.id }, data: { entite: "consulting" } });

    const detail = await pilotage.lireDetailParEntite({ portee: "groupe" }, contexteDUn(direction));

    expect(detail.find((entree) => entree.entite === "consulting")?.chiffres.caParJour).toBe(600);
    expect(detail.find((entree) => entree.entite === "mistral")?.chiffres.caParJour).toBe(0);
  });
});

describe("les actions du jour", () => {
  it("remonte les tâches dues et en retard, pas celles à venir", async () => {
    const { ia1, compte } = await organisation();
    await db.tache.createMany({
      data: [
        { titre: "En retard", echeanceLe: ilYA(2), statut: "A_FAIRE", compteId: compte.id, assigneAId: ia1.id },
        { titre: "Aujourd'hui", echeanceLe: new Date(), statut: "A_FAIRE", compteId: compte.id, assigneAId: ia1.id },
        { titre: "Plus tard", echeanceLe: dans(10), statut: "A_FAIRE", compteId: compte.id, assigneAId: ia1.id },
      ],
    });

    const actions = await pilotage.lireActionsDuJour({ portee: "mistral" }, contexteDUn(ia1));

    expect(actions.taches.map((tache) => tache.titre)).toEqual(["En retard", "Aujourd'hui"]);
  });

  it("remonte les RT en attente, avec leur ancienneté", async () => {
    const { ia1, compte } = await organisation();
    const [candidat, besoin] = await Promise.all([
      creerCandidatEnBase({}),
      creerBesoinEnBase({ compteId: compte.id, proprietaireId: ia1.id }),
    ]);
    await db.positionnement.create({
      data: { besoinId: besoin.id, candidatId: candidat.id, proprietaireId: ia1.id, creeLe: ilYA(21) },
    });

    const actions = await pilotage.lireActionsDuJour({ portee: "mistral" }, contexteDUn(ia1));

    expect(actions.rtEnAttente).toHaveLength(1);
    expect(actions.rtEnAttente[0].joursDAttente).toBe(21);
  });

  it("ne remonte pas les tâches d'un collègue", async () => {
    const { ia1, ia2, compte } = await organisation();
    await db.tache.create({
      data: { titre: "À Clara", echeanceLe: ilYA(1), statut: "A_FAIRE", compteId: compte.id, assigneAId: ia2.id },
    });

    const actions = await pilotage.lireActionsDuJour({ portee: "mistral" }, contexteDUn(ia1));

    // C'est un écran d'ACTION, pas de pilotage : on n'y met que ses tâches.
    expect(actions.taches).toEqual([]);
  });
});
