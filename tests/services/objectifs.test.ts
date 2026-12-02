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
import { planifierConversion } from "@/lib/conversion-objectifs";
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
import * as conversion from "@/lib/services/conversion-objectifs";
import * as calendrierService from "@/lib/services/calendrier";
import * as reglages from "@/lib/services/reglages-pilotage";
import * as comptes from "@/lib/services/comptes";
import * as missions from "@/lib/services/missions";
import { lireMargeReelle } from "@/lib/services/pilotage";
import { lireCroissanceOrganique, natureDuContrat, poidsEtp } from "@/lib/services/indicateurs";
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
const jo = (debut: string, fin: string) => CAL.joursOuvres(debut, fin);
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
    periodicite: "ANNEE",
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

/** La même, exacte. */
async function valeurExacte(utilisateurId: string, indicateur: string, debut: string, fin: string): Promise<Fraction | null> {
  const lu = await objectifs.lireObjectifsSurPeriode({ utilisateurIds: [utilisateurId], debut, fin, indicateurs: [indicateur] });
  return lu[0]?.cible ?? null;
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

  it("au sommet, on fixe le sien et on attribue à ses n-1 — pas aux n-2", async () => {
    const { founder, directeur, manager } = await pyramide();

    attendreReussite(await fixer(contexteDUn(founder), objectif(founder.id)));
    attendreReussite(await fixer(contexteDUn(founder), objectif(directeur.id)));
    attendreEchec(await fixer(contexteDUn(founder), objectif(manager.id)));
  });

  it("sans la permission, rien ne s'attribue, même à ses n-1", async () => {
    const recruteur = await creerUtilisateur("RECRUTEUR");
    const alternant = await creerUtilisateur("ALTERNANT", { responsableId: recruteur.id });

    const refus = attendreEchec(await fixer(contexteDUn(recruteur), objectif(alternant.id)));
    expect(refus.code).toBe("DROIT");
  });
});

describe("la forme d'un objectif", () => {
  it("le CA ne se fixe pas à la semaine ; saisi en euros, il se garde en centimes", async () => {
    const { founder, directeur } = await pyramide();
    const ctx = contexteDUn(founder);

    attendreEchec(
      await fixer(ctx, objectif(directeur.id, { indicateur: "CA", periodicite: "SEMAINE", debutPeriode: "2026-11-09", cible: "20000" })),
    );
    attendreReussite(await fixer(ctx, objectif(directeur.id, { indicateur: "CA", cible: "960 000" })));
    expect(await valeur(directeur.id, "CA", "2026-01-01", "2026-12-31")).toBe(96_000_000);
    const version = await db.rythmeObjectif.findFirstOrThrow({ where: { objectif: { utilisateurId: directeur.id } } });
    expect([version.saisieNumerateur, version.echelleSaisie]).toEqual([BigInt(96_000_000), "ANNEE"]);
  });

  it("la marge réelle se fixe au trimestre ou à l'année, pas au mois", async () => {
    const { founder, directeur } = await pyramide();
    const ctx = contexteDUn(founder);
    attendreEchec(await fixer(ctx, objectif(directeur.id, { indicateur: "MARGE_REELLE", periodicite: "MOIS", debutPeriode: "2026-11-01", cible: "10000" })));
    attendreReussite(await fixer(ctx, objectif(directeur.id, { indicateur: "MARGE_REELLE", periodicite: "TRIMESTRE", debutPeriode: "2026-10-01", cible: "60000" })));
    // 60 000 € par trimestre moyen = 240 000 € sur l'année.
    expect(await valeur(directeur.id, "MARGE_REELLE", "2026-01-01", "2026-12-31")).toBe(24_000_000);
  });

  it("les ETP sont un niveau, à toutes les échelles, en centièmes", async () => {
    const { founder, directeur } = await pyramide();
    attendreReussite(
      await fixer(contexteDUn(founder), objectif(directeur.id, { indicateur: "ETP", periodicite: "TRIMESTRE", debutPeriode: "2026-10-01", cible: "12,5" })),
    );
    expect(await valeur(directeur.id, "ETP", "2026-11-09", "2026-11-15")).toBe(1250);
    expect(await valeur(directeur.id, "ETP", "2026-11-01", "2026-11-30")).toBe(1250);
    expect(await valeur(directeur.id, "ETP", "2026-01-01", "2026-12-31")).toBe(1250);
  });

  it("« Shootés » et la marge théorique ne sont pas des indicateurs d'objectif", async () => {
    const { founder, directeur } = await pyramide();
    attendreEchec(await fixer(contexteDUn(founder), objectif(directeur.id, { indicateur: "SHOOTE" })));
    attendreEchec(await fixer(contexteDUn(founder), objectif(directeur.id, { indicateur: "MARGE", periodicite: "MOIS", debutPeriode: "2026-11-01" })));
  });

  it("refuse une semaine qui ne commence pas un lundi, et « prospects » hors P+ et RDV", async () => {
    const { founder, directeur } = await pyramide();
    const ctx = contexteDUn(founder);
    attendreEchec(await fixer(ctx, objectif(directeur.id, { periodicite: "SEMAINE", debutPeriode: "2026-11-12" })));
    attendreEchec(await fixer(ctx, objectif(directeur.id, { indicateur: "RT", prospectsSeulement: true })));
    attendreReussite(await fixer(ctx, objectif(directeur.id, { prospectsSeulement: true })));
  });

  it("accepte une petite valeur décimale : 0,2 D+ par semaine", async () => {
    const { founder, directeur } = await pyramide();
    attendreReussite(
      await fixer(contexteDUn(founder), objectif(directeur.id, { indicateur: "D_PLUS", periodicite: "SEMAINE", debutPeriode: "2026-11-16", cible: "0,2" })),
    );
    expect(await valeur(directeur.id, "D_PLUS", "2026-11-16", "2026-11-22")).toBeCloseTo(0.2, 12);
  });
});

describe("saisir à la semaine, au mois ou à l'année donne le même objectif", () => {
  it("252 cold calls par an = 21 par mois = 5 par semaine, à toutes les échelles", async () => {
    const { founder, directeur, autreDirecteur, manager } = await pyramide();
    const ctx = contexteDUn(founder);
    attendreReussite(await fixer(ctx, objectif(directeur.id, { indicateur: "COLD_CALL", cible: "252" })));
    attendreReussite(
      await fixer(ctx, objectif(autreDirecteur.id, { indicateur: "COLD_CALL", periodicite: "MOIS", debutPeriode: "2026-03-01", cible: "21" })),
    );
    attendreReussite(
      await fixer(contexteDUn(directeur), objectif(manager.id, { indicateur: "COLD_CALL", periodicite: "SEMAINE", debutPeriode: "2026-03-02", cible: "5" })),
    );

    for (const [debut, fin] of [
      ["2026-01-01", "2026-12-31"],
      ["2026-05-01", "2026-05-31"],
      ["2026-11-09", "2026-11-15"],
      ["2026-09-28", "2026-10-04"],
    ]) {
      const attendu = await valeurExacte(directeur.id, "COLD_CALL", debut, fin);
      expect(await valeurExacte(autreDirecteur.id, "COLD_CALL", debut, fin)).toEqual(attendu);
      expect(await valeurExacte(manager.id, "COLD_CALL", debut, fin)).toEqual(attendu);
    }
    expect(await valeur(directeur.id, "COLD_CALL", "2026-11-09", "2026-11-15")).toBe(4);
    // Et ce qui s'affiche dit d'où vient la valeur.
    const lu = await lire(ctx, "MOIS", "2026-05-01");
    const sien = lu.objectifs.find((o) => o.utilisateurId === autreDirecteur.id)!;
    expect(sien.explication).toBe("saisi : 21 / mois · 17 en mai (17 jours ouvrés)");
  });
});

describe("une modification en cours d'année", () => {
  it("s'applique à partir de la semaine en cours : le passé garde son objectif, et c'est journalisé", async () => {
    const { directeur, manager } = await pyramide();
    const ctx = contexteDUn(directeur);
    // 21 cold calls par mois moyen = 1 par jour ouvré, depuis le 1er janvier.
    attendreReussite(await fixer(ctx, objectif(manager.id, { indicateur: "COLD_CALL", periodicite: "MOIS", debutPeriode: "2026-06-01", cible: "21" })));
    const maiAvant = await valeur(manager.id, "COLD_CALL", "2026-05-01", "2026-05-31");
    const semaineAvant = await valeur(manager.id, "COLD_CALL", "2026-06-01", "2026-06-07");

    // Le mercredi 10 juin : 10 par semaine, à partir du lundi 8.
    attendreReussite(
      await fixer(ctx, objectif(manager.id, { indicateur: "COLD_CALL", periodicite: "SEMAINE", debutPeriode: "2026-06-08", cible: "10" }), EN_JUIN),
    );
    expect(await valeur(manager.id, "COLD_CALL", "2026-05-01", "2026-05-31")).toBe(maiAvant);
    expect(await valeur(manager.id, "COLD_CALL", "2026-06-01", "2026-06-07")).toBe(semaineAvant);
    expect(await valeur(manager.id, "COLD_CALL", "2026-06-08", "2026-06-14")).toBe(10);
    expect(await valeur(manager.id, "COLD_CALL", "2026-01-01", "2026-12-31")).toBe(
      jo("2026-01-01", "2026-06-07") + 2 * jo("2026-06-08", "2026-12-31"),
    );

    // Une période passée ne se modifie plus.
    const refus = attendreEchec(
      await fixer(ctx, objectif(manager.id, { indicateur: "COLD_CALL", periodicite: "MOIS", debutPeriode: "2026-05-01", cible: "99" }), EN_JUIN),
    );
    expect(refus.message).toContain("passée");

    const versions = await db.rythmeObjectif.findMany({ where: { objectif: { utilisateurId: manager.id } }, select: { id: true } });
    const journal = await db.journalModification.findMany({
      where: { objet: "OBJECTIF_RYTHME", objetId: { in: versions.map((v) => v.id) } },
      select: { action: true },
    });
    expect(journal.filter((ligne) => ligne.action === "CREATION")).toHaveLength(2);
  });

  it("ressaisir l'ANNÉE fixe son total : le rythme restant s'ajuste, le passé ne bouge pas", async () => {
    const { directeur, manager } = await pyramide();
    const ctx = contexteDUn(directeur);
    attendreReussite(await fixer(ctx, objectif(manager.id, { indicateur: "RT", periodicite: "MOIS", debutPeriode: "2026-06-01", cible: "21" })));
    const passe = jo("2026-01-01", "2026-06-07");

    attendreReussite(await fixer(ctx, objectif(manager.id, { indicateur: "RT", cible: "300" }), EN_JUIN));
    expect(await valeurExacte(manager.id, "RT", "2026-01-01", "2026-12-31")).toEqual(fraction(300));
    expect(await valeur(manager.id, "RT", "2026-01-01", "2026-06-07")).toBe(passe);

    // Le passé compte déjà plus que la valeur tapée : refus.
    const refus = attendreEchec(await fixer(ctx, objectif(manager.id, { indicateur: "RT", cible: "10" }), EN_JUIN));
    expect(refus.message).toContain("ne peut pas être inférieur");
  });

  it("une cible vidée retire l'objectif à partir de la semaine en cours, sans rien effacer", async () => {
    const { directeur, manager } = await pyramide();
    const ctx = contexteDUn(directeur);
    attendreReussite(await fixer(ctx, objectif(manager.id, { indicateur: "BESOIN", periodicite: "MOIS", debutPeriode: "2026-06-01", cible: "21" })));
    attendreReussite(await fixer(ctx, objectif(manager.id, { indicateur: "BESOIN", periodicite: "MOIS", debutPeriode: "2026-06-01", cible: "" }), EN_JUIN));

    expect(await valeur(manager.id, "BESOIN", "2026-06-08", "2026-12-31")).toBeNull();
    expect(await valeur(manager.id, "BESOIN", "2026-01-01", "2026-12-31")).toBe(jo("2026-01-01", "2026-06-07"));
    expect(await db.rythmeObjectif.count({ where: { objectif: { utilisateurId: manager.id } } })).toBe(2);
  });

  it("une année close ne se modifie plus", async () => {
    const { directeur, manager } = await pyramide();
    const refus = attendreEchec(
      await fixer(contexteDUn(directeur), objectif(manager.id, { debutPeriode: "2025-01-01" }), EN_JUIN),
    );
    expect(refus.message).toContain("close");
  });
});

describe("la répartition en cascade, juste à chaque échelle", () => {
  it("la part est l'objectif moins ce qui est attribué aux n-1 directs, à l'année comme au mois et à la semaine", async () => {
    const { founder, directeur, autreDirecteur, manager } = await pyramide();
    const ctxFounder = contexteDUn(founder);

    attendreReussite(await fixer(ctxFounder, objectif(founder.id, { cible: "10" })));
    attendreReussite(await fixer(ctxFounder, objectif(directeur.id, { cible: "3" })));
    attendreReussite(await fixer(ctxFounder, objectif(autreDirecteur.id, { cible: "1" })));
    // Le n-2 ne compte pas dans la part du Founder : il est dans les 3 du Directeur.
    attendreReussite(await fixer(contexteDUn(directeur), objectif(manager.id, { cible: "2" })));

    const annee = await lire(ctxFounder);
    const de = (lu: typeof annee, id: string) => lu.objectifs.find((o) => o.utilisateurId === id)!;
    expect([de(annee, founder.id).cible, de(annee, founder.id).reparti, de(annee, founder.id).part]).toEqual([10, 4, 6]);
    expect([de(annee, directeur.id).reparti, de(annee, directeur.id).part]).toEqual([2, 1]);
    expect(annee.alertes).toEqual([]);

    // Au mois : la part de chaque mois, et leur somme retombe sur la part de l'année.
    let partsDesMois = 0;
    for (const mois of periodesEntre(new Date(2026, 0, 1), new Date(2026, 11, 31), "MOIS")) {
      const lu = await lire(ctxFounder, "MOIS", mois);
      const sien = de(lu, founder.id);
      expect(sien.part).toBeCloseTo((6 * jo(mois, finDe(mois, "MOIS"))) / 252, 12);
      partsDesMois += sien.part;
    }
    expect(partsDesMois).toBeCloseTo(6, 10);

    // À la semaine du 11 novembre (4 jours ouvrés).
    const semaine = await lire(ctxFounder, "SEMAINE", "2026-11-09");
    expect(de(semaine, founder.id).part).toBeCloseTo((6 * 4) / 252, 12);
    // Aucune colonne de part : elle n'existe qu'à la lecture.
    expect(Object.keys(await db.rythmeObjectif.findFirstOrThrow())).not.toContain("part");
  });

  it("alerte quand la somme attribuée dépasse l'objectif, à chaque échelle", async () => {
    const { founder, directeur, autreDirecteur } = await pyramide();
    const ctx = contexteDUn(founder);

    attendreReussite(await fixer(ctx, objectif(founder.id, { cible: "5" })));
    attendreReussite(await fixer(ctx, objectif(directeur.id, { cible: "4" })));
    expect((await lire(ctx)).alertes).toEqual([]);

    attendreReussite(await fixer(ctx, objectif(autreDirecteur.id, { cible: "3" })));
    expect((await lire(ctx)).alertes).toEqual([
      expect.objectContaining({ utilisateurId: founder.id, indicateur: "P_PLUS", cible: 5, reparti: 7, part: -2, depasse: true }),
    ]);
    expect((await lire(ctx, "MOIS", "2026-05-01")).alertes).toEqual([expect.objectContaining({ utilisateurId: founder.id })]);
    expect((await lire(ctx, "SEMAINE", "2026-11-09")).alertes).toEqual([expect.objectContaining({ utilisateurId: founder.id })]);
  });

  it("ne somme pas un objectif « prospects » avec un objectif total, et le dit", async () => {
    const { founder, directeur } = await pyramide();
    const ctx = contexteDUn(founder);

    attendreReussite(await fixer(ctx, objectif(founder.id, { cible: "5" })));
    attendreReussite(await fixer(ctx, objectif(directeur.id, { cible: "9", prospectsSeulement: true })));

    const sien = (await lire(ctx)).objectifs.find((o) => o.utilisateurId === founder.id)!;
    expect([sien.reparti, sien.part, sien.nonComparables]).toEqual([0, 5, 1]);
  });

  it("montre à chacun à qui il peut attribuer, et rien sur une période passée", async () => {
    const { directeur, manager } = await pyramide();

    const lu = await lire(contexteDUn(directeur));
    const peut = new Map(lu.personnes.map((personne) => [personne.id, personne.peutFixer]));
    expect(peut.get(directeur.id)).toBe(false);
    expect(peut.get(manager.id)).toBe(true);

    const passe = await lire(contexteDUn(directeur), "MOIS", "2026-05-01", EN_JUIN);
    expect(passe.close).not.toBeNull();
    expect(passe.personnes.every((personne) => !personne.peutFixer)).toBe(true);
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

    attendreReussite(await fixer(ctx, objectif(directeur.id, { indicateur: "D_PLUS", cible: "4" })));
    attendreReussite(await fixer(contexteDUn(directeur), objectif(manager.id, { indicateur: "D_PLUS", cible: "2" })));

    const lu = await lire(ctx);
    const sien = lu.objectifs.find((o) => o.utilisateurId === directeur.id && o.indicateur === "D_PLUS")!;
    // Le périmètre (3) se compare à l'objectif (4), sa production (1) à sa part (2).
    expect([sien.realise.perimetre, sien.realise.personnel, sien.part]).toEqual([3, 1, 2]);
  });
});

describe("ETP en mission et croissance organique", () => {
  it("un temps partiel compte au prorata, plein temps sinon ; salarié ou freelance par le contrat", () => {
    expect(poidsEtp(60)).toBe(60);
    expect(poidsEtp(null)).toBe(100);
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
    // Démarrée dans le trimestre, à 60 % : 0,6 ETP et un D+.
    const partiel = await mission(p.manager.id, "FREELANCE", { debut: "2026-10-15" }, 60);
    // Terminée dans le trimestre : plus en mission au 31 décembre, une fin.
    await mission(p.directeur.id, "SALARIE", { debut: "2026-03-01", fin: "2026-11-30" });
    return { ...p, partiel };
  }

  it("compte au dernier jour de la période, avec la croissance nette et le détail", async () => {
    const { founder, directeur, partiel } = await troisMissions();

    const lu = await lire(contexteDUn(founder), "TRIMESTRE", "2026-10-01");
    expect(lu.indicateurs).toContain("ETP");
    const etpDuDirecteur = lu.personnes.find((p) => p.id === directeur.id)!.etp!;
    expect(etpDuDirecteur.perimetre).toEqual({
      etpCentiemes: 160,
      salariesCentiemes: 100,
      freelancesCentiemes: 60,
      nonPrecisesCentiemes: 0,
      demarrages: 1,
      fins: 1,
    });
    expect(etpDuDirecteur.personnel!.etpCentiemes).toBe(0);

    // Le taux se règle par son propre chemin, journalisé.
    attendreReussite(await missions.changerTauxOccupation(partiel.id, { tauxOccupation: "" }, contexteDUn(founder)));
    const apres = await lire(contexteDUn(founder), "TRIMESTRE", "2026-10-01");
    expect(apres.personnes.find((p) => p.id === directeur.id)!.etp!.perimetre!.etpCentiemes).toBe(200);
    attendreEchec(await missions.changerTauxOccupation(partiel.id, { tauxOccupation: "140" }, contexteDUn(founder)));
  });

  it("la croissance organique est la variation des ETP, et celle du trimestre est la somme de ses mois", async () => {
    const { founder, manager, directeur } = await troisMissions();
    const perimetre = await perimetreDe(contexteDUn(founder), { partages: false });
    const croissance = async (debut: string, fin: string) => {
      const parPersonne = await lireCroissanceOrganique(perimetre, { debut: dateDeCle(debut), fin: bornesPeriode(fin, "MOIS").fin });
      return { manager: parPersonne.get(manager.id) ?? 0, directeur: parPersonne.get(directeur.id) ?? 0 };
    };
    expect(await croissance("2026-10-01", "2026-10-01")).toEqual({ manager: 60, directeur: 0 });
    expect(await croissance("2026-11-01", "2026-11-01")).toEqual({ manager: 0, directeur: 0 });
    expect(await croissance("2026-12-01", "2026-12-01")).toEqual({ manager: 0, directeur: -100 });
    expect(await croissance("2026-10-01", "2026-12-01")).toEqual({ manager: 60, directeur: -100 });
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
  it("reprend la saisie telle qu'elle a été tapée, sans remplacer ce qui est déjà fixé", async () => {
    const { founder, directeur, autreDirecteur } = await pyramide();
    const ctx = contexteDUn(founder);
    attendreReussite(await fixer(ctx, objectif(directeur.id, { indicateur: "RT", periodicite: "SEMAINE", debutPeriode: "2026-01-05", cible: "2" })));
    attendreReussite(await fixer(ctx, objectif(autreDirecteur.id, { indicateur: "RT", periodicite: "MOIS", debutPeriode: "2026-01-01", cible: "7" })));
    const enDecembre = new Date(2026, 11, 15);
    attendreReussite(
      await fixer(ctx, objectif(autreDirecteur.id, { indicateur: "RT", periodicite: "MOIS", debutPeriode: "2027-01-01", cible: "11" }), enDecembre),
    );

    const bilan = attendreReussite(await objectifs.reconduireObjectifsAnneePrecedente({ annee: 2027 }, ctx, enDecembre));
    expect([bilan.reconduits, bilan.dejaFixes]).toEqual([1, 1]);
    // « 2 / semaine » en 2027 : 2/5 par jour ouvré, sur 254 jours.
    expect(await valeurExacte(directeur.id, "RT", "2027-01-01", "2027-12-31")).toEqual(fraction(2 * 254, 5));
    expect(await valeur(autreDirecteur.id, "RT", "2027-01-01", "2027-12-31")).toBe(132);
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

    // LE PASSÉ À L'IDENTIQUE : 60 la semaine du 11 novembre, malgré ses quatre jours.
    expect(await valeur(manager.id, "COLD_CALL", "2026-11-09", "2026-11-15")).toBe(60);
    expect(await valeur(manager.id, "COLD_CALL", "2026-11-02", "2026-11-08")).toBe(60);
    expect(await valeur(manager.id, "BESOIN", "2026-11-01", "2026-11-30")).toBe(8);
    expect(await valeur(manager.id, "P_PLUS", "2026-11-09", "2026-11-15")).toBe(3);
    // LA SUITE : 60 par semaine pleine, 12 par jour ouvré en décembre.
    expect(await valeur(manager.id, "COLD_CALL", "2026-11-16", "2026-11-22")).toBe(60);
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
  it("seul qui porte REGLER_PILOTAGE règle la charge ; une exception vide suit le général", async () => {
    const [cosmic, founder] = await Promise.all([creerUtilisateur("COSMIC_FOUNDER"), creerUtilisateur("FOUNDER")]);
    const general = { seuilBesoinsPause: "8", seuilRdvTroisSemaines: "5", seuilAppelsParJour: "20", jourPointHebdo: "2" };

    attendreEchec(await reglages.modifierParametresPilotage(general, contexteDUn(founder)));
    attendreReussite(await reglages.modifierParametresPilotage(general, contexteDUn(cosmic)));
    attendreReussite(
      await reglages.modifierSeuilsPersonnels(founder.id, { seuilAppelsParJour: "30" }, contexteDUn(cosmic)),
    );

    expect(await reglages.seuilsDe(founder.id)).toEqual({
      seuilBesoinsPause: 8,
      seuilRdvTroisSemaines: 5,
      seuilAppelsParJour: 30,
      personnalises: true,
    });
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

