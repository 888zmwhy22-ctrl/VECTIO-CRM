/**
 * =============================================================================
 *  Missions : l'EXISTENCE se voit de tout le groupe, le DÉTAIL reste au
 *  rattachement (décision de Louis du 18/12/2026)
 * =============================================================================
 *  Un Business Manager de MISTRAL, seul dans sa société, face à une mission en
 *  cours de CONSULTING (TJM 751, coût 503, une ligne d'HNO, des dates) :
 *    - il en voit le NOMBRE par société et le RÉSUMÉ (société, client,
 *      consultant, intitulé) ;
 *    - il n'en voit JAMAIS le TJM, le coût, la marge, le CA, les HNO ni les
 *      dates — chaque champ vérifié un par un ;
 *    - la fiche reste « introuvable » ;
 *    - sa propre mission garde son détail, inchangé.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { listerMissions, lireFicheMission } from "@/lib/services/missions";
import { lireConsultantsEnMissionAilleurs, lireMissionsDuGroupe } from "@/lib/services/missions-groupe";
import {
  attendreEchec,
  contexteDe,
  contexteDUn,
  creerBesoinEnBase,
  creerMissionEnBase,
  creerUtilisateur,
  rattacherA,
  societesDe,
} from "../outils";

/** Les montants choisis pour être reconnaissables dans une sortie sérialisée. */
const TJM = 751;
const COUT = 503;
const HNO_FACTURE = 98_765;

/** Tout ce qui ne doit JAMAIS sortir dans un résumé. */
const CHAMPS_INTERDITS = [
  "id",
  "tjmVendu",
  "coutJournalier",
  "marge",
  "ca",
  "chiffreAffaires",
  "hno",
  "hnoMensuels",
  "demarragePrevuLe",
  "demarrageReelLe",
  "finPrevueLe",
  "finReelleLe",
  "finQuiFaitFoi",
  "candidatId",
  "compteId",
  "missionId",
];

async function deuxSocietes() {
  const sofia = await creerUtilisateur("MANAGER", { prenom: "Sofia" });
  await rattacherA(sofia.id, "consulting");
  const bm = await creerUtilisateur("MANAGER", { prenom: "Bastien" });
  await rattacherA(bm.id, "mistral");

  const atlas = await db.compte.create({ data: { nom: "Atlas Conseil", entite: "consulting", proprietaireId: sofia.id } });
  const besoin = await creerBesoinEnBase({ compteId: atlas.id, proprietaireId: sofia.id, entite: "consulting" });
  await db.besoin.update({ where: { id: besoin.id }, data: { titre: "Architecte cloud" } });
  const awa = await db.candidat.create({
    data: { prenom: "Awa", nom: "Diop", cleNom: "awa-diop", statut: "CONSULTANT", proprietaireId: sofia.id, entite: "consulting" },
  });
  const ailleurs = await creerMissionEnBase({
    candidatId: awa.id,
    compteId: atlas.id,
    besoinId: besoin.id,
    proprietaireId: sofia.id,
    entite: "consulting",
    tjmVendu: TJM,
    coutJournalier: COUT,
    demarragePrevuLe: new Date("2026-03-04T00:00:00"),
    finPrevueLe: new Date("2027-05-06T00:00:00"),
  });
  await db.hnoMensuel.create({ data: { missionId: ailleurs.id, mois: "2026-11", factureEnPlusCentimes: HNO_FACTURE, payeEnPlusCentimes: 12_345 } });

  // Une mission CONSULTING encore « à démarrer » : pas en cours, pas dans le résumé.
  const zoe = await db.candidat.create({
    data: { prenom: "Zoé", nom: "Prévue", cleNom: "zoe-prevue", statut: "CONSULTANT", proprietaireId: sofia.id, entite: "consulting" },
  });
  const besoin2 = await creerBesoinEnBase({ compteId: atlas.id, proprietaireId: sofia.id, entite: "consulting" });
  await creerMissionEnBase({ candidatId: zoe.id, compteId: atlas.id, besoinId: besoin2.id, proprietaireId: sofia.id, entite: "consulting", statut: "A_DEMARRER" });

  // Sa propre mission, chez MISTRAL.
  const borea = await db.compte.create({ data: { nom: "Boréa Industrie", entite: "mistral", proprietaireId: bm.id } });
  const besoinBm = await creerBesoinEnBase({ compteId: borea.id, proprietaireId: bm.id, entite: "mistral" });
  const leo = await db.candidat.create({
    data: { prenom: "Léo", nom: "Garnier", cleNom: "leo-garnier", statut: "CONSULTANT", proprietaireId: bm.id, entite: "mistral" },
  });
  const sienne = await creerMissionEnBase({ candidatId: leo.id, compteId: borea.id, besoinId: besoinBm.id, proprietaireId: bm.id, entite: "mistral", tjmVendu: 640 });

  return {
    sofia,
    bm,
    ailleurs,
    sienne,
    contexteBm: contexteDUn(bm, { societes: societesDe("mistral"), entite: "mistral" }),
    contexteSofia: contexteDUn(sofia, { societes: societesDe("consulting"), entite: "consulting" }),
  };
}

describe("missions du groupe : l'existence se voit, le détail non", () => {
  it("un BM d'une société voit le NOMBRE et le RÉSUMÉ des missions d'une autre société", async () => {
    const d = await deuxSocietes();
    const groupe = await lireMissionsDuGroupe(d.contexteBm);

    const consulting = groupe.parSociete.find((ligne) => ligne.societe === "consulting");
    expect(consulting).toMatchObject({ missions: 1, consultants: 1 });
    expect(groupe.parSociete.find((ligne) => ligne.societe === "mistral")).toMatchObject({ missions: 1, consultants: 1 });

    expect(groupe.ailleurs).toEqual([
      { societe: "consulting", societeNom: expect.any(String), client: "Atlas Conseil", consultant: "Awa Diop", intitule: "Architecte cloud" },
    ]);
  });

  it("il ne voit JAMAIS le TJM, le coût, la marge, le CA, les HNO ni les dates", async () => {
    const d = await deuxSocietes();
    const groupe = await lireMissionsDuGroupe(d.contexteBm);
    const consultants = await lireConsultantsEnMissionAilleurs(d.contexteBm);
    for (const ligne of [...groupe.ailleurs, ...consultants]) {
      for (const champ of CHAMPS_INTERDITS) expect(Object.keys(ligne), champ).not.toContain(champ);
    }
    // Le code et le nom d'une SOCIÉTÉ ne sont pas cherchés : ils viennent de la
    // table des sociétés, qui ne porte ni TJM ni date, et les sociétés que
    // d'autres fichiers de tests laissent en base ont un code aléatoire
    // (« p037513518 ») qui contient parfois « 751 » — un faux positif.
    const sansSocietes = {
      groupe: groupe.groupe,
      parSociete: groupe.parSociete.map(({ missions, consultants: nombre }) => ({ missions, consultants: nombre })),
      ailleurs: groupe.ailleurs.map(({ societe: _code, societeNom: _nom, ...reste }) => reste),
      consultants: consultants.map(({ societe: _code, societeNom: _nom, ...reste }) => reste),
    };
    const tout = JSON.stringify(sansSocietes);
    for (const trace of [String(TJM), String(COUT), String(HNO_FACTURE), "12345", "2026-03-04", "2027-05-06", d.ailleurs.id]) {
      expect(tout, trace).not.toContain(trace);
    }
  });

  it("la fiche complète d'une mission hors rattachement reste inaccessible", async () => {
    const d = await deuxSocietes();
    attendreEchec(await lireFicheMission(d.ailleurs.id, d.contexteBm));
  });

  it("le détail des missions du rattachement est inchangé", async () => {
    const d = await deuxSocietes();
    const siennes = await listerMissions({ portee: "groupe" }, d.contexteBm);
    expect(siennes.map((mission) => mission.id)).toEqual([d.sienne.id]);
    expect(siennes[0]?.tjmVendu).toBe(640);
    // Ce qu'il peut ouvrir n'est pas répété en résumé.
    const groupe = await lireMissionsDuGroupe(d.contexteBm);
    expect(groupe.ailleurs.map((ligne) => ligne.client)).not.toContain("Boréa Industrie");

    // Dans l'autre sens : Sofia lit sa mission en détail, et celle du BM en résumé.
    const deSofia = await lireMissionsDuGroupe(d.contexteSofia);
    expect(deSofia.ailleurs.map((ligne) => ligne.client)).toEqual(["Boréa Industrie"]);
    const deSofiaDetail = await listerMissions({ portee: "groupe", statut: "EN_COURS" }, d.contexteSofia);
    expect(deSofiaDetail.map((mission) => mission.id)).toEqual([d.ailleurs.id]);
    expect(deSofiaDetail[0]?.tjmVendu).toBe(TJM);
  });

  it("Consultants : le consultant en mission ailleurs apparaît « chez <client> (<société>) », sans chiffre", async () => {
    const d = await deuxSocietes();
    const lignes = await lireConsultantsEnMissionAilleurs(d.contexteBm);
    expect(lignes).toEqual([{ consultant: "Awa Diop", client: "Atlas Conseil", societe: "consulting", societeNom: expect.any(String) }]);
    // Son propre consultant est dans la liste ordinaire, pas ici ; la recherche s'applique.
    expect(await lireConsultantsEnMissionAilleurs(d.contexteBm, { recherche: "Garnier" })).toEqual([]);
    expect(await lireConsultantsEnMissionAilleurs(d.contexteBm, { societe: "mistral" })).toEqual([]);
  });

  it("le cas de la recette du 19/12 : un BM Consulting SANS mission voit la seule mission Mistral en cours, portée par un Founder", async () => {
    const louis = await creerUtilisateur("COSMIC_FOUNDER", { prenom: "Louis" });
    const bm = await creerUtilisateur("MANAGER", { prenom: "Clara" });
    await rattacherA(bm.id, "consulting");
    const compte = await db.compte.create({ data: { nom: "Les Entrepreneurs", entite: "mistral", proprietaireId: louis.id } });
    const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: louis.id, entite: "mistral" });
    const joel = await db.candidat.create({
      data: { prenom: "Joël", nom: "Roy", cleNom: "joel-roy", statut: "CONSULTANT", proprietaireId: louis.id, entite: "mistral" },
    });
    await creerMissionEnBase({ candidatId: joel.id, compteId: compte.id, besoinId: besoin.id, proprietaireId: louis.id, entite: "mistral" });

    for (const entite of ["consulting", "mistral"] as const) {
      const contexte = contexteDUn(bm, { societes: societesDe("consulting"), entite });
      expect(await listerMissions({ portee: "groupe" }, contexte)).toEqual([]);
      const groupe = await lireMissionsDuGroupe(contexte);
      expect(groupe.parSociete.find((ligne) => ligne.societe === "mistral"), entite).toMatchObject({ missions: 1, consultants: 1 });
      expect(groupe.parSociete.find((ligne) => ligne.societe === "consulting"), entite).toMatchObject({ missions: 0, consultants: 0 });
      expect(groupe.ailleurs.map((ligne) => ligne.client), entite).toEqual(["Les Entrepreneurs"]);
      expect(groupe.groupe, entite).toEqual({ missions: 1, consultants: 1 });
      // Le groupe est EXACTEMENT la somme de ses sociétés.
      expect(groupe.groupe.missions).toBe(groupe.parSociete.reduce((t, l) => t + l.missions, 0));
      expect(groupe.groupe.consultants).toBe(groupe.parSociete.reduce((t, l) => t + l.consultants, 0));
    }
  });

  it("chaque société figure au comptage, même à zéro : la carte ne disparaît jamais pour un BM sans mission", async () => {
    // Aucune mission EN COURS dans tout le groupe : avant le correctif du
    // 19/12/2026, `parSociete` revenait VIDE et l'écran retirait la carte.
    const bm = await creerUtilisateur("MANAGER", { prenom: "Clara" });
    await rattacherA(bm.id, "consulting");
    const groupe = await lireMissionsDuGroupe(contexteDUn(bm, { societes: societesDe("consulting"), entite: "consulting" }));
    const codes = groupe.parSociete.map((ligne) => ligne.societe);
    expect(codes).toEqual(expect.arrayContaining(["mistral", "consulting"]));
    expect(codes).not.toContain("groupe");
    for (const ligne of groupe.parSociete) expect(ligne, ligne.societe).toMatchObject({ missions: 0, consultants: 0 });
    expect(groupe.ailleurs).toEqual([]);
  });

  it("personne de connecté : rien du tout", async () => {
    await deuxSocietes();
    const anonyme = contexteDe(null as unknown as string);
    expect(await lireMissionsDuGroupe({ ...anonyme, utilisateurId: null } as never)).toEqual({ groupe: { missions: 0, consultants: 0 }, parSociete: [], ailleurs: [] });
    expect(await lireConsultantsEnMissionAilleurs({ ...anonyme, utilisateurId: null } as never)).toEqual([]);
  });
});
