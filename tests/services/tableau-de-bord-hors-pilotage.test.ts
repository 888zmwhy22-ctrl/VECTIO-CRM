/**
 * =============================================================================
 *  Tableau de bord : les profils hors pilotage commercial, et « Mon équipe »
 *  filtrée par société (demande de Louis du 11/12/2026)
 * =============================================================================
 *  Dans les deux sens, chaque fois :
 *    - un CFO coché « hors pilotage commercial » n'a pas de ligne dans « Mon
 *      équipe », ne compte pas dans le total, ne reçoit aucun objectif — mais
 *      ses rattachés restent, et ses propres cartes « Moi » aussi ;
 *    - décoché, il revient ;
 *    - Mistral ou Consulting ne gardent que les personnes de la société ; le
 *      Groupe garde tout le monde, et le total reste la somme des lignes.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { n1SansHorsPilotage, responsableSansHorsPilotage } from "@/lib/hors-pilotage";
import { clePeriode } from "@/lib/periodes";
import * as tableauDeBord from "@/lib/services/tableau-de-bord";
import { fixerObjectif, fixerPartPerso } from "@/lib/services/objectifs";
import { lireCascade } from "@/lib/services/objectifs-cascade";
import { changerHorsPilotage } from "@/lib/services/utilisateurs";
import { attendreReussite, contexteDUn, creerCandidatEnBase, creerUtilisateur } from "../outils";

/** Un jeudi de novembre 2026. */
const MAINTENANT = new Date(2026, 10, 12, 18, 0);
const MOIS = clePeriode(MAINTENANT, "MOIS");
const DANS_LE_MOIS = new Date(2026, 10, 10, 10);

const lire = async (personne: { id: string; code: string }, entree: Record<string, unknown> = { periodicite: "MOIS" }) =>
  attendreReussite(await tableauDeBord.lireTableauDeBord(entree, contexteDUn(personne), MAINTENANT))!;

/** Un candidat sourcé par `sourceurId` dans le mois. */
async function unSourcing(sourceurId: string) {
  const candidat = await creerCandidatEnBase({ proprietaireId: sourceurId, sourceParId: sourceurId });
  await db.candidat.update({ where: { id: candidat.id }, data: { creeLe: DANS_LE_MOIS } });
}

/** Founder → Manager → (BM, CFO → BM rattaché au CFO). */
async function pyramide() {
  const founder = await creerUtilisateur("FOUNDER", { prenom: "Fanny" });
  const cosmic = await creerUtilisateur("COSMIC_FOUNDER", { prenom: "Louis" });
  const manager = await creerUtilisateur("MANAGER", { responsableId: founder.id, prenom: "Camille" });
  const bm = await creerUtilisateur("MANAGER", { responsableId: manager.id, prenom: "Benoît" });
  const cfo = await creerUtilisateur("MANAGER", { responsableId: manager.id, prenom: "Cyril" });
  const sousCfo = await creerUtilisateur("MANAGER", { responsableId: cfo.id, prenom: "Sarah" });
  return { founder, cosmic, manager, bm, cfo, sousCfo };
}

/** Le réglage, posé par qui gère les utilisateurs (le COSMIC FOUNDER). */
const horsPilotage = async (id: string, par: { id: string; code: string }, coche = true) =>
  attendreReussite(
    await changerHorsPilotage(id, { horsPilotageCommercial: coche, profilNonCommercial: coche ? "CFO" : "" }, contexteDUn(par)),
  );

describe("les fonctions pures", () => {
  it("un n-1 hors pilotage est remplacé par ses propres n-1", () => {
    const n1 = new Map([
      ["m", ["b", "c"]],
      ["c", ["s"]],
    ]);
    expect(n1SansHorsPilotage(n1, new Set(["c"])).get("m")).toEqual(["b", "s"]);
    expect(n1SansHorsPilotage(n1, new Set()).get("m")).toEqual(["b", "c"]);
    const responsables = new Map<string, string | null>([["c", "m"], ["m", null]]);
    expect(responsableSansHorsPilotage("c", (id) => responsables.get(id) ?? null, new Set(["c"]))).toBe("m");
    expect(responsableSansHorsPilotage("c", (id) => responsables.get(id) ?? null, new Set())).toBe("c");
  });
});

describe("hors pilotage commercial : ni ligne, ni total, ni objectif", () => {
  it("le CFO disparaît de « Mon équipe » et du total ; son rattaché reste ; décoché, il revient", async () => {
    const { founder, cosmic, manager, bm, cfo, sousCfo } = await pyramide();
    await unSourcing(bm.id);
    await unSourcing(cfo.id);
    await unSourcing(cfo.id);
    await unSourcing(sousCfo.id);

    // Avant : le CFO a sa ligne, et ses deux appels comptent.
    const avant = (await lire(manager)).equipeTableau!;
    expect(avant.lignes.map((l) => l.id)).toContain(cfo.id);
    expect(avant.total.recrutement.SOURCE.realise).toBe(4);

    await horsPilotage(cfo.id, cosmic);
    const tableau = await lire(manager);
    const equipe = tableau.equipeTableau!;
    const ids = equipe.lignes.map((l) => l.id);
    expect(ids).not.toContain(cfo.id);
    expect(ids).toEqual(expect.arrayContaining([bm.id, sousCfo.id]));
    const somme = equipe.lignes.reduce((total, ligne) => total + ligne.recrutement.SOURCE.realise, 0);
    expect(equipe.total.recrutement.SOURCE.realise).toBe(somme);
    expect(somme).toBe(2);
    // Le décompte de l'équipe (moi, le BM, le rattaché du CFO) l'exclut aussi.
    expect(tableau.tailleEquipe).toBe(3);
    // Le Founder ne le voit pas davantage.
    expect((await lire(founder)).equipeTableau!.lignes.map((l) => l.id)).not.toContain(cfo.id);

    // Ses propres cartes « Moi » restent.
    const lui = await lire(cfo, { periodicite: "MOIS", equipe: "moi" });
    expect(lui.recrutement.find((jauge) => jauge.indicateur === "SOURCE")?.realise).toBe(2);

    // Décoché : il revient.
    await horsPilotage(cfo.id, cosmic, false);
    expect((await lire(manager)).equipeTableau!.lignes.map((l) => l.id)).toContain(cfo.id);
  });

  it("aucun objectif commercial, pas même par un Founder ; ses rattachés en reçoivent", async () => {
    const { founder, cosmic, manager, cfo, sousCfo } = await pyramide();
    const objectif = (utilisateurId: string) => ({
      utilisateurId,
      periodicite: "MOIS",
      debutPeriode: MOIS,
      indicateur: "R_PLUS",
      cible: "3",
    });
    // Avant : le Founder lui en fixe un (hors de l'entonnoir : sur l'entonnoir,
    // le périmètre d'une équipe est une somme depuis le 23/12/2026).
    expect((await fixerObjectif({ ...objectif(cfo.id), indicateur: "D_PLUS" }, contexteDUn(founder), MAINTENANT)).succes).toBe(true);

    await horsPilotage(cfo.id, cosmic);
    const refus = await fixerObjectif(objectif(cfo.id), contexteDUn(founder), MAINTENANT);
    expect(refus.succes).toBe(false);
    if (!refus.succes) expect(refus.message).toMatch(/hors pilotage commercial/);
    const part = await fixerPartPerso(
      { periodicite: "MOIS", debutPeriode: MOIS, indicateur: "R_PLUS", cible: "1", utilisateurId: cfo.id },
      contexteDUn(founder),
      MAINTENANT,
    );
    expect(part.succes).toBe(false);
    expect((await fixerObjectif(objectif(sousCfo.id), contexteDUn(founder), MAINTENANT)).succes).toBe(true);

    // La cascade du manager : le CFO n'y est pas, son rattaché si.
    const lu = await lireCascade({ periodicite: "MOIS", debutPeriode: MOIS }, contexteDUn(manager), MAINTENANT);
    if (!lu.succes || !lu.donnees.tableau) throw new Error("La cascade du manager ne se lit pas.");
    const n1 = lu.donnees.tableau.n1.map((ligne) => ligne.id);
    expect(n1).not.toContain(cfo.id);
    expect(n1).toContain(sousCfo.id);
  });

  it("le réglage : qui gère les utilisateurs, journalisé, jamais un Business Manager ni en « voir comme »", async () => {
    const { founder, cosmic, bm, cfo } = await pyramide();
    for (const refuse of [bm, founder]) {
      expect((await changerHorsPilotage(cfo.id, { horsPilotageCommercial: true }, contexteDUn(refuse))).succes).toBe(false);
    }
    const observe = contexteDUn(cosmic, {
      observateur: { utilisateurId: cosmic.id, prenom: "L", nom: "L", depuisLe: new Date() },
    });
    expect((await changerHorsPilotage(cfo.id, { horsPilotageCommercial: true }, observe)).succes).toBe(false);
    expect((await db.utilisateur.findUniqueOrThrow({ where: { id: cfo.id } })).horsPilotageCommercial).toBe(false);

    await horsPilotage(cfo.id, cosmic);
    const fiche = await db.utilisateur.findUniqueOrThrow({ where: { id: cfo.id } });
    expect(fiche).toMatchObject({ horsPilotageCommercial: true, profilNonCommercial: "CFO" });
    // Ni le poste ni l'habilitation ne bougent.
    expect(fiche.habilitationId).toBe(cfo.habilitationId);
    const journal = await db.journalModification.findMany({
      where: { objet: "UTILISATEUR", objetId: cfo.id, champ: { in: ["horsPilotageCommercial", "profilNonCommercial"] } },
    });
    expect(journal.map((ligne) => ligne.champ).sort()).toEqual(["horsPilotageCommercial", "profilNonCommercial"]);
  });
});

describe("« Mon équipe » filtrée par la société choisie", () => {
  it("Mistral ne garde que Mistral, Consulting que Consulting, le Groupe tout le monde", async () => {
    const { founder, manager, bm } = await pyramide();
    const consultant = await creerUtilisateur("MANAGER", { responsableId: manager.id, prenom: "Nora" });
    await db.utilisateurSociete.deleteMany({ where: { utilisateurId: consultant.id } });
    await db.utilisateurSociete.create({ data: { utilisateurId: consultant.id, societeCode: "consulting" } });
    await unSourcing(bm.id);
    await unSourcing(consultant.id);

    for (const qui of [manager, founder]) {
      const ids = async (portee: string) =>
        (await lire(qui, { periodicite: "MOIS", portee })).equipeTableau!.lignes.map((l) => l.id);
      const groupe = await ids("groupe");
      expect(groupe).toEqual(expect.arrayContaining([bm.id, consultant.id]));
      const mistral = await ids("mistral");
      expect(mistral).toContain(bm.id);
      expect(mistral).not.toContain(consultant.id);
      // Le BM, dans les deux sociétés, apparaît sous chacune.
      const consulting = await ids("consulting");
      expect(consulting).toEqual(expect.arrayContaining([bm.id, consultant.id]));
    }

    // Une personne AU GROUPE (le Founder) couvre toutes les sociétés : vue
    // par un COSMIC FOUNDER, elle apparaît sous Mistral ET sous Consulting.
    const cosmic = await creerUtilisateur("COSMIC_FOUNDER", { prenom: "Louis" });
    for (const portee of ["mistral", "consulting", "groupe"]) {
      const lignes = (await lire(cosmic, { periodicite: "MOIS", portee })).equipeTableau!.lignes.map((l) => l.id);
      expect(lignes).toContain(founder.id);
    }

    // Le total suit le filtre : la somme des lignes affichées.
    const equipe = (await lire(manager, { periodicite: "MOIS", portee: "mistral" })).equipeTableau!;
    const somme = equipe.lignes.reduce((total, ligne) => total + ligne.recrutement.SOURCE.realise, 0);
    expect(equipe.total.recrutement.SOURCE.realise).toBe(somme);
    expect(somme).toBe(1);
  });
});
