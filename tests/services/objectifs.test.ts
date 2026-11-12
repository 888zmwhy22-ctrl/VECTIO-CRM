/**
 * =============================================================================
 *  Objectifs en cascade et réglages du pilotage (lot 10a)
 * =============================================================================
 *  QUI FIXE QUOI se lit dans l'organigramme : ses n-1 directs, et soi-même
 *  seulement au sommet. Un Manager ne fixe pas les siens ; un Directeur fixe
 *  ceux de ses n-1, pas ceux d'un autre Directeur.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { clePeriode, periodePrecedente } from "@/lib/periodes";
import * as objectifs from "@/lib/services/objectifs";
import * as reglages from "@/lib/services/reglages-pilotage";
import * as comptes from "@/lib/services/comptes";
import {
  attendreEchec,
  attendreReussite,
  contexteDUn,
  creerCompte,
  creerUtilisateur,
} from "../outils";

const MOIS = clePeriode(new Date("2026-11-12T12:00"), "MOIS");
const SEMAINE = clePeriode(new Date("2026-11-12T12:00"), "SEMAINE");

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
    niveau: "PERSONNEL",
    periodicite: "MOIS",
    debutPeriode: MOIS,
    indicateur: "P_PLUS",
    cible: "6",
    ...surcharge,
  };
}

describe("qui fixe quels objectifs", () => {
  it("un Manager ne fixe pas ses propres objectifs : il a un responsable", async () => {
    const { manager } = await pyramide();

    const refus = attendreEchec(await objectifs.fixerObjectif(objectif(manager.id), contexteDUn(manager)));
    expect(refus.code).toBe("DROIT");
    expect(refus.message).toContain("responsable");
  });

  it("un Directeur fixe ceux de ses n-1, mais pas ceux d'un autre Directeur ni de son équipe", async () => {
    const { directeur, autreDirecteur, manager, collegueDAutre } = await pyramide();

    attendreReussite(await objectifs.fixerObjectif(objectif(manager.id), contexteDUn(directeur)));
    attendreEchec(await objectifs.fixerObjectif(objectif(autreDirecteur.id), contexteDUn(directeur)));
    attendreEchec(await objectifs.fixerObjectif(objectif(collegueDAutre.id), contexteDUn(directeur)));
  });

  it("au sommet, on fixe les siens, et ceux de ses n-1 — pas ceux des n-2", async () => {
    const { founder, directeur, manager } = await pyramide();

    attendreReussite(await objectifs.fixerObjectif(objectif(founder.id), contexteDUn(founder)));
    attendreReussite(await objectifs.fixerObjectif(objectif(directeur.id), contexteDUn(founder)));
    // La cascade : le Manager relève de son Directeur.
    attendreEchec(await objectifs.fixerObjectif(objectif(manager.id), contexteDUn(founder)));
  });

  it("un objectif d'équipe ne se fixe qu'à qui a des n-1", async () => {
    const { directeur, manager } = await pyramide();

    attendreEchec(
      await objectifs.fixerObjectif(objectif(manager.id, { niveau: "EQUIPE" }), contexteDUn(directeur)),
    );
  });

  it("sans la permission, rien ne se fixe, même pour ses n-1", async () => {
    const recruteur = await creerUtilisateur("RECRUTEUR");
    const alternant = await creerUtilisateur("ALTERNANT", { responsableId: recruteur.id });

    const refus = attendreEchec(await objectifs.fixerObjectif(objectif(alternant.id), contexteDUn(recruteur)));
    expect(refus.code).toBe("DROIT");
  });
});

describe("la forme d'un objectif", () => {
  it("le CA se fixe au mois, en euros, et se stocke en centimes", async () => {
    const { founder, directeur } = await pyramide();

    attendreEchec(
      await objectifs.fixerObjectif(
        objectif(directeur.id, { indicateur: "CA", periodicite: "SEMAINE", debutPeriode: SEMAINE, cible: "20000" }),
        contexteDUn(founder),
      ),
    );
    const fixe = attendreReussite(
      await objectifs.fixerObjectif(objectif(directeur.id, { indicateur: "CA", cible: "80 000" }), contexteDUn(founder)),
    );
    expect(fixe?.cible).toBe(8_000_000);
  });

  it("refuse une semaine qui ne commence pas un lundi, et « prospects » hors P+ et RDV", async () => {
    const { founder, directeur } = await pyramide();

    attendreEchec(
      await objectifs.fixerObjectif(
        objectif(directeur.id, { periodicite: "SEMAINE", debutPeriode: "2026-11-12" }),
        contexteDUn(founder),
      ),
    );
    attendreEchec(
      await objectifs.fixerObjectif(
        objectif(directeur.id, { indicateur: "RT", prospectsSeulement: true }),
        contexteDUn(founder),
      ),
    );
    attendreReussite(
      await objectifs.fixerObjectif(objectif(directeur.id, { prospectsSeulement: true }), contexteDUn(founder)),
    );
  });

  it("une cible vidée archive l'objectif, refixée le restaure — et le journal garde tout", async () => {
    const { founder, directeur } = await pyramide();
    const cree = attendreReussite(await objectifs.fixerObjectif(objectif(directeur.id), contexteDUn(founder)));

    attendreReussite(await objectifs.fixerObjectif(objectif(directeur.id, { cible: "" }), contexteDUn(founder)));
    expect((await db.objectif.findUniqueOrThrow({ where: { id: cree!.id } })).archiveLe).not.toBeNull();

    attendreReussite(await objectifs.fixerObjectif(objectif(directeur.id, { cible: "9" }), contexteDUn(founder)));
    const relu = await db.objectif.findUniqueOrThrow({ where: { id: cree!.id } });
    expect([relu.archiveLe, relu.cible]).toEqual([null, 9]);

    const actions = await db.journalModification.findMany({
      where: { objet: "OBJECTIF", objetId: cree!.id },
      select: { action: true },
    });
    expect(actions.map((ligne) => ligne.action)).toEqual(
      expect.arrayContaining(["CREATION", "ARCHIVAGE", "RESTAURATION", "MODIFICATION"]),
    );
  });
});

describe("l'alerte de cohérence", () => {
  it("signale une équipe dont les objectifs personnels n'atteignent pas l'objectif d'équipe", async () => {
    const { founder, directeur, manager } = await pyramide();
    const ctxFounder = contexteDUn(founder);
    const ctxDirecteur = contexteDUn(directeur);

    attendreReussite(await objectifs.fixerObjectif(objectif(directeur.id, { niveau: "EQUIPE", cible: "20" }), ctxFounder));
    attendreReussite(await objectifs.fixerObjectif(objectif(directeur.id, { cible: "6" }), ctxFounder));
    attendreReussite(await objectifs.fixerObjectif(objectif(manager.id, { cible: "8" }), ctxDirecteur));

    const lu = attendreReussite(
      await objectifs.lireObjectifs({ periodicite: "MOIS", debutPeriode: MOIS }, ctxFounder),
    );
    expect(lu.alertes).toEqual([
      expect.objectContaining({ utilisateurId: directeur.id, indicateur: "P_PLUS", cibleEquipe: 20, sommePersonnels: 14 }),
    ]);

    // L'équipe atteint son objectif : l'alerte se tait d'elle-même.
    attendreReussite(await objectifs.fixerObjectif(objectif(manager.id, { cible: "14" }), ctxDirecteur));
    const apres = attendreReussite(
      await objectifs.lireObjectifs({ periodicite: "MOIS", debutPeriode: MOIS }, ctxFounder),
    );
    expect(apres.alertes).toEqual([]);
  });

  it("montre à chacun ce qu'il peut fixer, case par case", async () => {
    const { directeur, manager } = await pyramide();

    const lu = attendreReussite(
      await objectifs.lireObjectifs({ periodicite: "MOIS", debutPeriode: MOIS }, contexteDUn(directeur)),
    );
    const parId = new Map(lu.personnes.map((personne) => [personne.id, personne.peutFixer]));
    expect(parId.get(directeur.id)).toEqual({ PERSONNEL: false, EQUIPE: false });
    expect(parId.get(manager.id)).toEqual({ PERSONNEL: true, EQUIPE: false });
  });
});

describe("copier la période précédente", () => {
  it("recopie ce qu'on peut fixer, sans écraser ce qui est déjà fixé", async () => {
    const { founder, directeur, autreDirecteur } = await pyramide();
    const ctx = contexteDUn(founder);
    const avant = periodePrecedente(MOIS, "MOIS");

    attendreReussite(await objectifs.fixerObjectif(objectif(directeur.id, { debutPeriode: avant, cible: "5" }), ctx));
    attendreReussite(await objectifs.fixerObjectif(objectif(autreDirecteur.id, { debutPeriode: avant, cible: "7" }), ctx));
    attendreReussite(await objectifs.fixerObjectif(objectif(autreDirecteur.id, { cible: "11" }), ctx));

    const bilan = attendreReussite(
      await objectifs.copierObjectifsPeriodePrecedente({ periodicite: "MOIS", debutPeriode: MOIS }, ctx),
    );
    expect([bilan.copies, bilan.dejaFixes]).toEqual([1, 1]);

    const cibles = await db.objectif.findMany({
      where: { debutPeriode: MOIS, archiveLe: null },
      select: { utilisateurId: true, cible: true },
    });
    expect(new Map(cibles.map((ligne) => [ligne.utilisateurId, ligne.cible]))).toEqual(
      new Map([
        [directeur.id, 5],
        [autreDirecteur.id, 11],
      ]),
    );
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
