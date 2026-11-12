/**
 * =============================================================================
 *  Objectifs répartis en cascade et réglages du pilotage (lot 10a, corrigé)
 * =============================================================================
 *  QUI FIXE QUOI se lit dans l'organigramme : ses n-1 directs, et soi-même
 *  seulement au sommet. L'objectif de qui a des n-1 porte sur son périmètre ;
 *  sa PART est ce qui reste après répartition — calculée, jamais saisie.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { clePeriode, periodePrecedente } from "@/lib/periodes";
import * as objectifs from "@/lib/services/objectifs";
import * as reglages from "@/lib/services/reglages-pilotage";
import * as comptes from "@/lib/services/comptes";
import * as missions from "@/lib/services/missions";
import { natureDuContrat, poidsEtp } from "@/lib/services/indicateurs";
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

const MOIS = clePeriode(new Date("2026-11-12T12:00"), "MOIS");
const SEMAINE = clePeriode(new Date("2026-11-12T12:00"), "SEMAINE");
const TRIMESTRE = clePeriode(new Date("2026-11-12T12:00"), "TRIMESTRE");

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
    debutPeriode: MOIS,
    indicateur: "P_PLUS",
    cible: "6",
    ...surcharge,
  };
}

const lire = async (contexte: ReturnType<typeof contexteDUn>, periode = { periodicite: "MOIS", debutPeriode: MOIS }) =>
  attendreReussite(await objectifs.lireObjectifs(periode, contexte));

describe("qui attribue quels objectifs", () => {
  it("un Manager ne fixe pas son propre objectif : il le reçoit de son responsable", async () => {
    const { manager } = await pyramide();

    const refus = attendreEchec(await objectifs.fixerObjectif(objectif(manager.id), contexteDUn(manager)));
    expect(refus.code).toBe("DROIT");
    expect(refus.message).toContain("responsable");
  });

  it("un Directeur attribue à ses n-1, pas à un autre Directeur ni à son équipe", async () => {
    const { directeur, autreDirecteur, manager, collegueDAutre } = await pyramide();

    attendreReussite(await objectifs.fixerObjectif(objectif(manager.id), contexteDUn(directeur)));
    attendreEchec(await objectifs.fixerObjectif(objectif(autreDirecteur.id), contexteDUn(directeur)));
    attendreEchec(await objectifs.fixerObjectif(objectif(collegueDAutre.id), contexteDUn(directeur)));
  });

  it("au sommet, on fixe le sien et on attribue à ses n-1 — pas aux n-2", async () => {
    const { founder, directeur, manager } = await pyramide();

    attendreReussite(await objectifs.fixerObjectif(objectif(founder.id), contexteDUn(founder)));
    attendreReussite(await objectifs.fixerObjectif(objectif(directeur.id), contexteDUn(founder)));
    // La cascade : le Manager reçoit le sien de son Directeur.
    attendreEchec(await objectifs.fixerObjectif(objectif(manager.id), contexteDUn(founder)));
  });

  it("sans la permission, rien ne s'attribue, même à ses n-1", async () => {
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

  it("les ETP se fixent au trimestre en centièmes, jamais à la semaine", async () => {
    const { founder, directeur } = await pyramide();

    attendreEchec(
      await objectifs.fixerObjectif(
        objectif(directeur.id, { indicateur: "ETP", periodicite: "SEMAINE", debutPeriode: SEMAINE }),
        contexteDUn(founder),
      ),
    );
    const fixe = attendreReussite(
      await objectifs.fixerObjectif(
        objectif(directeur.id, { indicateur: "ETP", periodicite: "TRIMESTRE", debutPeriode: TRIMESTRE, cible: "12,5" }),
        contexteDUn(founder),
      ),
    );
    expect(fixe?.cible).toBe(1250);
  });

  it("« Shootés » n'est plus un indicateur d'objectif", async () => {
    const { founder, directeur } = await pyramide();

    attendreEchec(await objectifs.fixerObjectif(objectif(directeur.id, { indicateur: "SHOOTE" }), contexteDUn(founder)));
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

describe("la répartition en cascade", () => {
  it("la part est l'objectif moins ce qui est attribué aux n-1 directs, et se calcule", async () => {
    const { founder, directeur, autreDirecteur, manager } = await pyramide();
    const ctxFounder = contexteDUn(founder);

    attendreReussite(await objectifs.fixerObjectif(objectif(founder.id, { cible: "10" }), ctxFounder));
    attendreReussite(await objectifs.fixerObjectif(objectif(directeur.id, { cible: "3" }), ctxFounder));
    attendreReussite(await objectifs.fixerObjectif(objectif(autreDirecteur.id, { cible: "1" }), ctxFounder));
    // Le n-2 ne compte pas dans la part du Founder : il est dans les 3 du Directeur.
    attendreReussite(await objectifs.fixerObjectif(objectif(manager.id, { cible: "2" }), contexteDUn(directeur)));

    const lu = await lire(ctxFounder);
    const de = (id: string) => lu.objectifs.find((o) => o.utilisateurId === id)!;
    expect([de(founder.id).cible, de(founder.id).reparti, de(founder.id).part]).toEqual([10, 4, 6]);
    expect([de(directeur.id).reparti, de(directeur.id).part]).toEqual([2, 1]);
    expect(de(manager.id).part).toBe(2);
    // Aucune colonne de part : elle n'existe qu'à la lecture.
    expect(Object.keys(await db.objectif.findFirstOrThrow())).not.toContain("part");
    expect(lu.alertes).toEqual([]);
  });

  it("alerte seulement quand la somme attribuée dépasse l'objectif (part négative)", async () => {
    const { founder, directeur, autreDirecteur } = await pyramide();
    const ctx = contexteDUn(founder);

    attendreReussite(await objectifs.fixerObjectif(objectif(founder.id, { cible: "5" }), ctx));
    attendreReussite(await objectifs.fixerObjectif(objectif(directeur.id, { cible: "4" }), ctx));
    expect((await lire(ctx)).alertes).toEqual([]);

    attendreReussite(await objectifs.fixerObjectif(objectif(autreDirecteur.id, { cible: "3" }), ctx));
    expect((await lire(ctx)).alertes).toEqual([
      expect.objectContaining({ utilisateurId: founder.id, indicateur: "P_PLUS", cible: 5, reparti: 7, part: -2 }),
    ]);
  });

  it("ne somme pas un objectif « prospects » avec un objectif total, et le dit", async () => {
    const { founder, directeur } = await pyramide();
    const ctx = contexteDUn(founder);

    attendreReussite(await objectifs.fixerObjectif(objectif(founder.id, { cible: "5" }), ctx));
    attendreReussite(await objectifs.fixerObjectif(objectif(directeur.id, { cible: "9", prospectsSeulement: true }), ctx));

    const sien = (await lire(ctx)).objectifs.find((o) => o.utilisateurId === founder.id)!;
    expect([sien.reparti, sien.part, sien.nonComparables]).toEqual([0, 5, 1]);
  });

  it("montre à chacun à qui il peut attribuer", async () => {
    const { directeur, manager } = await pyramide();

    const lu = await lire(contexteDUn(directeur));
    const peut = new Map(lu.personnes.map((personne) => [personne.id, personne.peutFixer]));
    expect(peut.get(directeur.id)).toBe(false);
    expect(peut.get(manager.id)).toBe(true);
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

    attendreReussite(await objectifs.fixerObjectif(objectif(directeur.id, { indicateur: "D_PLUS", cible: "4" }), ctx));
    attendreReussite(
      await objectifs.fixerObjectif(objectif(manager.id, { indicateur: "D_PLUS", cible: "2" }), contexteDUn(directeur)),
    );

    const lu = await lire(ctx);
    const sien = lu.objectifs.find((o) => o.utilisateurId === directeur.id && o.indicateur === "D_PLUS")!;
    // Le périmètre (3) se compare à l'objectif (4), sa production (1) à sa part (2).
    expect([sien.realise.perimetre, sien.realise.personnel, sien.part]).toEqual([3, 1, 2]);
  });
});

describe("ETP en mission", () => {
  it("un temps partiel compte au prorata, plein temps sinon ; salarié ou freelance par le contrat", () => {
    expect(poidsEtp(60)).toBe(60);
    expect(poidsEtp(null)).toBe(100);
    expect(natureDuContrat({ propositionContrat: "FREELANCE", typeContrat: "SALARIE" })).toBe("FREELANCE");
    expect(natureDuContrat({ propositionContrat: null, typeContrat: "LES_DEUX" })).toBeNull();
  });

  it("compte au dernier jour de la période, avec la croissance nette et le détail", async () => {
    const { founder, directeur, manager } = await pyramide();
    const compte = await creerCompte();
    const besoin = await creerBesoinEnBase({ compteId: compte.id });
    const mission = async (
      proprietaireId: string,
      contrat: string,
      dates: { debut: string; fin?: string },
      taux?: number,
    ) => {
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
    await mission(manager.id, "SALARIE", { debut: "2026-06-01" });
    // Démarrée dans le trimestre, à 60 % : 0,6 ETP et un D+.
    const partiel = await mission(manager.id, "FREELANCE", { debut: "2026-10-15" }, 60);
    // Terminée dans le trimestre : plus en mission au 31 décembre, une fin.
    await mission(directeur.id, "SALARIE", { debut: "2026-03-01", fin: "2026-11-30" });

    const lu = await lire(contexteDUn(founder), { periodicite: "TRIMESTRE", debutPeriode: TRIMESTRE });
    expect(lu.indicateurs).toEqual(["ETP"]);
    const etpDuDirecteur = lu.personnes.find((p) => p.id === directeur.id)!.etp!;
    expect(etpDuDirecteur.perimetre).toEqual({
      etpCentiemes: 160,
      salariesCentiemes: 100,
      freelancesCentiemes: 60,
      nonPrecisesCentiemes: 0,
      demarrages: 1,
      fins: 1,
    });
    expect(etpDuDirecteur.personnel.etpCentiemes).toBe(0);

    // Le taux se règle par son propre chemin, journalisé.
    attendreReussite(await missions.changerTauxOccupation(partiel.id, { tauxOccupation: "" }, contexteDUn(founder)));
    const apres = await lire(contexteDUn(founder), { periodicite: "TRIMESTRE", debutPeriode: TRIMESTRE });
    expect(apres.personnes.find((p) => p.id === directeur.id)!.etp!.perimetre.etpCentiemes).toBe(200);
    attendreEchec(await missions.changerTauxOccupation(partiel.id, { tauxOccupation: "140" }, contexteDUn(founder)));
  });
});

describe("copier la période précédente", () => {
  it("recopie ce qu'on peut attribuer, sans écraser ce qui est déjà fixé", async () => {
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
