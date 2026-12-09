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

  it("avec des N-1, la part perso proposée est le reste, jamais sous zéro", () => {
    const n1 = [{ R_PLUS: { valeur: n(3), proposee: false } }, { R_PLUS: { valeur: n(4), proposee: false } }];
    const reste = calculerCascadePersonne({ saisies: { R_PLUS: { perimetre: n(10), perso: null } }, n1, taux });
    expect(reste.R_PLUS.perso).toEqual({ valeur: n(3), proposee: true });
    const trop = calculerCascadePersonne({ saisies: { R_PLUS: { perimetre: n(5), perso: null } }, n1, taux });
    expect(trop.R_PLUS.perso).toEqual({ valeur: n(0), proposee: true });
    const choisie = calculerCascadePersonne({ saisies: { R_PLUS: { perimetre: n(10), perso: n(0) } }, n1, taux });
    expect(choisie.R_PLUS.perso).toEqual({ valeur: n(0), proposee: false });
  });

  it("le badge dit non réparti, au-dessus ou tout réparti", () => {
    expect(phraseRepartition(etatRepartition(10, 7), "R+")).toBe("3 R+ non répartis");
    expect(phraseRepartition(etatRepartition(10, 12), "R+")).toBe("2 R+ au-dessus de l'objectif");
    expect(phraseRepartition(etatRepartition(10, 10), "R+")).toBe("Tout réparti");
    expect(etatRepartition(null, 4)).toEqual({ etat: "SANS_OBJECTIF" });
  });

  it("un taux réel demande assez de faits, sinon le défaut", () => {
    const reels = retenirTaux({}, { RT: 20, R_PLUS: 5, COLD_CALL: 2, RDV: 1 });
    expect(reels.RT_R_PLUS).toEqual({ pourMille: 250, source: "REEL" });
    expect(reels.CALL_RDV).toEqual({ pourMille: TAUX_PAR_DEFAUT.CALL_RDV, source: "DEFAUT" });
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
  it("périmètre = part perso + N-1 : tout réparti", async () => {
    const { founder, chef, ines, nour } = await equipe();
    attendreReussite(await perimetre(contexteDUn(founder), chef.id, "R_PLUS", "10"));
    attendreReussite(await perimetre(contexteDUn(chef), ines.id, "R_PLUS", "4"));
    attendreReussite(await perimetre(contexteDUn(chef), nour.id, "R_PLUS", "3"));
    attendreReussite(await partPerso(contexteDUn(chef), "R_PLUS", "3"));

    const ecran = await lireEcran(contexteDUn(chef));
    expect(ecran.tableau!.perimetre.R_PLUS).toMatchObject({ valeur: 10, proposee: false, modifiable: false });
    expect(ecran.tableau!.perso!.R_PLUS).toMatchObject({ valeur: 3, proposee: false, modifiable: true });
    expect(ecran.tableau!.total!.R_PLUS).toMatchObject({ valeur: 10, etat: { etat: "TOUT_REPARTI" } });
  });

  it("dit « non répartis » et « au-dessus », et enregistre quand même", async () => {
    const { founder, chef, ines } = await equipe();
    attendreReussite(await perimetre(contexteDUn(founder), chef.id, "R_PLUS", "10"));
    attendreReussite(await partPerso(contexteDUn(chef), "R_PLUS", "2"));
    attendreReussite(await perimetre(contexteDUn(chef), ines.id, "R_PLUS", "5"));
    expect((await lireEcran(contexteDUn(chef))).tableau!.total!.R_PLUS.phrase).toBe("3 R+ non répartis");

    attendreReussite(await perimetre(contexteDUn(chef), ines.id, "R_PLUS", "10"));
    expect((await lireEcran(contexteDUn(chef))).tableau!.total!.R_PLUS.phrase).toBe("2 R+ au-dessus de l'objectif");
    // Le périmètre reçu n'a pas bougé : on ne baisse pas son propre total.
    expect((await lireEcran(contexteDUn(chef))).tableau!.perimetre.R_PLUS.valeur).toBe(10);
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

  it("un N-1 ne change pas l'objectif que son N+1 lui a fixé ; le N+1, si", async () => {
    const { founder, chef, ines } = await equipe();
    attendreReussite(await perimetre(contexteDUn(founder), chef.id, "R_PLUS", "10"));
    attendreEchec(await perimetre(contexteDUn(chef), chef.id, "R_PLUS", "8"));
    attendreEchec(await perimetre(contexteDUn(ines), ines.id, "R_PLUS", "8"));
    attendreReussite(await perimetre(contexteDUn(founder), chef.id, "R_PLUS", "8"));
    // Choisir sa part perso ne touche pas à son périmètre.
    attendreReussite(await partPerso(contexteDUn(chef), "R_PLUS", "1"));
    expect((await lireEcran(contexteDUn(chef))).tableau!.perimetre.R_PLUS.valeur).toBe(8);
  });

  it("le tableau de bord lit la part perso pour « Moi », le périmètre pour « Moi + mon équipe »", async () => {
    const { founder, chef, ines } = await equipe();
    attendreReussite(await perimetre(contexteDUn(founder), chef.id, "R_PLUS", "6"));
    attendreReussite(await perimetre(contexteDUn(chef), ines.id, "R_PLUS", "4"));
    attendreReussite(await partPerso(contexteDUn(chef), "R_PLUS", "1"));
    const lus = await objectifs.lireObjectifsSurPeriode({
      utilisateurIds: [chef.id, ines.id],
      debut: JANVIER,
      fin: "2026-01-31",
      indicateurs: ["R_PLUS"],
    });
    const sien = repartirObjectifs(lus, new Map([[chef.id, [ines.id]]])).find((o) => o.utilisateurId === chef.id)!;
    expect([sien.cible, sien.part, sien.reparti, sien.nonReparti]).toEqual([6, 1, 4, 1]);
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
