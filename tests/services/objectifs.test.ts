/**
 * =============================================================================
 *  Objectifs cohérents à toutes les échelles (lot 10a, refondu au lot
 *  « Objectifs : cohérence semaine, mois, année »)
 * =============================================================================
 *  QUI FIXE QUOI se lit dans l'organigramme. UN OBJECTIF EST UN RYTHME PAR
 *  JOUR OUVRÉ : la semaine, le mois, le trimestre et l'année en sont des
 *  vues, qui retombent EXACTEMENT les unes sur les autres. Une modification
 *  s'applique à partir de la semaine en cours ; le passé ne bouge pas.
 *
 *  Le temps est FIGÉ dans chaque test : une saisie dépend de la semaine où
 *  elle est faite.
 * =============================================================================
 */

import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { calendrier } from "@/lib/calendrier";
import { imputerCoutsReels } from "@/lib/finance";
import { bornesPeriode, cleJour, periodesEntre, dateDeCle } from "@/lib/periodes";
import {
  comparer,
  egales,
  fraction,
  lireDecimal,
  plus,
  repartirObjectifs,
  rythmeDeSaisie,
  somme,
  valeurSurPeriode,
  ZERO,
  type Fraction,
  type ObjectifCalcul,
} from "@/lib/rythmes-objectifs";
import * as objectifs from "@/lib/services/objectifs";
import * as calendrierService from "@/lib/services/calendrier";
import { planifierConversion } from "@/lib/conversion-objectifs";
import * as conversion from "@/lib/services/conversion-objectifs";
import * as reglages from "@/lib/services/reglages-pilotage";
import * as comptes from "@/lib/services/comptes";
import * as missions from "@/lib/services/missions";
import { lireMargeReelle } from "@/lib/services/pilotage";
import { lireCroissanceOrganique, natureDuContrat } from "@/lib/services/indicateurs";
import { perimetreDe } from "@/lib/services/perimetre";
import type { PeriodiciteObjectif } from "@/lib/referentiels";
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

/** Mi-décembre 2025 : les objectifs 2026 s'appliquent dès le 1er janvier. */
const AVANT_2026 = new Date(2025, 11, 15, 10);
/** Un mercredi de juin 2026 : la semaine en cours commence le lundi 8. */
const EN_JUIN = new Date(2026, 5, 10, 10);

const CAL = calendrier();
const finDe = (cle: string, p: PeriodiciteObjectif) => cleJour(bornesPeriode(cle, p).fin);

/** Un Founder au sommet, deux Directeurs, et un Manager sous le premier. */
async function pyramide() {
  const founder = await creerUtilisateur("FOUNDER");
  const [directeur, autreDirecteur] = await Promise.all([
    creerUtilisateur("DIRECTEUR", { responsableId: founder.id }),
    creerUtilisateur("DIRECTEUR", { responsableId: founder.id }),
  ]);
  const manager = await creerUtilisateur("MANAGER", { responsableId: directeur.id });
  const collegueDAutre = await creerUtilisateur("MANAGER", { responsableId: autreDirecteur.id });
  return { founder, directeur, autreDirecteur, manager, collegueDAutre };
}

function objectif(utilisateurId: string, surcharge: Record<string, unknown> = {}) {
  return {
    utilisateurId,
    periodicite: "MOIS",
    debutPeriode: "2026-01-01",
    indicateur: "P_PLUS",
    cible: "6",
    ...surcharge,
  };
}

const fixer = (
  ctx: ReturnType<typeof contexteDUn>,
  entree: ReturnType<typeof objectif>,
  maintenant: Date = AVANT_2026,
) => objectifs.fixerObjectif(entree, ctx, maintenant);

const lire = async (
  ctx: ReturnType<typeof contexteDUn>,
  periodicite: PeriodiciteObjectif = "ANNEE",
  debutPeriode = "2026-01-01",
  maintenant: Date = AVANT_2026,
) => attendreReussite(await objectifs.lireObjectifs({ periodicite, debutPeriode }, ctx, maintenant));

/** La valeur d'un objectif d'une personne sur une période, telle que tous les écrans la lisent. */
async function valeur(utilisateurId: string, indicateur: string, debut: string, fin: string): Promise<number | null> {
  const lu = await objectifs.lireObjectifsSurPeriode({ utilisateurIds: [utilisateurId], debut, fin, indicateurs: [indicateur] });
  return lu[0] ? Number(lu[0].cible.n) / Number(lu[0].cible.d) : null;
}


// =============================================================================
//  Le calcul, sans base
// =============================================================================

describe("un rythme par jour ouvré, à toutes les échelles", () => {
  const annuel = (valeurAnnee: Fraction): ObjectifCalcul => {
    const calcul = rythmeDeSaisie({
      valeur: valeurAnnee,
      echelle: "ANNEE",
      nature: "FLUX",
      annee: 2026,
      depuis: "2026-01-01",
      versionsAvant: [],
      cal: CAL,
    });
    if (!("rythme" in calcul)) throw new Error(calcul.refus);
    return { annee: 2026, nature: "FLUX", versions: [{ appliqueDepuis: "2026-01-01", rythme: calcul.rythme, prospectsSeulement: false }] };
  };

  it("10 D+ à l'année = l'équivalent au mois = l'équivalent à la semaine, au rythme exact", () => {
    const rythme = (valeurSaisie: Fraction, echelle: "SEMAINE" | "MOIS" | "ANNEE") => {
      const calcul = rythmeDeSaisie({
        valeur: valeurSaisie,
        echelle,
        nature: "FLUX",
        annee: 2026,
        depuis: "2026-01-01",
        versionsAvant: [],
        cal: CAL,
      });
      if (!("rythme" in calcul)) throw new Error(calcul.refus);
      return calcul.rythme;
    };
    const parAn = rythme(fraction(10), "ANNEE");
    expect(parAn).toEqual(fraction(10, 252));
    expect(egales(rythme(fraction(10, 12), "MOIS"), parAn)).toBe(true);
    // Une semaine pleine de 2026 : 5 jours de 10/252.
    expect(egales(rythme(fraction(50, 252), "SEMAINE"), parAn)).toBe(true);
  });

  it("la somme des semaines d'un mois et des mois de l'année retombe EXACTEMENT sur l'année", () => {
    const dix = [annuel(fraction(10))];
    const mois = periodesEntre(new Date(2026, 0, 1), new Date(2026, 11, 31), "MOIS");
    const parMois = mois.map((cle) => valeurSurPeriode(dix, cle, finDe(cle, "MOIS"), CAL)!);
    expect(somme(parMois)).toEqual(fraction(10));

    // Chaque mois : la somme de ses semaines, découpées au jour près.
    for (const cle of mois) {
      const fin = finDe(cle, "MOIS");
      const semaines = periodesEntre(dateDeCle(cle), dateDeCle(fin), "SEMAINE").map((lundi) => {
        const debut = lundi < cle ? cle : lundi;
        const dimanche = finDe(lundi, "SEMAINE");
        return valeurSurPeriode(dix, debut, dimanche > fin ? fin : dimanche, CAL) ?? ZERO;
      });
      expect(somme(semaines)).toEqual(valeurSurPeriode(dix, cle, fin, CAL));
    }
    // Et toutes les semaines de l'année, y compris celles qui débordent sur
    // 2025 et 2027 : leurs jours hors de 2026 ne comptent pas.
    const toutes = periodesEntre(new Date(2026, 0, 1), new Date(2026, 11, 31), "SEMAINE").map(
      (lundi) => valeurSurPeriode(dix, lundi, finDe(lundi, "SEMAINE"), CAL) ?? ZERO,
    );
    expect(somme(toutes)).toEqual(fraction(10));
  });

  it("un mois avec des fériés reçoit moins : « 8 / mois » vaut 6,5 en mai et 8,4 en décembre", () => {
    const calcul = rythmeDeSaisie({
      valeur: fraction(8),
      echelle: "MOIS",
      nature: "FLUX",
      annee: 2026,
      depuis: "2026-01-01",
      versionsAvant: [],
      cal: CAL,
    });
    if (!("rythme" in calcul)) throw new Error(calcul.refus);
    const huit: ObjectifCalcul[] = [{ annee: 2026, nature: "FLUX", versions: [{ appliqueDepuis: "2026-01-01", rythme: calcul.rythme, prospectsSeulement: false }] }];
    const mai = valeurSurPeriode(huit, "2026-05-01", "2026-05-31", CAL)!;
    expect(mai).toEqual(fraction(8 * 12 * 17, 252));
    expect(Number(mai.n) / Number(mai.d)).toBeCloseTo(6.476, 3);
    const decembre = valeurSurPeriode(huit, "2026-12-01", "2026-12-31", CAL)!;
    expect(Number(decembre.n) / Number(decembre.d)).toBeCloseTo(8.381, 3);
    expect(valeurSurPeriode(huit, "2026-01-01", "2026-12-31", CAL)).toEqual(fraction(96));
  });

  it("une semaine à cheval sur deux mois est partagée selon ses jours ouvrés", () => {
    const dix = [annuel(fraction(10))];
    // Du lundi 28 septembre au dimanche 4 octobre 2026 : 3 jours puis 2.
    const septembre = valeurSurPeriode(dix, "2026-09-28", "2026-09-30", CAL)!;
    const octobre = valeurSurPeriode(dix, "2026-10-01", "2026-10-04", CAL)!;
    expect(septembre).toEqual(fraction(30, 252));
    expect(octobre).toEqual(fraction(20, 252));
    expect(plus(septembre, octobre)).toEqual(valeurSurPeriode(dix, "2026-09-28", "2026-10-04", CAL));
  });

  it("un stock ne se répartit pas : le même niveau à toutes les échelles", () => {
    const etp: ObjectifCalcul[] = [
      { annee: 2026, nature: "STOCK", versions: [{ appliqueDepuis: "2026-01-01", rythme: fraction(600), prospectsSeulement: false }] },
    ];
    for (const [debut, fin] of [
      ["2026-11-09", "2026-11-15"],
      ["2026-11-01", "2026-11-30"],
      ["2026-10-01", "2026-12-31"],
      ["2026-01-01", "2026-12-31"],
    ]) {
      expect(valeurSurPeriode(etp, debut, fin, CAL)).toEqual(fraction(600));
    }
  });

  it("la part se juge exactement : aucune alerte pour un écart d'arrondi", () => {
    const tiers = fraction(1, 3);
    const reparts = repartirObjectifs(
      [
        { utilisateurId: "chef", indicateur: "RT", prospectsSeulement: false, cible: fraction(1) },
        { utilisateurId: "a", indicateur: "RT", prospectsSeulement: false, cible: tiers },
        { utilisateurId: "b", indicateur: "RT", prospectsSeulement: false, cible: tiers },
        { utilisateurId: "c", indicateur: "RT", prospectsSeulement: false, cible: tiers },
      ],
      new Map([["chef", ["a", "b", "c"]]]),
    );
    expect(reparts[0].depasse).toBe(false);
  });

  it("lit un nombre décimal tapé à la main, et refuse le reste", () => {
    expect(lireDecimal("0,2")).toEqual(fraction(1, 5));
    expect(lireDecimal("12")).toEqual(fraction(12));
    expect(lireDecimal("1 200,5")).toEqual(fraction(24010, 20));
    expect(lireDecimal("12,3,4")).toBeNull();
    expect(lireDecimal("-3")).toBeNull();
  });
});

// =============================================================================
//  Le service
// =============================================================================

describe("qui attribue quels objectifs", () => {
  it("un Manager ne fixe pas son propre objectif : il le reçoit de son responsable", async () => {
    const { manager } = await pyramide();

    const refus = attendreEchec(await fixer(contexteDUn(manager), objectif(manager.id)));
    expect(refus.code).toBe("DROIT");
    expect(refus.message).toContain("responsable");
  });

  it("un Directeur attribue à ses n-1, pas à un autre Directeur ni à son équipe", async () => {
    const { directeur, autreDirecteur, manager, collegueDAutre } = await pyramide();

    attendreReussite(await fixer(contexteDUn(directeur), objectif(manager.id)));
    attendreEchec(await fixer(contexteDUn(directeur), objectif(autreDirecteur.id)));
    attendreEchec(await fixer(contexteDUn(directeur), objectif(collegueDAutre.id)));
  });

  it("un Founder agit à tous les niveaux — le sien, ses n-1, ses n-2 (décision du 10/12/2026)", async () => {
    const { founder, directeur, manager, collegueDAutre } = await pyramide();

    // Un indicateur hors de l'entonnoir (D+) : le périmètre d'une équipe sur
    // l'entonnoir est une SOMME depuis le 23/12/2026, il ne se tape plus.
    attendreReussite(await fixer(contexteDUn(founder), objectif(founder.id, { indicateur: "D_PLUS" })));
    attendreReussite(await fixer(contexteDUn(founder), objectif(directeur.id, { indicateur: "D_PLUS" })));
    attendreReussite(await fixer(contexteDUn(founder), objectif(manager.id)));
    expect(attendreEchec(await fixer(contexteDUn(founder), objectif(founder.id))).code).toBe("ETAT");
    // Un Directeur, lui, s'arrête à ses n-1 directs : ni un n-2, ni soi.
    attendreEchec(await fixer(contexteDUn(directeur), objectif(collegueDAutre.id)));
    attendreEchec(await fixer(contexteDUn(directeur), objectif(directeur.id)));
  });

  it("sans la permission, rien ne s'attribue, même à ses n-1", async () => {
    const recruteur = await creerUtilisateur("RECRUTEUR");
    const alternant = await creerUtilisateur("ALTERNANT", { responsableId: recruteur.id });

    const refus = attendreEchec(await fixer(contexteDUn(recruteur), objectif(alternant.id)));
    expect(refus.code).toBe("DROIT");
  });
});

describe("la forme d'un objectif (lot 16 : par mois, en entiers)", () => {
  // 18/12/2026 (décision de Louis) : un flux se fixe aussi au trimestre et à
  // l'année — avant, refusé (« par mois ») —, divisé dans ses mois.
  it("un flux se fixe à la semaine, au mois, au trimestre et à l'année (divisé dans ses mois)", async () => {
    const { founder, manager: directeur } = await pyramide();
    const ctx = contexteDUn(founder);
    attendreReussite(await fixer(ctx, objectif(directeur.id, { periodicite: "SEMAINE", debutPeriode: "2026-11-09" })));
    attendreReussite(await fixer(ctx, objectif(directeur.id, { periodicite: "TRIMESTRE", debutPeriode: "2026-10-01" })));
    // 6 au quatrième trimestre : 2 par mois.
    expect(await valeur(directeur.id, "P_PLUS", "2026-11-01", "2026-11-30")).toBe(2);
    expect(await valeur(directeur.id, "P_PLUS", "2026-10-01", "2026-12-31")).toBe(6);
  });

  it("refuse une décimale", async () => {
    const { founder, directeur } = await pyramide();
    const ctx = contexteDUn(founder);
    attendreEchec(await fixer(ctx, objectif(directeur.id, { indicateur: "D_PLUS", cible: "0,2" })));
  });

  it("lot C : plus d'objectif de CA ni de marge (décision de Louis du 08/12/2026)", async () => {
    const { founder, directeur } = await pyramide();
    const ctx = contexteDUn(founder);
    attendreEchec(await fixer(ctx, objectif(directeur.id, { indicateur: "CA", cible: "80 000" })));
    attendreEchec(await fixer(ctx, objectif(directeur.id, { indicateur: "MARGE_REELLE", debutPeriode: "2026-10-01", cible: "20000" })));
  });

  it("les ETP sont un niveau entier : fixé au trimestre, chaque mois le porte, l'année lit le dernier", async () => {
    const { founder, directeur } = await pyramide();
    const ctx = contexteDUn(founder);
    attendreEchec(await fixer(ctx, objectif(directeur.id, { indicateur: "ETP", periodicite: "TRIMESTRE", debutPeriode: "2026-10-01", cible: "12,5" })));
    attendreReussite(await fixer(ctx, objectif(directeur.id, { indicateur: "ETP", periodicite: "TRIMESTRE", debutPeriode: "2026-10-01", cible: "12" })));
    expect(await valeur(directeur.id, "ETP", "2026-11-01", "2026-11-30")).toBe(1200);
    expect(await valeur(directeur.id, "ETP", "2026-10-01", "2026-12-31")).toBe(1200);
    expect(await valeur(directeur.id, "ETP", "2026-01-01", "2026-12-31")).toBe(1200);
  });

  it("« Shootés » et la marge théorique ne sont pas des indicateurs d'objectif ; « prospects » hors P+ et RDV non plus", async () => {
    const { founder, manager: directeur } = await pyramide();
    const ctx = contexteDUn(founder);
    attendreEchec(await fixer(ctx, objectif(directeur.id, { indicateur: "SHOOTE" })));
    attendreEchec(await fixer(ctx, objectif(directeur.id, { indicateur: "MARGE" })));
    attendreEchec(await fixer(ctx, objectif(directeur.id, { indicateur: "RT", prospectsSeulement: true })));
    attendreReussite(await fixer(ctx, objectif(directeur.id, { prospectsSeulement: true })));
  });

  it("lot C : une semaine sans saisie propose le mois ÷ ses semaines ; un morceau de mois n'a rien", async () => {
    const { founder, manager: directeur } = await pyramide();
    attendreReussite(await fixer(contexteDUn(founder), objectif(directeur.id, { debutPeriode: "2026-11-01", cible: "8" })));
    // Novembre 2026 compte quatre semaines (celle du 30 appartient à décembre, par son jeudi).
    expect(await valeur(directeur.id, "P_PLUS", "2026-11-09", "2026-11-15")).toBe(2);
    expect(await valeur(directeur.id, "P_PLUS", "2026-11-10", "2026-11-20")).toBeNull();
    expect(await valeur(directeur.id, "P_PLUS", "2026-11-01", "2026-11-30")).toBe(8);
  });
});

describe("le trimestre et l'année sont la somme des mois", () => {
  it("« jusqu'en décembre » pose la même valeur sur chaque mois restant ; l'année en est la somme", async () => {
    const { founder, manager: directeur } = await pyramide();
    const ctx = contexteDUn(founder);
    attendreReussite(
      await fixer(ctx, objectif(directeur.id, { indicateur: "COLD_CALL", debutPeriode: "2026-03-01", cible: "21", jusquALaFinDeLAnnee: true })),
    );
    attendreReussite(await fixer(ctx, objectif(directeur.id, { indicateur: "COLD_CALL", debutPeriode: "2026-05-01", cible: "30" })));

    expect(await db.objectifMensuel.count({ where: { objectif: { utilisateurId: directeur.id } } })).toBe(10);
    expect(await valeur(directeur.id, "COLD_CALL", "2026-04-01", "2026-06-30")).toBe(21 + 30 + 21);
    expect(await valeur(directeur.id, "COLD_CALL", "2026-01-01", "2026-12-31")).toBe(21 * 9 + 30);
    // Un trimestre sans aucun mois fixé n'a pas d'objectif, plutôt qu'un zéro.
    expect(await valeur(directeur.id, "COLD_CALL", "2026-01-01", "2026-03-31")).toBe(21);
    const lu = await lire(ctx, "TRIMESTRE", "2026-04-01");
    expect(lu.objectifs.find((o) => o.utilisateurId === directeur.id)?.cible).toBe(72);
  });
});

describe("une modification en cours d'année", () => {
  it("s'applique au mois en cours et aux suivants : un mois passé garde son objectif, et c'est journalisé", async () => {
    const { directeur, manager } = await pyramide();
    const ctx = contexteDUn(directeur);
    attendreReussite(
      await fixer(ctx, objectif(manager.id, { indicateur: "COLD_CALL", debutPeriode: "2026-01-01", cible: "20", jusquALaFinDeLAnnee: true })),
    );

    // Le 10 juin : 25 par mois à partir de mai — mai est passé, refusé.
    const refus = attendreEchec(
      await fixer(ctx, objectif(manager.id, { indicateur: "COLD_CALL", debutPeriode: "2026-05-01", cible: "99" }), EN_JUIN),
    );
    expect(refus.message).toContain("passée");

    // Juin et la suite.
    attendreReussite(
      await fixer(ctx, objectif(manager.id, { indicateur: "COLD_CALL", debutPeriode: "2026-06-01", cible: "25", jusquALaFinDeLAnnee: true }), EN_JUIN),
    );
    expect(await valeur(manager.id, "COLD_CALL", "2026-05-01", "2026-05-31")).toBe(20);
    expect(await valeur(manager.id, "COLD_CALL", "2026-06-01", "2026-06-30")).toBe(25);
    expect(await valeur(manager.id, "COLD_CALL", "2026-01-01", "2026-12-31")).toBe(5 * 20 + 7 * 25);

    const lignes = await db.objectifMensuel.findMany({ where: { objectif: { utilisateurId: manager.id } }, select: { id: true } });
    const journal = await db.journalModification.findMany({
      where: { objet: "OBJECTIF_MENSUEL", objetId: { in: lignes.map((l) => l.id) } },
      select: { action: true, champ: true },
    });
    expect(journal.filter((ligne) => ligne.action === "CREATION")).toHaveLength(12);
    expect(journal.filter((ligne) => ligne.champ === "valeur")).toHaveLength(7);
  });

  it("une valeur inchangée ne réécrit rien", async () => {
    const { directeur, manager } = await pyramide();
    const ctx = contexteDUn(directeur);
    attendreReussite(await fixer(ctx, objectif(manager.id, { indicateur: "RT", debutPeriode: "2026-06-01", cible: "4" })));
    const avant = await db.journalModification.count({ where: { objet: "OBJECTIF_MENSUEL" } });
    attendreReussite(await fixer(ctx, objectif(manager.id, { indicateur: "RT", debutPeriode: "2026-06-01", cible: "4" })));
    expect(await db.journalModification.count({ where: { objet: "OBJECTIF_MENSUEL" } })).toBe(avant);
  });

  it("une cible vidée retire l'objectif du mois sans effacer la ligne", async () => {
    const { directeur, manager } = await pyramide();
    const ctx = contexteDUn(directeur);
    attendreReussite(await fixer(ctx, objectif(manager.id, { indicateur: "BESOIN", debutPeriode: "2026-06-01", cible: "6" })));
    attendreReussite(await fixer(ctx, objectif(manager.id, { indicateur: "BESOIN", debutPeriode: "2026-06-01", cible: "" }), EN_JUIN));

    expect(await valeur(manager.id, "BESOIN", "2026-06-01", "2026-06-30")).toBeNull();
    const ligne = await db.objectifMensuel.findFirstOrThrow({ where: { objectif: { utilisateurId: manager.id } } });
    expect(ligne.valeur).toBeNull();
  });

  it("une année close ne se modifie plus", async () => {
    const { directeur, manager } = await pyramide();
    const refus = attendreEchec(
      await fixer(contexteDUn(directeur), objectif(manager.id, { debutPeriode: "2025-01-01" }), EN_JUIN),
    );
    expect(refus.message).toContain("passée");
  });
});

describe("la répartition en cascade, juste à chaque échelle", () => {
  it("la part est l'objectif moins ce qui est attribué aux n-1 directs, au mois comme à l'année", async () => {
    const { founder, directeur, manager, collegueDAutre } = await pyramide();
    const ctxFounder = contexteDUn(founder);
    const tousLesMois = { jusquALaFinDeLAnnee: true };
    const perso = (id: string, cible: string) =>
      objectifs.fixerPartPerso(
        { utilisateurId: id, periodicite: "MOIS", debutPeriode: "2026-01-01", indicateur: "P_PLUS", cible, ...tousLesMois },
        ctxFounder,
        AVANT_2026,
      );

    // 23/12/2026 : le périmètre d'une équipe est la SOMME — part perso +
    // périmètre des N-1. Founder 6 + Directeur (1 + 2) + autre Directeur (0 + 1) = 10.
    attendreReussite(await perso(founder.id, "6"));
    attendreReussite(await perso(directeur.id, "1"));
    attendreReussite(await fixer(contexteDUn(directeur), objectif(manager.id, { cible: "2", ...tousLesMois })));
    attendreReussite(await fixer(ctxFounder, objectif(collegueDAutre.id, { cible: "1", ...tousLesMois })));

    const de = (lu: Awaited<ReturnType<typeof lire>>, id: string) => lu.objectifs.find((o) => o.utilisateurId === id)!;
    const mai = await lire(ctxFounder, "MOIS", "2026-05-01");
    expect([de(mai, founder.id).cible, de(mai, founder.id).reparti, de(mai, founder.id).part]).toEqual([10, 4, 6]);
    expect([de(mai, directeur.id).cible, de(mai, directeur.id).reparti, de(mai, directeur.id).part]).toEqual([3, 2, 1]);
    expect(mai.alertes).toEqual([]);

    const annee = await lire(ctxFounder);
    expect([de(annee, founder.id).cible, de(annee, founder.id).part]).toEqual([120, 72]);
    // Aucune colonne de part : elle n'existe qu'à la lecture.
    expect(Object.keys(await db.objectifMensuel.findFirstOrThrow())).not.toContain("part");
  });

  it("alerte quand la somme attribuée dépasse l'objectif", async () => {
    const { founder, directeur, autreDirecteur } = await pyramide();
    const ctx = contexteDUn(founder);

    // Hors de l'entonnoir (D+) : un périmètre se tape encore, et peut être
    // dépassé. Sur l'entonnoir, c'est une somme (23/12/2026) : rien à dépasser.
    attendreReussite(await fixer(ctx, objectif(founder.id, { indicateur: "D_PLUS", cible: "5" })));
    attendreReussite(await fixer(ctx, objectif(directeur.id, { indicateur: "D_PLUS", cible: "4" })));
    expect((await lire(ctx, "MOIS", "2026-01-01")).alertes).toEqual([]);

    attendreReussite(await fixer(ctx, objectif(autreDirecteur.id, { indicateur: "D_PLUS", cible: "3" })));
    expect((await lire(ctx, "MOIS", "2026-01-01")).alertes).toEqual([
      expect.objectContaining({ utilisateurId: founder.id, indicateur: "D_PLUS", cible: 5, reparti: 7, depasse: true }),
    ]);
    expect((await lire(ctx)).alertes).toEqual([expect.objectContaining({ utilisateurId: founder.id })]);
  });

  it("reprend un ancien objectif « prospects » comme un objectif total (09/12/2026)", async () => {
    const { founder, directeur, manager } = await pyramide();
    const ctx = contexteDUn(founder);

    attendreReussite(await fixer(contexteDUn(directeur), objectif(manager.id, { cible: "9", prospectsSeulement: true })));

    const sien = (await lire(ctx, "MOIS", "2026-01-01")).objectifs.find((o) => o.utilisateurId === directeur.id)!;
    // L'entonnoir compte tous les P+ : l'ancienne cible « prospects » du
    // manager se somme avec les autres dans le périmètre de son N+1.
    expect([sien.cible, sien.reparti, sien.part, sien.nonComparables, sien.depasse]).toEqual([9, 9, 0, 0, false]);
  });

  it("montre à chacun à qui il peut attribuer, et rien sur une période passée", async () => {
    const { directeur, manager } = await pyramide();

    const lu = await lire(contexteDUn(directeur), "MOIS", "2026-01-01");
    const peut = new Map(lu.personnes.map((personne) => [personne.id, personne.peutFixer]));
    expect(peut.get(directeur.id)).toBe(false);
    expect(peut.get(manager.id)).toBe(true);
    expect(lu.saisissables).toContain("P_PLUS");

    const passe = await lire(contexteDUn(directeur), "MOIS", "2026-05-01", EN_JUIN);
    expect(passe.close).not.toBeNull();
    expect(passe.personnes.every((personne) => !personne.peutFixer)).toBe(true);
    // À l'année, seuls les stocks se saisissent : un flux se tape au mois.
    const annee = await lire(contexteDUn(directeur));
    expect(annee.saisissables).toEqual(expect.arrayContaining(["ETP"]));
    expect(annee.saisissables).not.toContain("P_PLUS");
  });
});

describe("le suivi : le périmètre face à l'objectif, soi face à sa part", () => {
  it("compte les D+ de chacun, et ceux de tout le périmètre", async () => {
    const { founder, directeur, manager } = await pyramide();
    const ctx = contexteDUn(founder);
    const compte = await creerCompte();
    const besoin = await creerBesoinEnBase({ compteId: compte.id });
    const demarre = async (proprietaireId: string) => {
      const candidat = await creerCandidatEnBase({});
      const mission = await creerMissionEnBase({ candidatId: candidat.id, compteId: compte.id, besoinId: besoin.id, proprietaireId });
      await db.mission.update({ where: { id: mission.id }, data: { demarrageReelLe: new Date("2026-11-05T00:00:00") } });
    };
    await demarre(directeur.id);
    await demarre(manager.id);
    await demarre(manager.id);

    attendreReussite(await fixer(ctx, objectif(directeur.id, { indicateur: "D_PLUS", debutPeriode: "2026-11-01", cible: "4" })));
    attendreReussite(await fixer(contexteDUn(directeur), objectif(manager.id, { indicateur: "D_PLUS", debutPeriode: "2026-11-01", cible: "2" })));

    const lu = await lire(ctx, "MOIS", "2026-11-01");
    const sien = lu.objectifs.find((o) => o.utilisateurId === directeur.id && o.indicateur === "D_PLUS")!;
    // Le périmètre (3) se compare à l'objectif (4), sa production (1) à sa part (2).
    expect([sien.realise.perimetre, sien.realise.personnel, sien.part]).toEqual([3, 1, 2]);
  });
});

describe("ETP en mission et croissance organique", () => {
  it("salarié ou freelance par le contrat", () => {
    expect(natureDuContrat({ propositionContrat: "FREELANCE", typeContrat: "SALARIE" })).toBe("FREELANCE");
    expect(natureDuContrat({ propositionContrat: null, typeContrat: "LES_DEUX" })).toBeNull();
  });

  async function troisMissions() {
    const p = await pyramide();
    const compte = await creerCompte();
    const besoin = await creerBesoinEnBase({ compteId: compte.id });
    const mission = async (proprietaireId: string, contrat: string, dates: { debut: string; fin?: string }, taux?: number) => {
      const candidat = await creerCandidatEnBase({});
      await db.candidat.update({ where: { id: candidat.id }, data: { propositionContrat: contrat } });
      const creee = await creerMissionEnBase({ candidatId: candidat.id, compteId: compte.id, besoinId: besoin.id, proprietaireId });
      await db.mission.update({
        where: { id: creee.id },
        data: {
          demarrageReelLe: new Date(`${dates.debut}T00:00:00`),
          finReelleLe: dates.fin ? new Date(`${dates.fin}T00:00:00`) : null,
          statut: dates.fin ? "TERMINEE" : "EN_COURS",
          tauxOccupation: taux ?? null,
        },
      });
      return creee;
    };
    // Avant le trimestre, toujours en mission : compte, sans être une croissance.
    await mission(p.manager.id, "SALARIE", { debut: "2026-06-01" });
    // Démarrée dans le trimestre, à 60 % : une personne (lot 16) et un D+.
    const partiel = await mission(p.manager.id, "FREELANCE", { debut: "2026-10-15" }, 60);
    // Terminée dans le trimestre : plus en mission au 31 décembre, une fin.
    await mission(p.directeur.id, "SALARIE", { debut: "2026-03-01", fin: "2026-11-30" });
    return { ...p, partiel };
  }

  it("compte des personnes au dernier jour de la période, avec la croissance nette et le détail", async () => {
    const { founder, directeur, partiel } = await troisMissions();
    const enJanvier2027 = new Date(2027, 0, 15, 10);

    const lu = await lire(contexteDUn(founder), "TRIMESTRE", "2026-10-01", enJanvier2027);
    expect(lu.indicateurs).toContain("ETP");
    const etpDuDirecteur = lu.personnes.find((p) => p.id === directeur.id)!.etp!;
    // Lot 16 : une personne compte pour une, temps partiel compris.
    expect(etpDuDirecteur.perimetre).toEqual({
      etpCentiemes: 200,
      salariesCentiemes: 100,
      freelancesCentiemes: 100,
      nonPrecisesCentiemes: 0,
      demarrages: 1,
      fins: 1,
    });
    expect(etpDuDirecteur.personnel!.etpCentiemes).toBe(0);

    // Le taux se règle toujours par son propre chemin, mais ne change plus le compte.
    attendreReussite(await missions.changerTauxOccupation(partiel.id, { tauxOccupation: "" }, contexteDUn(founder)));
    const apres = await lire(contexteDUn(founder), "TRIMESTRE", "2026-10-01", enJanvier2027);
    expect(apres.personnes.find((p) => p.id === directeur.id)!.etp!.perimetre!.etpCentiemes).toBe(200);
    attendreEchec(await missions.changerTauxOccupation(partiel.id, { tauxOccupation: "140" }, contexteDUn(founder)));
  });

  it("la période en cours se mesure aujourd'hui, pas à sa fin", async () => {
    const { founder, directeur } = await troisMissions();
    // Le 20 novembre : la mission du Directeur, finie le 30, compte encore.
    const lu = await lire(contexteDUn(founder), "TRIMESTRE", "2026-10-01", new Date(2026, 10, 20, 10));
    expect(lu.personnes.find((p) => p.id === directeur.id)!.etp!.perimetre!.etpCentiemes).toBe(300);
  });

  it("la croissance organique est la variation des ETP, et celle du trimestre est la somme de ses mois", async () => {
    const { founder, manager, directeur } = await troisMissions();
    const perimetre = await perimetreDe(contexteDUn(founder), { partages: false });
    const croissance = async (debut: string, fin: string) => {
      const parPersonne = await lireCroissanceOrganique(perimetre, { debut: dateDeCle(debut), fin: bornesPeriode(fin, "MOIS").fin });
      return { manager: parPersonne.get(manager.id) ?? 0, directeur: parPersonne.get(directeur.id) ?? 0 };
    };
    expect(await croissance("2026-10-01", "2026-10-01")).toEqual({ manager: 100, directeur: 0 });
    expect(await croissance("2026-11-01", "2026-11-01")).toEqual({ manager: 0, directeur: 0 });
    expect(await croissance("2026-12-01", "2026-12-01")).toEqual({ manager: 0, directeur: -100 });
    expect(await croissance("2026-10-01", "2026-12-01")).toEqual({ manager: 100, directeur: -100 });
  });
});

describe("la marge réelle du périmètre", () => {
  const mission = (proprietaireId: string, debut: string, fin: string | null, coutJournalier: number | null = null) => ({
    proprietaireId,
    demarrageReelLe: new Date(`${debut}T00:00:00`),
    finReelleLe: fin ? new Date(`${fin}T00:00:00`) : null,
    coutJournalier,
  });

  it("impute l'intercontrat au porteur de la dernière mission, et rien pour qui n'a jamais été placé", () => {
    const imputes = imputerCoutsReels({
      consultants: [
        { id: "salarie", nom: "Sam Salarié", remuneration: "SALAIRE", missions: [mission("bm1", "2026-01-05", "2026-03-31")] },
        { id: "jamais", nom: "Jo Jamais", remuneration: "SALAIRE", missions: [] },
      ],
      mois: ["2026-03", "2026-04"],
      couts: [
        { candidatId: "salarie", mois: "2026-03", coutCentimes: 500_000 },
        { candidatId: "salarie", mois: "2026-04", coutCentimes: 480_000 },
        { candidatId: "jamais", mois: "2026-04", coutCentimes: 300_000 },
      ],
      cra: [],
      porteurs: new Set(["bm1", "bm2"]),
    });
    expect(imputes.get("bm1")).toEqual({ coutsCentimes: 980_000, manquants: [] });
    expect(imputes.has("bm2")).toBe(false);
  });

  it("signale un coût manquant au lieu de compter zéro ; un freelance coûte son achat en mission, rien en intercontrat", () => {
    const imputes = imputerCoutsReels({
      consultants: [
        { id: "salarie", nom: "Sam Salarié", remuneration: "SALAIRE", missions: [mission("bm1", "2026-01-05", null)] },
        { id: "free", nom: "Fred Freelance", remuneration: "TJM", missions: [mission("bm2", "2026-01-05", "2026-02-27", 400)] },
      ],
      mois: ["2026-02", "2026-03"],
      couts: [{ candidatId: "salarie", mois: "2026-02", coutCentimes: 500_000 }],
      cra: [{ candidatId: "free", mois: "2026-02", quantiteCentiemes: 1000, statut: "VALIDE" }],
      porteurs: new Set(["bm1", "bm2"]),
    });
    expect(imputes.get("bm1")?.manquants).toEqual([expect.objectContaining({ libelle: expect.stringContaining("Sam Salarié — mars 2026") })]);
    // 10 jours à 400 € en février, puis intercontrat en mars : 4 000 €.
    expect(imputes.get("bm2")).toEqual({ coutsCentimes: 400_000, manquants: [] });
  });

  it("ne se lit qu'avec le droit de voir les coûts, et n'est arrêtée qu'aux mois clos", async () => {
    const { founder, manager } = await pyramide();
    const alternant = await creerUtilisateur("ALTERNANT", { responsableId: manager.id });
    expect(
      await lireMargeReelle({ du: new Date(2026, 9, 1), au: new Date(2026, 11, 31, 23, 59), utilisateurIds: [alternant.id] }, contexteDUn(alternant), new Date(2026, 10, 12)),
    ).toEqual({ visible: false });
    const marge = await lireMargeReelle(
      { du: new Date(2026, 9, 1), au: new Date(2026, 11, 31, 23, 59), utilisateurIds: [founder.id] },
      contexteDUn(founder),
      new Date(2026, 10, 12),
    );
    expect(marge.visible && marge.arreteAu?.getDate()).toBe(31);
    expect(marge.visible && marge.arreteAu?.getMonth()).toBe(9);
  });
});

describe("le lundi de Pentecôte", () => {
  it("se règle année par année, avec la permission, et pas une fois passé", async () => {
    const [cosmic, founder] = await Promise.all([creerUtilisateur("COSMIC_FOUNDER"), creerUtilisateur("FOUNDER")]);
    const le12Novembre = new Date(2026, 10, 12);

    attendreEchec(await calendrierService.reglerPentecote({ annee: 2027, lundiPentecoteFerie: false }, contexteDUn(founder), le12Novembre));
    attendreEchec(await calendrierService.reglerPentecote({ annee: 2026, lundiPentecoteFerie: false }, contexteDUn(cosmic), le12Novembre));
    attendreReussite(await calendrierService.reglerPentecote({ annee: 2027, lundiPentecoteFerie: false }, contexteDUn(cosmic), le12Novembre));

    const cal = await calendrierService.lireCalendrier();
    expect(cal.joursOuvres("2027-01-01", "2027-12-31")).toBe(255);
    expect(cal.joursOuvres("2026-01-01", "2026-12-31")).toBe(252);
    const trace = await db.journalModification.findFirst({ where: { objet: "CALENDRIER", objetId: "2027" } });
    expect([trace?.champ, trace?.ancienneValeur, trace?.nouvelleValeur]).toEqual(["lundiPentecoteFerie", "true", "false"]);
  });
});

describe("reconduire l'année précédente", () => {
  it("recopie chaque mois sur le même mois, sans remplacer ce qui est déjà fixé", async () => {
    const { founder, manager: directeur, collegueDAutre: autreDirecteur } = await pyramide();
    const ctx = contexteDUn(founder);
    attendreReussite(await fixer(ctx, objectif(directeur.id, { indicateur: "RT", cible: "2", jusquALaFinDeLAnnee: true })));
    attendreReussite(await fixer(ctx, objectif(directeur.id, { indicateur: "RT", debutPeriode: "2026-07-01", cible: "5" })));
    attendreReussite(await fixer(ctx, objectif(autreDirecteur.id, { indicateur: "RT", cible: "7" })));
    const enDecembre = new Date(2026, 11, 15);
    attendreReussite(
      await fixer(ctx, objectif(autreDirecteur.id, { indicateur: "RT", debutPeriode: "2027-01-01", cible: "11" }), enDecembre),
    );

    const bilan = attendreReussite(await objectifs.reconduireObjectifsAnneePrecedente({ annee: 2027 }, ctx, enDecembre));
    expect([bilan.reconduits, bilan.dejaFixes]).toEqual([1, 1]);
    expect(await valeur(directeur.id, "RT", "2027-07-01", "2027-07-31")).toBe(5);
    expect(await valeur(directeur.id, "RT", "2027-01-01", "2027-12-31")).toBe(11 * 2 + 5);
    expect(await valeur(autreDirecteur.id, "RT", "2027-01-01", "2027-12-31")).toBe(11);
  });
});

describe("la conversion des objectifs du lot 10a", () => {
  const LE_12_NOVEMBRE = new Date(2026, 10, 12, 10);

  beforeEach(async () => {
    await db.parametresPilotage.upsert({
      where: { id: "GENERAL" },
      create: { id: "GENERAL" },
      update: { objectifsConvertisLe: null },
    });
  });

  async function anciens() {
    const { founder, directeur, manager } = await pyramide();
    const poser = (utilisateurId: string, periodicite: string, debutPeriode: string, indicateur: string, cible: number) =>
      db.objectif.create({ data: { utilisateurId, fixeParId: directeur.id, periodicite, debutPeriode, indicateur, cible } });
    await poser(manager.id, "SEMAINE", "2026-11-02", "COLD_CALL", 60);
    await poser(manager.id, "SEMAINE", "2026-11-09", "COLD_CALL", 60);
    await poser(manager.id, "SEMAINE", "2026-11-09", "P_PLUS", 3);
    await poser(manager.id, "MOIS", "2026-11-01", "P_PLUS", 8);
    await poser(manager.id, "MOIS", "2026-11-01", "BESOIN", 8);
    await poser(directeur.id, "MOIS", "2026-11-01", "MARGE", 1_000_000);
    await poser(directeur.id, "TRIMESTRE", "2026-10-01", "ETP", 300);
    return { founder, directeur, manager };
  }

  it("le plan reprend le passé à l'identique, fait gagner l'hebdo et nomme ce qu'il écarte", async () => {
    const { manager, directeur } = await anciens();
    const lignes = await db.objectif.findMany();
    const plans = planifierConversion(
      lignes.map((ligne) => ({ ...ligne, periodicite: ligne.periodicite as PeriodiciteObjectif })),
      "2026-11-12",
      CAL,
    );
    const plan = (id: string, indicateur: string) => plans.find((p) => p.utilisateurId === id && p.indicateur === indicateur)!;

    expect(plan(manager.id, "P_PLUS").ecartes).toEqual([
      expect.objectContaining({ raison: expect.stringContaining("l'hebdo gagne") }),
    ]);
    expect(plan(directeur.id, "MARGE").ecartes[0].raison).toContain("ne porte plus d'objectif");
    expect(plan(manager.id, "COLD_CALL").suite).toEqual(expect.objectContaining({ depuis: "2026-11-16", echelle: "SEMAINE" }));
    expect(plan(manager.id, "BESOIN").suite).toEqual(expect.objectContaining({ depuis: "2026-12-01", echelle: "MOIS" }));
  });

  it("convertit une fois, garde l'ancienne table intacte, et redonne les mêmes valeurs passées", async () => {
    const { founder, manager, directeur } = await anciens();
    const cosmic = await creerUtilisateur("COSMIC_FOUNDER");
    const avant = await db.objectif.count();

    attendreEchec(await conversion.convertirObjectifs(contexteDUn(founder), LE_12_NOVEMBRE));
    const apercu = attendreReussite(await conversion.lireApercuConversion(contexteDUn(cosmic), LE_12_NOVEMBRE));
    expect(apercu.lignes.every((ligne) => ligne.apres.identique !== false)).toBe(true);
    expect(apercu.conflits).toBe(2);

    attendreReussite(await conversion.convertirObjectifs(contexteDUn(cosmic), LE_12_NOVEMBRE));
    expect(await db.objectif.count()).toBe(avant);

    // Le rythme converti se lit au mois (lot 16), arrondi à l'unité tant que
    // « Convertir » ne l'a pas posé en lignes mensuelles.
    expect(await valeur(manager.id, "BESOIN", "2026-11-01", "2026-11-30")).toBe(8);
    // LA SUITE : 12 par jour ouvré en décembre.
    expect(await valeur(manager.id, "COLD_CALL", "2026-12-01", "2026-12-31")).toBe(12 * 22);
    expect(await valeur(directeur.id, "ETP", "2026-11-01", "2026-11-30")).toBe(300);
    expect(await valeur(directeur.id, "MARGE", "2026-11-01", "2026-11-30")).toBeNull();

    // UNE FOIS : la seconde est refusée par la base.
    const refus = attendreEchec(await conversion.convertirObjectifs(contexteDUn(cosmic), LE_12_NOVEMBRE));
    expect(refus.message).toContain("déjà");
    const versions = await db.rythmeObjectif.count({ where: { origine: "CONVERSION" } });
    expect(versions).toBeGreaterThan(0);
    expect(await db.journalModification.count({ where: { objet: "OBJECTIF_RYTHME", action: "CREATION" } })).toBe(versions);
  });

  it("le passé de chaque objectif repris retombe EXACTEMENT sur son ancienne cible", async () => {
    await anciens();
    const lignes = await db.objectif.findMany();
    const plans = planifierConversion(
      lignes.map((ligne) => ({ ...ligne, periodicite: ligne.periodicite as PeriodiciteObjectif })),
      "2026-11-12",
      CAL,
    );
    for (const plan of plans.filter((p) => p.indicateur !== "ETP")) {
      const calcul = plan.annees.map(({ annee, versions }) => ({ annee, nature: "FLUX" as const, versions }));
      for (const ancien of plan.repris) {
        const lu = valeurSurPeriode(calcul, ancien.debutPeriode, finDe(ancien.debutPeriode, ancien.periodicite), CAL)!;
        expect(comparer(lu, fraction(ancien.cible))).toBe(0);
      }
    }
  });
});

describe("réglages du pilotage et client historique", () => {
  it("seul qui porte REGLER_PILOTAGE règle les réglages généraux ; les seuils de charge n'existent plus (23/12/2026)", async () => {
    const [cosmic, founder] = await Promise.all([creerUtilisateur("COSMIC_FOUNDER"), creerUtilisateur("FOUNDER")]);
    const general = { jourPointHebdo: "2", seuilBesoinsPause: "8" };

    attendreEchec(await reglages.modifierParametresPilotage(general, contexteDUn(founder)));
    attendreReussite(await reglages.modifierParametresPilotage(general, contexteDUn(cosmic)));
    const ligne = await db.parametresPilotage.findUnique({ where: { id: "GENERAL" } });
    expect(ligne?.jourPointHebdo).toBe(2);
    // Un seuil envoyé (ancien appel d'API) est ignoré : la colonne dort.
    expect(ligne?.seuilBesoinsPause).toBe(10);
    expect(Object.keys(reglages)).not.toContain("modifierSeuilsPersonnels");
    expect(Object.keys(reglages)).not.toContain("seuilsDe");
    expect(Object.keys(reglages)).not.toContain("lirePonderations");
  });

  it("« Déjà client avant le CRM » est réservé à la permission dédiée, et journalisé", async () => {
    const [founder, manager, compte] = await Promise.all([
      creerUtilisateur("FOUNDER"),
      creerUtilisateur("MANAGER"),
      creerCompte(),
    ]);

    const refus = attendreEchec(
      await comptes.declarerClientHistorique(compte.id, { dejaClientAvantCrm: true }, contexteDUn(manager)),
    );
    expect(refus.code).toBe("DROIT");

    attendreReussite(
      await comptes.declarerClientHistorique(compte.id, { dejaClientAvantCrm: true }, contexteDUn(founder)),
    );
    const trace = await db.journalModification.findFirst({
      where: { objet: "COMPTE", objetId: compte.id, champ: "dejaClientAvantCrm" },
    });
    expect(trace?.nouvelleValeur).toBe("true");
  });
});

