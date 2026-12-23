/**
 * =============================================================================
 *  Objectifs en cascade (décision de Louis du 09/12/2026)
 * =============================================================================
 *  objectif du PÉRIMÈTRE = MA PART PERSO + somme des périmètres des N-1. Le
 *  N+1 fixe le périmètre, la personne choisit sa part perso, rien ne bloque.
 *  L'entonnoir se déduit du R+ par les taux de la société ; une valeur
 *  saisie n'est jamais recalculée. Chaque règle est éprouvée dans les deux
 *  sens.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import {
  amontNecessaire,
  calculerCascadePersonne,
  deduireEntonnoir,
  etatRepartition,
  phraseRepartition,
  retenirTaux,
  tetesDeLaSociete,
  TAUX_PAR_DEFAUT,
} from "@/lib/objectifs-cascade";
import { enNombre, repartirObjectifs } from "@/lib/rythmes-objectifs";
import * as objectifs from "@/lib/services/objectifs";
import * as cascade from "@/lib/services/objectifs-cascade";
import { db } from "@/lib/db";
import { attendreEchec, attendreReussite, contexteDUn, creerUtilisateur, rattacherA } from "../outils";

/** Mi-décembre 2025 : janvier 2026 est ouvert à la saisie. */
const AVANT_2026 = new Date(2025, 11, 15, 10);
const JANVIER = "2026-01-01";

const n = (valeur: number) => BigInt(valeur);

// =============================================================================
//  Le calcul, sans base
// =============================================================================

describe("le calcul pur de la cascade", () => {
  const taux = retenirTaux({}, null);

  it("propose l'entonnoir depuis le R+, arrondi au-dessus, et garde ce qui est saisi", () => {
    // 10 R+ à 30 % → 34 RT ; 34 RT à 40 % → 85 CV ; …
    const propose = deduireEntonnoir({ R_PLUS: n(10) }, taux);
    expect(propose.R_PLUS).toEqual({ valeur: n(10), proposee: false });
    expect(propose.RT).toEqual({ valeur: amontNecessaire(n(10), TAUX_PAR_DEFAUT.RT_R_PLUS), proposee: true });
    expect(propose.RT!.valeur).toBe(n(34));

    // Un RT SAISI n'est pas recalculé, et ce qui est en dessous part de lui.
    const avecRt = deduireEntonnoir({ R_PLUS: n(10), RT: n(20) }, taux);
    expect(avecRt.RT).toEqual({ valeur: n(20), proposee: false });
    expect(avecRt.CV_ENVOYE!.valeur).toBe(n(50));
  });

  it("un taux changé change les propositions, jamais les valeurs saisies", () => {
    const avant = deduireEntonnoir({ R_PLUS: n(6), CV_ENVOYE: n(30) }, taux);
    const apres = deduireEntonnoir(
      { R_PLUS: n(6), CV_ENVOYE: n(30) },
      retenirTaux({ RT_R_PLUS: 500, BESOIN_CV: 1000 }, null),
    );
    expect(avant.RT!.valeur).toBe(n(20));
    expect(apres.RT!.valeur).toBe(n(12)); // proposé : suit le taux
    expect(apres.CV_ENVOYE).toEqual({ valeur: n(30), proposee: false }); // saisi : ne bouge pas
    expect(apres.BESOIN!.valeur).toBe(n(30)); // proposé depuis le CV saisi, au nouveau taux
  });

  it("sans N-1, la part perso EST le périmètre", () => {
    const seul = calculerCascadePersonne({ saisies: { R_PLUS: { perimetre: n(4), perso: null } }, n1: [], taux });
    expect(seul.R_PLUS).toEqual({ perimetre: { valeur: n(4), proposee: false }, perso: { valeur: n(4), proposee: false } });
  });

  it("avec des N-1, le périmètre est la SOMME de la part perso et des N-1 — un périmètre tapé ne se lit plus (23/12/2026)", () => {
    const n1 = [{ R_PLUS: { valeur: n(3), proposee: false } }, { R_PLUS: { valeur: n(4), proposee: false } }];
    // Un périmètre tapé avant la décision (10) est ignoré : la somme fait foi.
    const somme = calculerCascadePersonne({ saisies: { R_PLUS: { perimetre: n(10), perso: n(2) } }, n1, taux });
    expect(somme.R_PLUS).toEqual({ perimetre: { valeur: n(9), proposee: false }, perso: { valeur: n(2), proposee: false } });
    // Sans part perso : elle est vide, et la somme est celle des N-1.
    const sansPerso = calculerCascadePersonne({ saisies: { R_PLUS: { perimetre: n(10), perso: null } }, n1, taux });
    expect(sansPerso.R_PLUS).toEqual({ perimetre: { valeur: n(7), proposee: false }, perso: null });
    // Une part perso seule, sans rien chez les N-1 : le périmètre la vaut.
    const persoSeule = calculerCascadePersonne({ saisies: { R_PLUS: { perimetre: null, perso: n(5) } }, n1: [{}], taux });
    expect(persoSeule.R_PLUS.perimetre).toEqual({ valeur: n(5), proposee: false });
    // L'entonnoir se déduit ligne par ligne, et la somme suit : RT = RT perso + RT des N-1.
    const entonnoir = calculerCascadePersonne({
      saisies: { R_PLUS: { perimetre: null, perso: n(3) } },
      n1: [deduireEntonnoir({ R_PLUS: n(6) }, taux)],
      taux,
    });
    expect(entonnoir.RT.perimetre!.valeur).toBe(n(10) + n(20));
    expect(entonnoir.RT.perimetre!.proposee).toBe(true);
    // Rien nulle part : pas d'objectif, plutôt qu'un zéro.
    expect(calculerCascadePersonne({ saisies: {}, n1: [{}], taux }).R_PLUS).toEqual({ perimetre: null, perso: null });
  });

  it("le badge dit non réparti, au-dessus ou tout réparti", () => {
    expect(phraseRepartition(etatRepartition(10, 7), "R+")).toBe("3 R+ non répartis");
    expect(phraseRepartition(etatRepartition(10, 12), "R+")).toBe("2 R+ au-dessus de l'objectif");
    expect(phraseRepartition(etatRepartition(10, 10), "R+")).toBe("Tout réparti");
    expect(etatRepartition(null, 4)).toEqual({ etat: "SANS_OBJECTIF" });
  });

  it("un taux réel demande assez de faits, sinon le défaut", () => {
    const reels = retenirTaux({}, { RT: 20, R_PLUS: 5, COLD_CALL: 2, RDV: 1 });
    expect(reels.RT_R_PLUS).toEqual({ pourMille: 250, source: "REEL", reelPourMille: 250 });
    // Deux calls ne font pas une mesure : le défaut, et aucun réel (23/12/2026).
    expect(reels.CALL_RDV).toEqual({ pourMille: TAUX_PAR_DEFAUT.CALL_RDV, source: "DEFAUT", reelPourMille: null });
    expect(retenirTaux({ RT_R_PLUS: 400 }, { RT: 20, R_PLUS: 5 }).RT_R_PLUS.source).toBe("SAISI");
  });

  it("les têtes d'une société : celles dont le responsable n'y est pas", () => {
    const personnes = [
      { id: "louis", responsableId: null, actif: true, societes: ["groupe"] },
      { id: "thomas", responsableId: "louis", actif: true, societes: ["mistral"] },
      { id: "ines", responsableId: "thomas", actif: true, societes: ["mistral"] },
      { id: "sofia", responsableId: "louis", actif: true, societes: ["consulting"] },
    ];
    expect(tetesDeLaSociete(personnes, "mistral")).toEqual(["thomas"]);
    expect(tetesDeLaSociete(personnes, "consulting")).toEqual(["sofia"]);
  });
});

// =============================================================================
//  Le service, en base
// =============================================================================

/** Un Founder, un Business Manager qui a une équipe, et deux BM sans équipe. */
async function equipe() {
  const founder = await creerUtilisateur("FOUNDER");
  const chef = await creerUtilisateur("MANAGER", { responsableId: founder.id, prenom: "Chef" });
  const [ines, nour] = await Promise.all([
    creerUtilisateur("MANAGER", { responsableId: chef.id, prenom: "Inès" }),
    creerUtilisateur("MANAGER", { responsableId: chef.id, prenom: "Nour" }),
  ]);
  for (const personne of [chef, ines, nour]) await rattacherA(personne.id, "mistral");
  return { founder, chef, ines, nour };
}

const perimetre = (ctx: ReturnType<typeof contexteDUn>, utilisateurId: string, indicateur: string, cible: string) =>
  objectifs.fixerObjectif(
    { utilisateurId, periodicite: "MOIS", debutPeriode: JANVIER, indicateur, cible, prospectsSeulement: false },
    ctx,
    AVANT_2026,
  );
const partPerso = (ctx: ReturnType<typeof contexteDUn>, indicateur: string, cible: string) =>
  objectifs.fixerPartPerso({ periodicite: "MOIS", debutPeriode: JANVIER, indicateur, cible }, ctx, AVANT_2026);
const lireEcran = async (ctx: ReturnType<typeof contexteDUn>, personne?: string): Promise<cascade.CascadeDeLaPeriode> => {
  const lu = await cascade.lireCascade({ periodicite: "MOIS", debutPeriode: JANVIER, personne }, ctx, AVANT_2026);
  if (!lu.succes) throw new Error(lu.message);
  return lu.donnees;
};

describe("la répartition d'un périmètre", () => {
  it("« Total du périmètre » = part perso + N-1, en lecture seule, et suit chaque ligne", async () => {
    const { founder, chef, ines, nour } = await equipe();
    attendreReussite(await perimetre(contexteDUn(chef), ines.id, "R_PLUS", "4"));
    attendreReussite(await perimetre(contexteDUn(chef), nour.id, "R_PLUS", "3"));
    attendreReussite(await partPerso(contexteDUn(chef), "R_PLUS", "3"));

    let ecran = await lireEcran(contexteDUn(chef));
    expect(ecran.tableau!.perimetre.R_PLUS).toMatchObject({ valeur: 10, proposee: false, modifiable: false });
    expect(ecran.tableau!.perso!.R_PLUS).toMatchObject({ valeur: 3, proposee: false, modifiable: true });
    expect(ecran.tableau!.total!.R_PLUS).toEqual({ valeur: 10, somme: 10 });

    // Une ligne change, le total suit — sans rien taper sur lui.
    attendreReussite(await perimetre(contexteDUn(chef), ines.id, "R_PLUS", "9"));
    ecran = await lireEcran(contexteDUn(chef));
    expect(ecran.tableau!.total!.R_PLUS).toEqual({ valeur: 15, somme: 15 });

    // Le total ne se tape plus, même par un Founder : il dirait autre chose que la somme.
    const refus = attendreEchec(await perimetre(contexteDUn(founder), chef.id, "R_PLUS", "20"));
    expect(refus.code).toBe("ETAT");
    expect(refus.message).toContain("somme");
    expect((await lireEcran(contexteDUn(founder), chef.id)).tableau!.perimetre.R_PLUS.modifiable).toBe(false);
  });

  it("un périmètre tapé AVANT la décision ne diverge plus : la somme le remplace à la lecture", async () => {
    const { chef, ines } = await equipe();
    attendreReussite(await perimetre(contexteDUn(chef), ines.id, "R_PLUS", "4"));
    attendreReussite(await partPerso(contexteDUn(chef), "R_PLUS", "1"));
    // Une ancienne cible de 20, posée directement en base comme avant le 23/12/2026.
    const annuel = await db.objectifAnnuel.findFirstOrThrow({
      where: { utilisateurId: chef.id, indicateur: "R_PLUS", annee: 2026 },
      orderBy: { id: "asc" },
    });
    await db.objectifMensuel.update({ where: { objectifId_mois: { objectifId: annuel.id, mois: 1 } }, data: { valeur: BigInt(20) } });
    const lus = await objectifs.lireObjectifsSurPeriode({ utilisateurIds: [chef.id], debut: JANVIER, fin: "2026-01-31", indicateurs: ["R_PLUS"] });
    expect(enNombre(lus[0].cible)).toBe(5);
    expect((await lireEcran(contexteDUn(chef))).tableau!.total!.R_PLUS.valeur).toBe(5);
  });

  it("un BM sans équipe : son périmètre est sa part perso, et il ne la choisit pas", async () => {
    const { chef, ines } = await equipe();
    attendreReussite(await perimetre(contexteDUn(chef), ines.id, "R_PLUS", "4"));
    const ecran = await lireEcran(contexteDUn(ines));
    expect(ecran.tableau!.perso).toBeNull();
    expect(ecran.tableau!.total).toBeNull();
    expect(ecran.tableau!.perimetre.R_PLUS.valeur).toBe(4);
    attendreEchec(await partPerso(contexteDUn(ines), "R_PLUS", "2"));

    // Lu par le tableau de bord : « Moi » = la part perso = le périmètre.
    const lus = await objectifs.lireObjectifsSurPeriode({ utilisateurIds: [ines.id], debut: JANVIER, fin: "2026-01-31", indicateurs: ["R_PLUS"] });
    const [reparti] = repartirObjectifs(lus, new Map());
    expect([reparti.cible, reparti.part]).toEqual([4, 4]);
  });

  it("un N-1 sans équipe ne change pas l'objectif que son N+1 lui a fixé ; le N+1, si", async () => {
    const { chef, ines } = await equipe();
    attendreReussite(await perimetre(contexteDUn(chef), ines.id, "R_PLUS", "10"));
    attendreEchec(await perimetre(contexteDUn(ines), ines.id, "R_PLUS", "8"));
    attendreReussite(await perimetre(contexteDUn(chef), ines.id, "R_PLUS", "8"));
    expect((await lireEcran(contexteDUn(ines))).tableau!.perimetre.R_PLUS.valeur).toBe(8);
  });

  it("le tableau de bord lit la part perso pour « Moi », le périmètre pour « Moi + mon équipe »", async () => {
    const { chef, ines } = await equipe();
    attendreReussite(await perimetre(contexteDUn(chef), ines.id, "R_PLUS", "4"));
    attendreReussite(await partPerso(contexteDUn(chef), "R_PLUS", "1"));
    const lus = await objectifs.lireObjectifsSurPeriode({
      utilisateurIds: [chef.id, ines.id],
      debut: JANVIER,
      fin: "2026-01-31",
      indicateurs: ["R_PLUS"],
    });
    const sien = repartirObjectifs(lus, new Map([[chef.id, [ines.id]]])).find((o) => o.utilisateurId === chef.id)!;
    // Le périmètre est la somme : 1 + 4, rien de « non réparti ».
    expect([sien.cible, sien.part, sien.reparti, sien.nonReparti]).toEqual([5, 1, 4, 0]);
  });

  it("on n'ouvre la répartition que de son équipe", async () => {
    const { chef, ines, nour } = await equipe();
    const autre = await creerUtilisateur("MANAGER");
    expect((await lireEcran(contexteDUn(chef), ines.id)).tableau!.titulaire.id).toBe(ines.id);
    // Hors de son équipe : on retombe sur la sienne.
    expect((await lireEcran(contexteDUn(nour), autre.id)).tableau!.titulaire.id).toBe(nour.id);
  });
});

describe("l'entonnoir proposé et les taux de la société", () => {
  it("un taux changé recalcule les propositions, jamais une valeur saisie", async () => {
    const { founder, chef, ines } = await equipe();
    attendreReussite(await perimetre(contexteDUn(chef), ines.id, "R_PLUS", "5"));
    attendreReussite(await perimetre(contexteDUn(chef), ines.id, "CV_ENVOYE", "40"));
    attendreReussite(await cascade.fixerTauxEntonnoir({ societe: "mistral", transition: "RT_R_PLUS", pourcentage: "50" }, contexteDUn(founder)));

    const lire = async () =>
      new Map(
        (
          await objectifs.lireObjectifsSurPeriode({ utilisateurIds: [ines.id], debut: JANVIER, fin: "2026-01-31", maintenant: AVANT_2026 })
        ).map((o) => [o.indicateur, { valeur: enNombre(o.cible), proposee: o.proposee }]),
      );
    let lus = await lire();
    expect(lus.get("RT")).toEqual({ valeur: 10, proposee: true });
    expect(lus.get("CV_ENVOYE")).toEqual({ valeur: 40, proposee: false });

    attendreReussite(await cascade.fixerTauxEntonnoir({ societe: "mistral", transition: "RT_R_PLUS", pourcentage: "25" }, contexteDUn(founder)));
    lus = await lire();
    expect(lus.get("RT")).toEqual({ valeur: 20, proposee: true });
    expect(lus.get("CV_ENVOYE")).toEqual({ valeur: 40, proposee: false });

    // Vidé, le taux revient au réel ou au défaut.
    attendreReussite(await cascade.fixerTauxEntonnoir({ societe: "mistral", transition: "RT_R_PLUS", pourcentage: "" }, contexteDUn(founder)));
    expect((await lire()).get("RT")).toEqual({ valeur: Number(amontNecessaire(n(5), TAUX_PAR_DEFAUT.RT_R_PLUS)), proposee: true });
  });

  it("seuls les Founders fixent l'objectif et les taux d'une société", async () => {
    const { founder, chef } = await equipe();
    attendreEchec(await cascade.fixerTauxEntonnoir({ societe: "mistral", transition: "RT_R_PLUS", pourcentage: "50" }, contexteDUn(chef)));
    attendreEchec(
      await cascade.fixerObjectifSociete({ societe: "mistral", debutPeriode: JANVIER, indicateur: "R_PLUS", cible: "10" }, contexteDUn(chef), AVANT_2026),
    );
    // Le Groupe n'a pas d'objectif à lui.
    attendreEchec(
      await cascade.fixerObjectifSociete({ societe: "groupe", debutPeriode: JANVIER, indicateur: "R_PLUS", cible: "10" }, contexteDUn(founder), AVANT_2026),
    );
    attendreReussite(
      await cascade.fixerObjectifSociete({ societe: "mistral", debutPeriode: JANVIER, indicateur: "R_PLUS", cible: "10" }, contexteDUn(founder), AVANT_2026),
    );
    attendreReussite(
      await cascade.fixerObjectifSociete({ societe: "mistral", debutPeriode: JANVIER, indicateur: "COLD_CALL", cible: "2000" }, contexteDUn(founder), AVANT_2026),
    );

    const pourLeFounder = await lireEcran(contexteDUn(founder));
    const mistral = pourLeFounder.bandeaux.find((b) => b.code === "mistral")!;
    expect(mistral.modifiable).toBe(true);
    expect(mistral.etapes.find((e) => e.colonne === "R_PLUS")).toMatchObject({ objectif: 10, proposee: false });
    expect(mistral.etapes.find((e) => e.colonne === "COLD_CALL")).toMatchObject({ objectif: 2000, proposee: false });
    expect(mistral.etapes.find((e) => e.colonne === "RT")!.proposee).toBe(true);
    // Le chef de Mistral en est la seule tête, sans objectif : 10 non répartis.
    expect(mistral.repartition!.phrase).toBe("10 R+ non répartis");

    // Le BM voit le bandeau de SA société, en lecture seule.
    const pourLeBm = await lireEcran(contexteDUn(chef));
    expect(pourLeBm.bandeaux.map((b) => b.code)).toEqual(["mistral"]);
    expect(pourLeBm.bandeaux[0].modifiable).toBe(false);
  });

  it("la semaine se déduit du mois, arrondie au-dessus, et se modifie par saisie", async () => {
    const { chef, ines } = await equipe();
    attendreReussite(await perimetre(contexteDUn(chef), ines.id, "R_PLUS", "9"));
    // Janvier 2026 compte cinq semaines (jeudis 1, 8, 15, 22, 29) : 9 ÷ 5 → 2.
    const semaine = async () =>
      (await objectifs.lireObjectifsSurPeriode({ utilisateurIds: [ines.id], debut: "2026-01-12", fin: "2026-01-18", indicateurs: ["R_PLUS"] }))[0];
    expect(enNombre((await semaine()).cible)).toBe(2);
    expect((await semaine()).proposee).toBe(true);
    attendreReussite(
      await objectifs.fixerObjectif(
        { utilisateurId: ines.id, periodicite: "SEMAINE", debutPeriode: "2026-01-12", indicateur: "R_PLUS", cible: "3", prospectsSeulement: false },
        contexteDUn(chef),
        AVANT_2026,
      ),
    );
    expect(enNombre((await semaine()).cible)).toBe(3);
    expect((await semaine()).proposee).toBe(false);
  });
});

// =============================================================================
//  Le sens et la période (décisions de Louis du 10/12/2026)
// =============================================================================

describe("le bandeau suit le sens du tableau, et la période change les chiffres", () => {
  const lirePeriode = async (ctx: ReturnType<typeof contexteDUn>, periodicite: string, debutPeriode: string) => {
    const lu = await cascade.lireCascade({ periodicite, debutPeriode }, ctx, AVANT_2026);
    if (!lu.succes) throw new Error(lu.message);
    return lu.donnees;
  };

  it("de gauche à droite : R+ → RT → CV envoyés → Besoins → RDV → P+ → Calls, partout", async () => {
    const { founder } = await equipe();
    const ecran = await lirePeriode(contexteDUn(founder), "MOIS", JANVIER);
    const attendu = ["R_PLUS", "RT", "CV_ENVOYE", "BESOIN", "RDV", "P_PLUS", "COLD_CALL"];
    expect(ecran.colonnes.map((c) => c.colonne)).toEqual(attendu);
    for (const bandeau of ecran.bandeaux) expect(bandeau.etapes.map((e) => e.colonne)).toEqual(attendu);
    // Et pas l'ancien sens, des calls vers le R+.
    expect(ecran.bandeaux[0]!.etapes[0]!.colonne).not.toBe("COLD_CALL");
  });

  it("Semaine, Mois et Année ne montrent pas le même objectif : l'année est la somme des mois", async () => {
    const { founder } = await equipe();
    const fixer = (debutPeriode: string, cible: string) =>
      cascade.fixerObjectifSociete({ societe: "mistral", debutPeriode, indicateur: "R_PLUS", cible }, contexteDUn(founder), AVANT_2026);
    attendreReussite(await fixer(JANVIER, "10"));
    attendreReussite(await fixer("2026-02-01", "6"));
    const rPlus = (ecran: cascade.CascadeDeLaPeriode) =>
      ecran.bandeaux.find((b) => b.code === "mistral")!.etapes.find((e) => e.colonne === "R_PLUS")!.objectif;

    expect(rPlus(await lirePeriode(contexteDUn(founder), "MOIS", JANVIER))).toBe(10);
    expect(rPlus(await lirePeriode(contexteDUn(founder), "MOIS", "2026-02-01"))).toBe(6);
    expect(rPlus(await lirePeriode(contexteDUn(founder), "ANNEE", JANVIER))).toBe(16);
    expect(rPlus(await lirePeriode(contexteDUn(founder), "TRIMESTRE", JANVIER))).toBe(16);
    // Une semaine de janvier (5 semaines) : 10 ÷ 5 = 2.
    expect(rPlus(await lirePeriode(contexteDUn(founder), "SEMAINE", "2026-01-12"))).toBe(2);
  });

  it("« Cette semaine » ne se répète pas en vue Semaine, et reste aux autres vues", async () => {
    const { founder } = await equipe();
    const semaine = await lirePeriode(contexteDUn(founder), "SEMAINE", "2026-01-12");
    expect(semaine.bandeaux.every((b) => b.semaine === null)).toBe(true);
    const mois = await lirePeriode(contexteDUn(founder), "MOIS", JANVIER);
    expect(mois.bandeaux.some((b) => b.semaine !== null)).toBe(true);
  });
});

// =============================================================================
//  Qui saisit quoi (décisions de Louis du 10/12/2026)
// =============================================================================

describe("la saisie directe : les Founders partout, les autres entre leurs N-1", () => {
  const objectifSociete = (ctx: ReturnType<typeof contexteDUn>, societe: string, indicateur: string, cible: string) =>
    cascade.fixerObjectifSociete({ societe, debutPeriode: JANVIER, indicateur, cible }, ctx, AVANT_2026);
  const partPersoDe = (ctx: ReturnType<typeof contexteDUn>, utilisateurId: string, cible: string) =>
    objectifs.fixerPartPerso({ utilisateurId, periodicite: "MOIS", debutPeriode: JANVIER, indicateur: "R_PLUS", cible }, ctx, AVANT_2026);

  it("un Founder saisit l'objectif de TOUTES les sociétés, journalisé ; un BM aucune", async () => {
    const { founder, chef } = await equipe();
    const cosmic = await creerUtilisateur("COSMIC_FOUNDER");
    for (const societe of ["mistral", "consulting"]) {
      attendreReussite(await objectifSociete(contexteDUn(founder), societe, "R_PLUS", "8"));
      attendreReussite(await objectifSociete(contexteDUn(cosmic), societe, "COLD_CALL", "1500"));
      // Et le BM, rattaché aux deux, n'en saisit aucune.
      const refus = attendreEchec(await objectifSociete(contexteDUn(chef), societe, "R_PLUS", "9"));
      expect(refus.code).toBe("DROIT");
    }
    // Chaque saisie a sa ligne au journal, au nom de qui l'a faite.
    const lignes = await db.objectifSociete.findMany({ where: { annee: 2026, mois: 1 }, orderBy: { id: "asc" } });
    expect(lignes).toHaveLength(4);
    const journal = await db.journalModification.findMany({
      where: { objet: "OBJECTIF_SOCIETE", objetId: { in: lignes.map((l) => l.id) } },
      orderBy: { id: "asc" },
    });
    expect(new Set(journal.map((j) => j.objetId)).size).toBe(4);
    expect(new Set(journal.map((j) => j.auteurId))).toEqual(new Set([founder.id, cosmic.id]));

    // À l'écran : chaque bandeau se saisit pour le Founder, aucun pour le BM.
    const pourLeFounder = await lireEcran(contexteDUn(founder));
    expect(pourLeFounder.bandeaux.length).toBeGreaterThanOrEqual(2);
    expect(pourLeFounder.bandeaux.every((b) => b.modifiable)).toBe(true);
    expect((await lireEcran(contexteDUn(chef))).bandeaux.every((b) => !b.modifiable)).toBe(true);
    // En « voir comme », même un Founder est en lecture seule.
    const observe = contexteDUn(founder, { observateur: { utilisateurId: cosmic.id, prenom: "C", nom: "F", depuisLe: new Date() } });
    expect((await lireEcran(observe)).bandeaux.every((b) => !b.modifiable)).toBe(true);
  });

  it("R+ et Calls se tapent, une étape du milieu se reprend : saisie, elle n'est plus recalculée", async () => {
    const { founder } = await equipe();
    attendreReussite(await objectifSociete(contexteDUn(founder), "mistral", "R_PLUS", "10"));
    attendreReussite(await objectifSociete(contexteDUn(founder), "mistral", "COLD_CALL", "2000"));
    const etape = async (colonne: string) =>
      (await lireEcran(contexteDUn(founder))).bandeaux.find((b) => b.code === "mistral")!.etapes.find((e) => e.colonne === colonne)!;
    expect(await etape("RT")).toMatchObject({ objectif: 34, proposee: true });

    attendreReussite(await objectifSociete(contexteDUn(founder), "mistral", "RT", "25"));
    expect(await etape("RT")).toMatchObject({ objectif: 25, proposee: false });
    // Le R+ change : le RT saisi ne bouge pas, le CV proposé suit le RT.
    attendreReussite(await objectifSociete(contexteDUn(founder), "mistral", "R_PLUS", "12"));
    expect(await etape("RT")).toMatchObject({ objectif: 25, proposee: false });
    expect((await etape("CV_ENVOYE")).proposee).toBe(true);
    // Vidée, l'étape redevient proposée.
    attendreReussite(await objectifSociete(contexteDUn(founder), "mistral", "RT", ""));
    expect((await etape("RT")).proposee).toBe(true);
  });

  it("un BM répartit entre sa part et ses N-1, sans toucher à son total ni à la part d'un autre", async () => {
    const { founder, chef, ines } = await equipe();
    // Sa part et ses N-1 : oui.
    attendreReussite(await partPersoDe(contexteDUn(chef), chef.id, "4"));
    attendreReussite(await perimetre(contexteDUn(chef), ines.id, "R_PLUS", "6"));
    // Son propre total, la part perso d'un N-1, le total de son N+1 : non.
    attendreEchec(await perimetre(contexteDUn(chef), chef.id, "R_PLUS", "12"));
    expect(attendreEchec(await partPersoDe(contexteDUn(chef), ines.id, "1")).code).toBe("DROIT");
    attendreEchec(await perimetre(contexteDUn(chef), founder.id, "R_PLUS", "50"));

    const ecran = await lireEcran(contexteDUn(chef));
    expect(ecran.tableau!.perimetre.R_PLUS.modifiable).toBe(false);
    expect(ecran.tableau!.perso!.R_PLUS.modifiable).toBe(true);
    expect(ecran.tableau!.n1.every((ligne) => ligne.cases.R_PLUS.modifiable)).toBe(true);
  });

  it("un Founder agit à tous les niveaux : le total d'un N-2, la part perso d'un autre", async () => {
    const { founder, chef, ines } = await equipe();
    // Inès est une N-2 du Founder : il fixe son objectif quand même.
    attendreReussite(await perimetre(contexteDUn(founder), ines.id, "R_PLUS", "5"));
    // Le total du chef est une somme (23/12/2026) : il ne se tape plus.
    attendreEchec(await perimetre(contexteDUn(founder), chef.id, "R_PLUS", "12"));
    attendreReussite(await partPersoDe(contexteDUn(founder), chef.id, "3"));

    const objectif = await db.objectifAnnuel.findFirstOrThrow({
      where: { utilisateurId: chef.id, indicateur: "R_PLUS", annee: 2026 },
      orderBy: { id: "asc" },
      include: { mensuels: { where: { mois: 1 }, orderBy: { id: "asc" } } },
    });
    expect(objectif.mensuels[0]).toMatchObject({ partPerso: BigInt(3), partPersoFixeeParId: founder.id });
    const journal = await db.journalModification.findMany({
      where: { objetId: objectif.mensuels[0]!.id, auteurId: founder.id },
      orderBy: { id: "asc" },
    });
    expect(journal.length).toBeGreaterThan(0);

    // L'écran du Founder ouvert sur le chef : part perso et N-1 se saisissent ;
    // le total, somme des lignes, non.
    const ecran = await lireEcran(contexteDUn(founder), chef.id);
    expect(ecran.tableau!.titulaire.id).toBe(chef.id);
    expect(ecran.tableau!.perimetre.R_PLUS).toMatchObject({ valeur: 8, modifiable: false });
    expect(ecran.tableau!.perso!.R_PLUS).toMatchObject({ valeur: 3, modifiable: true });
    expect(ecran.tableau!.n1.every((ligne) => ligne.cases.R_PLUS.modifiable)).toBe(true);
    // Le BM ouvert sur Inès (sans équipe) : il fixe son total, pas plus.
    attendreEchec(await partPersoDe(contexteDUn(chef), ines.id, "2"));
  });
});

// =============================================================================
//  L'objectif d'une société dans TOUTES les vues (décision de Louis du 10/12/2026)
// =============================================================================

describe("l'objectif d'une société se tape en Semaine, Mois, Trimestre et Année", () => {
  const VUES = [
    { periodicite: "SEMAINE", debutPeriode: "2026-01-12", objet: "OBJECTIF_SOCIETE_PERIODE" },
    { periodicite: "MOIS", debutPeriode: JANVIER, objet: "OBJECTIF_SOCIETE" },
    { periodicite: "TRIMESTRE", debutPeriode: JANVIER, objet: "OBJECTIF_SOCIETE_PERIODE" },
    { periodicite: "ANNEE", debutPeriode: JANVIER, objet: "OBJECTIF_SOCIETE_PERIODE" },
  ] as const;
  const fixer = (ctx: ReturnType<typeof contexteDUn>, periodicite: string, debutPeriode: string, indicateur: string, cible: string) =>
    cascade.fixerObjectifSociete({ societe: "mistral", periodicite, debutPeriode, indicateur, cible }, ctx, AVANT_2026);
  const lire = async (ctx: ReturnType<typeof contexteDUn>, periodicite: string, debutPeriode: string) => {
    const lu = await cascade.lireCascade({ periodicite, debutPeriode }, ctx, AVANT_2026);
    if (!lu.succes) throw new Error(lu.message);
    return lu.donnees.bandeaux.find((b) => b.code === "mistral")!;
  };
  const etape = (bandeau: Awaited<ReturnType<typeof lire>>, colonne: string) => bandeau.etapes.find((e) => e.colonne === colonne)!;

  for (const vue of VUES) {
    it(`en vue ${vue.periodicite} : le grand chiffre se saisit, devient l'objectif de CETTE période, journalisé avec elle`, async () => {
      const { founder } = await equipe();
      expect((await lire(contexteDUn(founder), vue.periodicite, vue.debutPeriode)).modifiable).toBe(true);
      attendreReussite(await fixer(contexteDUn(founder), vue.periodicite, vue.debutPeriode, "R_PLUS", "7"));
      const bandeau = await lire(contexteDUn(founder), vue.periodicite, vue.debutPeriode);
      expect(etape(bandeau, "R_PLUS")).toMatchObject({ objectif: 7, proposee: false });
      expect(bandeau.saisies).toEqual({ R_PLUS: 7 });
      // La cascade suit la vue : le RT se déduit de CE R+ (7 à 30 % → 24).
      expect(etape(bandeau, "RT")).toMatchObject({ objectif: 24, proposee: true });
      // Calls se tape aussi, dans cette vue.
      attendreReussite(await fixer(contexteDUn(founder), vue.periodicite, vue.debutPeriode, "COLD_CALL", "300"));
      expect(etape(await lire(contexteDUn(founder), vue.periodicite, vue.debutPeriode), "COLD_CALL")).toMatchObject({ objectif: 300, proposee: false });

      // Le journal dit la période, au nom du Founder.
      const lignes = await db.journalModification.findMany({ where: { objet: vue.objet, auteurId: founder.id } });
      const periode = vue.periodicite === "MOIS" ? lignes.find((l) => l.champ === "mois") : lignes.find((l) => l.champ === "periodicite");
      expect(periode?.nouvelleValeur).toBe(vue.periodicite === "MOIS" ? "1" : vue.periodicite);
      expect(lignes.some((l) => l.champ === "valeur" && l.nouvelleValeur === "7")).toBe(true);
    });
  }

  it("une valeur tapée PRIME sur une déduite, dans les deux sens ; vidée, elle redevient déduite", async () => {
    const { founder } = await equipe();
    attendreReussite(await fixer(contexteDUn(founder), "ANNEE", JANVIER, "R_PLUS", "120"));
    // Déduits, en gris : trimestre 30, mois 10, semaine de janvier 10 ÷ 5 = 2.
    expect(etape(await lire(contexteDUn(founder), "TRIMESTRE", JANVIER), "R_PLUS")).toMatchObject({ objectif: 30, proposee: true });
    expect(etape(await lire(contexteDUn(founder), "MOIS", JANVIER), "R_PLUS")).toMatchObject({ objectif: 10, proposee: true });
    expect(etape(await lire(contexteDUn(founder), "SEMAINE", "2026-01-12"), "R_PLUS")).toMatchObject({ objectif: 2, proposee: true });

    // Janvier tapé à 20 : il prime sur sa part ; ses semaines en partent ; l'année tapée ne bouge pas.
    attendreReussite(await fixer(contexteDUn(founder), "MOIS", JANVIER, "R_PLUS", "20"));
    expect(etape(await lire(contexteDUn(founder), "MOIS", JANVIER), "R_PLUS")).toMatchObject({ objectif: 20, proposee: false });
    expect(etape(await lire(contexteDUn(founder), "SEMAINE", "2026-01-12"), "R_PLUS")).toMatchObject({ objectif: 4, proposee: true });
    expect(etape(await lire(contexteDUn(founder), "TRIMESTRE", JANVIER), "R_PLUS")).toMatchObject({ objectif: 40, proposee: true });
    expect(etape(await lire(contexteDUn(founder), "ANNEE", JANVIER), "R_PLUS")).toMatchObject({ objectif: 120, proposee: false });

    // Une semaine tapée prime sur la part du mois.
    attendreReussite(await fixer(contexteDUn(founder), "SEMAINE", "2026-01-12", "R_PLUS", "9"));
    expect(etape(await lire(contexteDUn(founder), "SEMAINE", "2026-01-12"), "R_PLUS")).toMatchObject({ objectif: 9, proposee: false });
    expect(etape(await lire(contexteDUn(founder), "MOIS", JANVIER), "R_PLUS")).toMatchObject({ objectif: 20, proposee: false });

    // Vidé, le mois redevient la part de l'année.
    attendreReussite(await fixer(contexteDUn(founder), "MOIS", JANVIER, "R_PLUS", ""));
    expect(etape(await lire(contexteDUn(founder), "MOIS", JANVIER), "R_PLUS")).toMatchObject({ proposee: true });
  });

  it("un non-Founder ne saisit dans AUCUNE vue, et son bandeau est en lecture seule", async () => {
    const { chef } = await equipe();
    for (const vue of VUES) {
      const refus = attendreEchec(await fixer(contexteDUn(chef), vue.periodicite, vue.debutPeriode, "R_PLUS", "5"));
      expect(refus.code).toBe("DROIT");
      expect((await lire(contexteDUn(chef), vue.periodicite, vue.debutPeriode)).modifiable).toBe(false);
    }
    expect(await db.objectifSocietePeriode.count({ where: { societeCode: "mistral" } })).toBe(0);
  });

  it("une période passée ne se saisit plus, et un début faux est refusé", async () => {
    const { founder } = await equipe();
    const plusTard = new Date(2026, 4, 20, 10); // 20 mai 2026
    const passe = (periodicite: string, debutPeriode: string) =>
      cascade.fixerObjectifSociete({ societe: "mistral", periodicite, debutPeriode, indicateur: "R_PLUS", cible: "5" }, contexteDUn(founder), plusTard);
    attendreEchec(await passe("SEMAINE", "2026-05-11"));
    attendreEchec(await passe("TRIMESTRE", JANVIER));
    attendreReussite(await passe("SEMAINE", "2026-05-18"));
    attendreReussite(await passe("TRIMESTRE", "2026-04-01"));
    attendreReussite(await passe("ANNEE", JANVIER));
    attendreEchec(await passe("TRIMESTRE", "2026-02-01"));
  });
});
