/**
 * =============================================================================
 *  Tableau de bord par personne : Business et Recrutement, « Mon équipe »
 *  (demande de Louis du 09/12/2026)
 * =============================================================================
 *  Dans les deux sens, chaque fois :
 *    - le bloc Recrutement ne compte que ce que les personnes affichées ont
 *      fait — plus toute la base, quel que soit le filtre (le défaut signalé) ;
 *    - un Business Manager ne voit que lui, un manager voit ses n-1 et pas
 *      ceux d'à côté, un Founder (portée groupe) voit tout le monde, même
 *      rattaché à une seule société — qui borne alors ses chiffres ;
 *    - le lecteur en tête (racine, 21/12/2026), et la ligne « Total · moi +
 *      mon équipe » est la somme exacte des lignes ;
 *    - l'objectif de la période s'affiche en face du chiffre (« 3 sur 5 »).
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { clePeriode } from "@/lib/periodes";
import * as tableauDeBord from "@/lib/services/tableau-de-bord";
import {
  attendreReussite,
  contexteDUn,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerMissionEnBase,
  creerUtilisateur,
  objectifSurPeriode,
} from "../outils";

/** Un jeudi de novembre 2026. */
const MAINTENANT = new Date(2026, 10, 12, 18, 0);
const MOIS = clePeriode(MAINTENANT, "MOIS");
const DANS_LE_MOIS = new Date(2026, 10, 10, 10);
const MOIS_DERNIER = new Date(2026, 9, 10, 10);

const lire = async (personne: { id: string; code: string }, entree: Record<string, unknown> = { periodicite: "MOIS" }) =>
  attendreReussite(await tableauDeBord.lireTableauDeBord(entree, contexteDUn(personne), MAINTENANT))!;

const recrutement = (tableau: Awaited<ReturnType<typeof lire>>) =>
  Object.fromEntries(tableau.recrutement.map((jauge) => [jauge.indicateur, jauge.realise]));

/** Founder → Manager → BM ; un autre manager et son BM à côté. */
async function pyramide() {
  const founder = await creerUtilisateur("FOUNDER", { prenom: "Fanny" });
  const manager = await creerUtilisateur("MANAGER", { responsableId: founder.id, prenom: "Camille" });
  const bm = await creerUtilisateur("MANAGER", { responsableId: manager.id, prenom: "Benoît" });
  const autreManager = await creerUtilisateur("MANAGER", { responsableId: founder.id, prenom: "Colin" });
  const autreBm = await creerUtilisateur("MANAGER", { responsableId: autreManager.id, prenom: "Bérénice" });
  return { founder, manager, bm, autreManager, autreBm };
}

/**
 * Le parcours complet d'un candidat sourcé par `porteurId` : sourcé, un
 * entretien mené par `intervieweurId`, CV envoyé, RT, R+ et D+ dans le mois.
 */
async function parcoursComplet(porteurId: string, intervieweurId: string, quand = DANS_LE_MOIS, entite = "mistral") {
  const compte = await creerCompte(`Client ${porteurId.slice(-4)} ${Math.random()}`);
  const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: porteurId, entite });
  // Sourcé ET suivi par le même (le cas courant) ; « Sourcé par » distinct est éprouvé à part.
  const candidat = await creerCandidatEnBase({ proprietaireId: porteurId, sourceParId: porteurId, etape: "RH_PLUS" });
  // 09/12/2026 : le bloc Recrutement compte le RH+ (le candidat a signé), pas le D+.
  await db.candidat.update({ where: { id: candidat.id }, data: { creeLe: quand, rhPlusLe: quand } });
  await db.entretien.create({
    data: { candidatId: candidat.id, niveau: 1, dateEntretien: quand, intervieweurId, compteRendu: "RAS", avis: "GO" },
  });
  const positionnement = await db.positionnement.create({
    data: {
      besoinId: besoin.id,
      candidatId: candidat.id,
      proprietaireId: porteurId,
      etape: "R_PLUS",
      creeLe: quand,
      rtLe: quand,
      rPlusLe: quand,
    },
  });
  const mission = await creerMissionEnBase({
    candidatId: candidat.id,
    compteId: compte.id,
    besoinId: besoin.id,
    proprietaireId: porteurId,
    entite,
    positionnementId: positionnement.id,
  });
  await db.mission.update({ where: { id: mission.id }, data: { demarrageReelLe: quand } });
}

const UN_DE_CHAQUE = { SOURCE: 1, ENTRETIEN: 1, CV_ENVOYE: 1, RT: 1, R_PLUS: 1, RH_PLUS: 1 };
const RIEN = { SOURCE: 0, ENTRETIEN: 0, CV_ENVOYE: 0, RT: 0, R_PLUS: 0, RH_PLUS: 0 };

describe("le bloc Recrutement compte ce que les personnes affichées ont fait", () => {
  it("un BM ne voit que lui : le recrutement d'un collègue ne s'ajoute pas au sien", async () => {
    const { bm, autreBm } = await pyramide();
    await parcoursComplet(bm.id, bm.id);
    await parcoursComplet(autreBm.id, autreBm.id);
    await parcoursComplet(autreBm.id, autreBm.id);

    const tableau = await lire(bm);
    expect(recrutement(tableau)).toEqual(UN_DE_CHAQUE);
    // Sans n-1, pas de tableau « Mon équipe ».
    expect(tableau.equipeTableau).toBeNull();
    // Et le collègue compte bien les siens (l'autre sens).
    expect(recrutement(await lire(autreBm))).toEqual({ ...RIEN, ...Object.fromEntries(Object.keys(RIEN).map((k) => [k, 2])) });
  });

  it("la période borne : le mois dernier ne compte pas ce mois-ci, et compte le mois dernier", async () => {
    const { bm } = await pyramide();
    await parcoursComplet(bm.id, bm.id, MOIS_DERNIER);
    expect(recrutement(await lire(bm))).toEqual(RIEN);
    expect(recrutement(await lire(bm, { periodicite: "MOIS", debutPeriode: clePeriode(MOIS_DERNIER, "MOIS") }))).toEqual(
      UN_DE_CHAQUE,
    );
  });

  it("l'entretien compte pour qui l'a mené, le reste pour qui suit le candidat", async () => {
    const { manager, bm } = await pyramide();
    await parcoursComplet(bm.id, manager.id);
    const seul = (personne: { id: string; code: string }) => lire(personne, { periodicite: "MOIS", equipe: "moi" });
    expect(recrutement(await seul(bm))).toEqual({ ...UN_DE_CHAQUE, ENTRETIEN: 0 });
    expect(recrutement(await seul(manager))).toEqual({ ...RIEN, ENTRETIEN: 1 });
    // « Moi + mon équipe » : les deux ensemble.
    expect(recrutement(await lire(manager))).toEqual(UN_DE_CHAQUE);
  });

  it("la société borne les positionnements, pas le vivier (sourcés, entretiens, RH+)", async () => {
    const { bm } = await pyramide();
    await parcoursComplet(bm.id, bm.id, DANS_LE_MOIS, "consulting");
    expect(recrutement(await lire(bm, { periodicite: "MOIS", portee: "mistral" }))).toEqual({
      ...RIEN,
      SOURCE: 1,
      ENTRETIEN: 1,
      RH_PLUS: 1,
    });
    expect(recrutement(await lire(bm, { periodicite: "MOIS", portee: "consulting" }))).toEqual(UN_DE_CHAQUE);
  });
});

describe("« Mon équipe » : une ligne par personne, et le total", () => {
  it("un manager voit ses n-1 — pas ceux d'à côté —, et le total est la somme des lignes", async () => {
    const { manager, bm, autreBm } = await pyramide();
    await parcoursComplet(bm.id, bm.id);
    await parcoursComplet(autreBm.id, autreBm.id);

    const equipe = (await lire(manager)).equipeTableau!;
    // Le lecteur en tête, racine de l'arbre (21/12/2026), puis son n-1.
    expect(equipe.lignes.map((ligne) => ligne.id)).toEqual([manager.id, bm.id]);
    expect(equipe.lignes[0]).toMatchObject({ estMoi: true, profondeur: 0 });
    const ligne = equipe.lignes[1];
    expect(ligne.recrutement.SOURCE.realise).toBe(1);
    expect(ligne.business.R_PLUS.realise).toBe(1);
    expect(ligne.business.D_PLUS.realise).toBe(1);
    expect(equipe.total.recrutement.SOURCE.realise).toBe(1);
    expect(equipe.total.business.R_PLUS.realise).toBe(1);
  });

  it("un Founder (portée groupe) voit tout le monde, et le total additionne chacun", async () => {
    const { founder, manager, bm, autreManager, autreBm } = await pyramide();
    await parcoursComplet(bm.id, bm.id);
    await parcoursComplet(autreBm.id, autreBm.id);

    const equipe = (await lire(founder)).equipeTableau!;
    const ids = equipe.lignes.map((ligne) => ligne.id);
    for (const personne of [manager, bm, autreManager, autreBm]) expect(ids).toContain(personne.id);
    // Le Founder est la racine de son propre tableau, une seule fois.
    expect(ids[0]).toBe(founder.id);
    expect(ids.filter((id) => id === founder.id)).toHaveLength(1);
    const somme = equipe.lignes.reduce((total, ligne) => total + ligne.recrutement.SOURCE.realise, 0);
    expect(equipe.total.recrutement.SOURCE.realise).toBe(somme);
    expect(somme).toBeGreaterThanOrEqual(2);
  });

  it("un Founder d'une seule société voit tout le monde, mais ne compte que sa société", async () => {
    const { founder, bm } = await pyramide();
    await db.utilisateurSociete.deleteMany({ where: { utilisateurId: founder.id } });
    await db.utilisateurSociete.create({ data: { utilisateurId: founder.id, societeCode: "mistral" } });
    await parcoursComplet(bm.id, bm.id, DANS_LE_MOIS, "consulting");
    const contexte = contexteDUn(founder, { societes: { codes: ["mistral"], toutLeGroupe: false } });
    const tableau = attendreReussite(await tableauDeBord.lireTableauDeBord({ periodicite: "MOIS" }, contexte, MAINTENANT))!;
    const ligne = tableau.equipeTableau!.lignes.find((l) => l.id === bm.id)!;
    expect(ligne).toBeTruthy();
    // Le candidat et l'entretien n'ont pas de société ; le positionnement et la mission sont chez Consulting.
    expect(ligne.recrutement.SOURCE.realise).toBe(1);
    expect(ligne.recrutement.R_PLUS.realise).toBe(0);
    expect(ligne.business.R_PLUS.realise).toBe(0);
  });

  it("un clic sur une ligne filtre sur cette personne SEULE, et un manager ne l'obtient pas pour un autre", async () => {
    const { manager, bm, autreBm } = await pyramide();
    await parcoursComplet(bm.id, bm.id);
    const surBm = await lire(manager, { periodicite: "MOIS", equipe: `${tableauDeBord.PREFIXE_PERSONNE_SEULE}${bm.id}` });
    expect(surBm).toMatchObject({ seul: true, racine: { id: bm.id }, tailleEquipe: 1 });
    expect(recrutement(surBm)).toEqual(UN_DE_CHAQUE);

    const refus = await tableauDeBord.lireTableauDeBord(
      { equipe: `${tableauDeBord.PREFIXE_PERSONNE_SEULE}${autreBm.id}` },
      contexteDUn(manager),
      MAINTENANT,
    );
    expect(refus.succes).toBe(false);
  });

  it("l'objectif de chacun s'affiche en face de son chiffre : sa part", async () => {
    const { founder, manager, bm } = await pyramide();
    await parcoursComplet(bm.id, bm.id);
    await objectifSurPeriode({ utilisateurId: bm.id, fixeParId: manager.id, indicateur: "R_PLUS", cible: 3, periodicite: "MOIS", debutPeriode: MOIS });
    // Le périmètre du manager est la SOMME (23/12/2026) : sa part perso 2 + les 3 du BM.
    await objectifSurPeriode({ utilisateurId: manager.id, fixeParId: founder.id, indicateur: "R_PLUS", cible: 5, partPerso: 2, periodicite: "MOIS", debutPeriode: MOIS });

    const equipe = (await lire(manager)).equipeTableau!;
    expect(equipe.lignes.find((l) => l.id === bm.id)!.business.R_PLUS).toEqual({ realise: 1, cible: 3 });
    // Le manager, racine : sa part perso.
    expect(equipe.lignes[0].business.R_PLUS).toEqual({ realise: 0, cible: 2 });
    // Le BM seul : « 1 sur 3 » dans sa carte R+ aussi.
    const carte = (await lire(bm)).jauges.find((jauge) => jauge.indicateur === "R_PLUS");
    expect(carte).toMatchObject({ realise: 1, cible: 3 });
  });
});
