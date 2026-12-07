/**
 * =============================================================================
 *  RT & besoins en colonnes (lot 10d)
 * =============================================================================
 *  Ce que le lot exige, éprouvé sur le SERVICE et non sur l'écran :
 *    · chaque règle de passage est appliquée par le service qu'appelle un
 *      déplacement de carte — un POST forgé n'en contourne aucune ;
 *    · un Manager ne déplace que les besoins de son périmètre ;
 *    · les montants pondérés sont justes, et suivent le réglage ;
 *    · « à réveiller » retient exactement les cartes qui crient ;
 *    · la vente croisée prévient le BM du besoin, jamais l'auteur du geste.
 * =============================================================================
 */

import { afterEach, describe, expect, it } from "vitest";
import { subDays, addDays } from "date-fns";
import { db } from "@/lib/db";
import { pipelinePondere, tarifDuBesoin, totalDeColonne } from "@/lib/business";
import { alertesDuBesoin, JOURS_SANS_ACTION } from "@/lib/rythme";
import * as besoins from "@/lib/services/besoins";
import * as missions from "@/lib/services/missions";
import * as positionnements from "@/lib/services/positionnements";
import * as reglages from "@/lib/services/reglages-pilotage";
import {
  lireAvisVenteCroisee,
  lireTableauBesoins,
  referenceBesoin,
  type ColonneDuTableau,
} from "@/lib/services/tableau-besoins";
import {
  enProduction,
  attendreEchec,
  attendreReussite,
  contexteDe,
  contexteDUn,
  creerCandidatEnBase,
  creerCompte,
  creerUtilisateur,
  joindreDocument,
} from "../outils";

/** Le réglage est une ligne unique, que `beforeEach` ne vide pas : on la remet. */
afterEach(async () => {
  await db.parametresPilotage.deleteMany();
});

async function candidatAvecCv(prenom = "Julie") {
  const candidat = await creerCandidatEnBase({ prenom, nom: "Martin" });
  await joindreDocument(candidat.id, "CV");
  return candidat;
}

async function besoinDe(proprietaireId: string | null, donnees: { tjmMax?: number; tjmMin?: number; creeLe?: Date } = {}) {
  const compte = await creerCompte(`Client ${Math.random().toString(36).slice(2, 7)}`);
  return db.besoin.create({
    data: {
      titre: "Data Engineer",
      compteId: compte.id,
      proprietaireId,
      entite: "mistral",
      tjmMin: donnees.tjmMin,
      tjmMax: donnees.tjmMax,
      creeLe: donnees.creeLe,
    },
  });
}

function colonne(tableau: { colonnes: ColonneDuTableau[] }, nom: string) {
  const trouvee = tableau.colonnes.find((c) => c.colonne === nom);
  if (!trouvee) throw new Error(`Colonne ${nom} absente`);
  return trouvee;
}

const lire = async (contexte: Parameters<typeof lireTableauBesoins>[1], entree: object = {}) =>
  attendreReussite(await lireTableauBesoins({ portee: "groupe", ...entree }, contexte));

// -----------------------------------------------------------------------------
//  Les montants : fonctions pures
// -----------------------------------------------------------------------------

describe("le tarif d'un besoin et le total d'une colonne", () => {
  it("retient le TJM vendu d'un R+, sinon le TJM haut, sinon le bas, sinon rien", () => {
    expect(tarifDuBesoin({ tjmMin: 500, tjmMax: 600, tjmVendus: [650] })).toBe(650);
    expect(tarifDuBesoin({ tjmMin: 500, tjmMax: 600, tjmVendus: [null] })).toBe(600);
    expect(tarifDuBesoin({ tjmMin: 500, tjmMax: null })).toBe(500);
    expect(tarifDuBesoin({ tjmMin: null, tjmMax: null })).toBeNull();
  });

  it("montant mensuel = tarif × 20 jours, pondéré par la probabilité, et annonce les besoins sans TJM", () => {
    const total = totalDeColonne([{ tarif: 600 }, { tarif: 700 }, { tarif: null }], 25);
    expect(total.mensuel).toBe((600 + 700) * 20);
    expect(total.pondere).toBe(Math.round(26_000 * 0.25));
    expect(total.sansTarif).toBe(1);
  });

  it("le pipeline pondéré des tableaux de bord lit le même tarif et les probabilités réglées", () => {
    const besoinsEnJeu = [
      { statut: "OUVERT", tjmMin: 500, tjmMax: 600 },
      { statut: "R_PLUS", tjmMin: 500, tjmMax: 600, positionnements: [{ tjmVendu: 700 }] },
    ];
    // 600 × 20 % + 700 × 80 % (le TJM VENDU, pas le haut de fourchette)
    expect(pipelinePondere(besoinsEnJeu, { OUVERT: 20, SHOOTE: 30, RT: 50, R_PLUS: 80 })).toBe(120 + 560);
  });
});

describe("un besoin à réveiller", () => {
  const maintenant = new Date("2026-11-13T10:00:00");

  it(`crie au-delà de ${JOURS_SANS_ACTION} jours sans action, et sans prochaine action`, () => {
    const alertes = alertesDuBesoin(
      { statut: "SHOOTE", derniereAction: subDays(maintenant, JOURS_SANS_ACTION), prochaineAction: null },
      maintenant,
    );
    expect(alertes.map((a) => a.code)).toEqual(["SANS_ACTION", "SANS_PROCHAINE_ACTION"]);
    expect(alertes[0].libelle).toBe(`Sans action depuis ${JOURS_SANS_ACTION} j`);
  });

  it("se tait sur un besoin vivant, et sur un besoin démarré ou clos", () => {
    expect(
      alertesDuBesoin({ statut: "RT", derniereAction: subDays(maintenant, 1), prochaineAction: addDays(maintenant, 2) }, maintenant),
    ).toEqual([]);
    for (const statut of ["D_PLUS", "PERDU", "ANNULE"]) {
      expect(alertesDuBesoin({ statut, derniereAction: subDays(maintenant, 60), prochaineAction: null }, maintenant)).toEqual([]);
    }
  });
});

// -----------------------------------------------------------------------------
//  Le tableau
// -----------------------------------------------------------------------------

describe("le tableau des besoins", () => {
  it("range chaque besoin dans sa colonne, avec une référence lisible", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const contexte = contexteDe(bm.id);
    const besoin = await besoinDe(bm.id, { tjmMax: 600 });
    const candidat = await candidatAvecCv();
    attendreReussite(
      await positionnements.positionnerCandidat({ besoinId: besoin.id, candidatId: candidat.id, etape: "SHOOTE" }, contexte),
    );

    const tableau = await lire(contexte);
    expect(tableau.colonnes.map((c) => c.colonne)).toEqual(["OUVERT", "SHOOTE", "RT", "R_PLUS", "D_PLUS", "CLOS"]);
    const carte = colonne(tableau, "SHOOTE").cartes[0];
    expect(carte.id).toBe(besoin.id);
    expect(carte.reference).toBe(referenceBesoin(besoin.numero));
    expect(carte.reference).toMatch(/^B-\d{4,}$/);
    expect(carte.etat).toBe("1 CV envoyé au client");
  });

  it("les montants pondérés suivent les probabilités réglées par le COSMIC FOUNDER", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const contexte = contexteDe(bm.id);
    await besoinDe(bm.id, { tjmMax: 600 });
    await besoinDe(bm.id, { tjmMax: 700 });
    await besoinDe(bm.id, {}); // sans TJM : annoncé, jamais compté pour zéro en silence

    let ouvert = colonne(await lire(contexte), "OUVERT");
    expect(ouvert.mensuel).toBe(1300 * 20);
    expect(ouvert.probabilite).toBe(10);
    expect(ouvert.pondere).toBe(2600);
    expect(ouvert.sansTarif).toBe(1);

    attendreReussite(
      await reglages.modifierParametresPilotage(
        {
          seuilBesoinsPause: 10,
          seuilRdvTroisSemaines: 6,
          seuilAppelsParJour: 15,
          jourPointHebdo: 1,
          probabiliteOuvert: 15,
        },
        contexteDe(bm.id),
      ),
    );
    ouvert = colonne(await lire(contexte), "OUVERT");
    expect(ouvert.probabilite).toBe(15);
    expect(ouvert.pondere).toBe(3900);
    // Le réglage est journalisé (règle 9).
    const lignes = await db.journalModification.findMany({ where: { objet: "PARAMETRES_PILOTAGE", champ: "probabiliteOuvert" } });
    expect(lignes.map((l) => [l.ancienneValeur, l.nouvelleValeur])).toEqual([["10", "15"]]);
  });

  it("un réglage hors de 0–100 est refusé, et seul qui règle le pilotage le change", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const base = { seuilBesoinsPause: 10, seuilRdvTroisSemaines: 6, seuilAppelsParJour: 15, jourPointHebdo: 1 };
    attendreEchec(await reglages.modifierParametresPilotage({ ...base, probabiliteRt: 120 }, contexteDe(bm.id)));
    const refus = attendreEchec(await reglages.modifierParametresPilotage({ ...base, probabiliteRt: 60 }, contexteDUn(bm)));
    expect(refus.code).toBe("DROIT");
  });

  it("« à réveiller » ne retient que les cartes qui crient", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const contexte = contexteDe(bm.id);
    const endormi = await besoinDe(bm.id, { tjmMax: 600, creeLe: subDays(new Date(), 10) });
    const vivant = await besoinDe(bm.id, { tjmMax: 600 });
    await db.tache.create({
      data: { titre: "Relancer le client", echeanceLe: addDays(new Date(), 2), besoinId: vivant.id, assigneAId: bm.id },
    });

    const tout = await lire(contexte);
    const carteEndormie = colonne(tout, "OUVERT").cartes.find((c) => c.id === endormi.id)!;
    expect(carteEndormie.alertes.map((a) => a.code)).toEqual(["SANS_ACTION", "SANS_PROCHAINE_ACTION"]);
    const carteVivante = colonne(tout, "OUVERT").cartes.find((c) => c.id === vivant.id)!;
    expect(carteVivante.alertes).toEqual([]);
    expect(carteVivante.relance).toMatch(/^relance \d+\/\d{2}$/);

    const aReveiller = await lire(contexte, { reveiller: "1" });
    expect(colonne(aReveiller, "OUVERT").cartes.map((c) => c.id)).toEqual([endormi.id]);
    // Les montants de la colonne suivent le filtre : un total et son détail
    // comptent la même chose.
    expect(colonne(aReveiller, "OUVERT").mensuel).toBe(600 * 20);
  });

  it("borne les colonnes finales aux trente derniers jours, et annonce les autres", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const contexte = contexteDe(bm.id);
    const recent = await besoinDe(bm.id);
    const ancien = await besoinDe(bm.id);
    await db.besoin.update({ where: { id: recent.id }, data: { statut: "PERDU", motifCloture: "PRIX", clotureLe: subDays(new Date(), 3) } });
    await db.besoin.update({ where: { id: ancien.id }, data: { statut: "PERDU", motifCloture: "PRIX", clotureLe: subDays(new Date(), 45) } });

    const tableau = await lire(contexte);
    expect(colonne(tableau, "CLOS").cartes.map((c) => c.id)).toEqual([recent.id]);
    expect(colonne(tableau, "CLOS").cartes[0].etat).toBe("Perdu · Prix");
    expect(tableau.anciens).toBe(1);
    expect(colonne(await lire(contexte, { anciens: "1" }), "CLOS").cartes).toHaveLength(2);
  });
});

// -----------------------------------------------------------------------------
//  Les règles de passage : appliquées par le service, pas par l'écran
// -----------------------------------------------------------------------------

describe("un déplacement de carte passe par les règles du service", () => {
  it("Shooté : pas de CV, pas d'envoi", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const besoin = await besoinDe(bm.id);
    const sansCv = await creerCandidatEnBase({});
    const refus = attendreEchec(
      await positionnements.positionnerCandidat({ besoinId: besoin.id, candidatId: sansCv.id, etape: "SHOOTE" }, contexteDUn(bm)),
    );
    expect(refus.message).toContain("le CV du candidat");
  });

  it("R+ : TJM vendu et date de démarrage prévue obligatoires", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const contexte = contexteDUn(bm);
    const besoin = await besoinDe(bm.id);
    const candidat = await candidatAvecCv();
    const positionnement = attendreReussite(
      await positionnements.positionnerCandidat({ besoinId: besoin.id, candidatId: candidat.id, etape: "RT" }, contexte),
    );
    // Règle éteinte (production) : allumée, le R+ prend le tarif du besoin.
    const refus = attendreEchec(
      await enProduction(() =>
        positionnements.changerEtapePositionnement(positionnement.id, { etape: "R_PLUS" }, contexte),
      ),
    );
    expect(refus.message).toBe("Pour le R+, il manque : le TJM vendu ; la date de démarrage prévue.");

    attendreReussite(
      await positionnements.changerEtapePositionnement(
        positionnement.id,
        { etape: "R_PLUS", tjmVendu: "650", demarragePrevuLe: "2026-12-01" },
        contexte,
      ),
    );
    // La carte passe en R+ avec le TJM VENDU, et sa mission à démarrer est prête pour le D+.
    const carte = colonne(await lire(contexte), "R_PLUS").cartes[0];
    expect(carte.tarif).toBe(650);
    expect(carte.tarifVendu).toBe(true);
    expect(carte.missionsADemarrer).toHaveLength(1);
    expect(carte.missionsADemarrer[0].pieces.ordreDeMission).toBe(false);
  });

  it("D+ : ni sans ordre de mission, ni sans RH+", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const contexte = contexteDUn(bm);
    const besoin = await besoinDe(bm.id);
    const candidat = await candidatAvecCv();
    const positionnement = attendreReussite(
      await positionnements.positionnerCandidat({ besoinId: besoin.id, candidatId: candidat.id, etape: "RT" }, contexte),
    );
    attendreReussite(
      await positionnements.changerEtapePositionnement(
        positionnement.id,
        { etape: "R_PLUS", tjmVendu: "650", demarragePrevuLe: "2026-12-01" },
        contexte,
      ),
    );
    const mission = colonne(await lire(contexte), "R_PLUS").cartes[0].missionsADemarrer[0];
    // Règle éteinte (production) : allumée, l'ordre de mission n'est qu'un rappel.
    const refus = attendreEchec(
      await enProduction(() => missions.demarrerMission(mission.id, { demarrageReelLe: "2026-12-01" }, contexte)),
    );
    expect(refus.message).toContain("ordre de mission");
    expect(refus.message).toContain("RH+");
  });

  it("Perdu ou Abandonné : un motif, et de la bonne liste", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const besoin = await besoinDe(bm.id);
    attendreEchec(await besoins.changerStatutBesoin(besoin.id, { statut: "PERDU" }, contexteDUn(bm)));
    attendreEchec(await besoins.changerStatutBesoin(besoin.id, { statut: "PERDU", motifCloture: "BUDGET_COUPE" }, contexteDUn(bm)));
    attendreReussite(await besoins.changerStatutBesoin(besoin.id, { statut: "PERDU", motifCloture: "PRIX" }, contexteDUn(bm)));
    expect(colonne(await lire(contexteDUn(bm)), "CLOS").cartes.map((c) => c.id)).toEqual([besoin.id]);
  });
});

describe("un Manager ne déplace que les besoins de son périmètre", () => {
  it("le besoin d'un collègue hors de son équipe : ni vu, ni R+, ni D+, ni perdu", async () => {
    const moi = await creerUtilisateur("MANAGER", { prenom: "Camille" });
    const collegue = await creerUtilisateur("MANAGER", { prenom: "Antoine" });
    const contexteCollegue = contexteDUn(collegue);
    const besoin = await besoinDe(collegue.id, { tjmMax: 600 });
    const candidat = await candidatAvecCv();
    const positionnement = attendreReussite(
      await positionnements.positionnerCandidat({ besoinId: besoin.id, candidatId: candidat.id, etape: "RT" }, contexteCollegue),
    );

    const contexte = contexteDUn(moi);
    const tableau = await lire(contexte);
    expect(tableau.colonnes.flatMap((c) => c.cartes).map((c) => c.id)).not.toContain(besoin.id);

    const rPlus = attendreEchec(
      await positionnements.changerEtapePositionnement(
        positionnement.id,
        { etape: "R_PLUS", tjmVendu: "650", demarragePrevuLe: "2026-12-01" },
        contexte,
      ),
    );
    expect(rPlus.code).toBe("PERIMETRE");
    const perdu = attendreEchec(await besoins.changerStatutBesoin(besoin.id, { statut: "PERDU", motifCloture: "PRIX" }, contexte));
    expect(perdu.code).toBe("PERIMETRE");

    // Le collègue, lui, obtient le R+ — puis je ne peux pas faire son D+.
    attendreReussite(
      await positionnements.changerEtapePositionnement(
        positionnement.id,
        { etape: "R_PLUS", tjmVendu: "650", demarragePrevuLe: "2026-12-01" },
        contexteCollegue,
      ),
    );
    const mission = await db.mission.findUniqueOrThrow({ where: { positionnementId: positionnement.id } });
    await db.candidat.update({ where: { id: candidat.id }, data: { etape: "RH_PLUS" } });
    await joindreDocument(candidat.id, "ORDRE_MISSION", mission.id);
    // Le contrat signé est exigé au D+ (décision 1 de la simplification).
    await joindreDocument(candidat.id, "CONTRAT");
    const dPlus = attendreEchec(await missions.demarrerMission(mission.id, { demarrageReelLe: "2026-12-01" }, contexte));
    expect(dPlus.code).toBe("PERIMETRE");
    expect((await db.besoin.findUniqueOrThrow({ where: { id: besoin.id } })).statut).toBe("R_PLUS");
  });
});

// -----------------------------------------------------------------------------
//  Vente croisée : le BM est prévenu
// -----------------------------------------------------------------------------

describe("vente croisée : quand un autre positionne sur mon besoin", () => {
  it("le BM du besoin est prévenu, pas l'auteur ; la carte dit qui a positionné", async () => {
    const bm = await creerUtilisateur("MANAGER", { prenom: "Camille" });
    const recruteur = await creerUtilisateur("RECRUTEUR", { prenom: "Antoine" });
    const besoin = await besoinDe(bm.id);
    const julie = await candidatAvecCv("Julie");
    const paul = await candidatAvecCv("Paul");

    // Antoine envoie le CV de Julie, puis la présente en RT ; Camille, le BM,
    // présente Paul elle-même — ce geste-là ne la prévient pas.
    const pJulie = attendreReussite(
      await positionnements.positionnerCandidat(
        { besoinId: besoin.id, candidatId: julie.id, etape: "SHOOTE" },
        contexteDUn(recruteur),
      ),
    );
    attendreReussite(await positionnements.changerEtapePositionnement(pJulie.id, { etape: "RT" }, contexteDUn(recruteur)));
    attendreReussite(
      await positionnements.positionnerCandidat({ besoinId: besoin.id, candidatId: paul.id, etape: "RT" }, contexteDUn(bm)),
    );

    const avisDuBm = await lireAvisVenteCroisee(contexteDUn(bm));
    expect(avisDuBm.map((avis) => [avis.auteur, avis.geste, avis.candidat])).toEqual([
      ["Antoine Martin", "RT", "Julie Martin"],
      ["Antoine Martin", "CV", "Julie Martin"],
    ]);
    expect(avisDuBm[0].reference).toBe(referenceBesoin(besoin.numero));

    // L'auteur, lui, n'est prévenu de rien : ce n'est pas son besoin.
    expect(await lireAvisVenteCroisee(contexteDUn(recruteur))).toEqual([]);

    const carte = colonne(await lire(contexteDUn(bm)), "RT").cartes[0];
    expect(carte.positionnePar).toEqual(["Antoine Martin"]);
    expect(carte.positionnements.find((p) => p.id === pJulie.id)?.positionnePar).toBe("Antoine Martin");
  });

  it("un avis de plus de sept jours ne revient plus", async () => {
    const bm = await creerUtilisateur("MANAGER");
    const recruteur = await creerUtilisateur("RECRUTEUR");
    const besoin = await besoinDe(bm.id);
    const candidat = await candidatAvecCv();
    attendreReussite(
      await positionnements.positionnerCandidat(
        { besoinId: besoin.id, candidatId: candidat.id, etape: "SHOOTE" },
        contexteDUn(recruteur),
      ),
    );
    expect(await lireAvisVenteCroisee(contexteDUn(bm), addDays(new Date(), 8))).toEqual([]);
  });
});
