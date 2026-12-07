/**
 * =============================================================================
 *  L'entonnoir business — Cold call → P+ → RDV (lot 10a)
 * =============================================================================
 *  LA RÈGLE QUI COMPTE DEPUIS LE LOT 10a : un rendez-vous est un P+ quand il
 *  est PRIS, un RDV quand il est RÉALISÉ — chez un prospect comme chez un
 *  client. Ce qui distingue l'un de l'autre est l'ÉTIQUETTE du rendez-vous,
 *  figée à la prise : un prospect devenu client depuis ne réécrit pas
 *  l'histoire de ses rendez-vous.
 *
 *  Client = au moins un D+, ou déclaré client avant le CRM. Rien d'autre.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  compteEstClient,
  etapeBusinessDe,
  etatInitialRendezVous,
  exigeCompteRenduEtAction,
  natureDuCompte,
} from "@/lib/business";
import * as activites from "@/lib/services/activites";
import * as pilotage from "@/lib/services/pilotage";
import {
  attendreEchec,
  enProduction,
  attendreReussite,
  contexteDe,
  creerCompte,
  creerContact,
  creerUtilisateur,
} from "../outils";

// -----------------------------------------------------------------------------
//  La règle, sans base de données
// -----------------------------------------------------------------------------

describe("quelle marche pour quel échange", () => {
  const rdv = { type: "RDV", sens: "SORTANT", surUnCandidat: false };

  it("un rendez-vous est un P+, chez un prospect comme chez un client", () => {
    expect(etapeBusinessDe({ ...rdv, compteClient: false })).toBe("P_PLUS");
    expect(etapeBusinessDe({ ...rdv, compteClient: true })).toBe("P_PLUS");
  });

  it("client = un D+ ou une déclaration « déjà client avant le CRM », rien d'autre", () => {
    expect(compteEstClient({ ouvert: true, dejaClientAvantCrm: false })).toBe(true);
    expect(compteEstClient({ ouvert: false, dejaClientAvantCrm: true })).toBe(true);
    expect(compteEstClient({ ouvert: false, dejaClientAvantCrm: false })).toBe(false);
    // Un compte inconnu est un prospect : l'hypothèse qui ne fait pas
    // disparaître la marche de l'entonnoir.
    expect(natureDuCompte(null)).toBe("PROSPECT");
  });

  it("une visio compte comme un rendez-vous", () => {
    expect(etapeBusinessDe({ ...rdv, type: "VISIO", compteClient: false })).toBe("P_PLUS");
  });

  it("un appel sortant chez un prospect est un cold call", () => {
    expect(
      etapeBusinessDe({ type: "APPEL", sens: "SORTANT", compteClient: false, surUnCandidat: false }),
    ).toBe("COLD_CALL");
  });

  it("un appel ENTRANT n'en est pas un : ce n'est pas nous qui prospectons", () => {
    expect(
      etapeBusinessDe({ type: "APPEL", sens: "ENTRANT", compteClient: false, surUnCandidat: false }),
    ).toBeNull();
  });

  it("un appel sortant chez un client n'est pas un cold call", () => {
    expect(
      etapeBusinessDe({ type: "APPEL", sens: "SORTANT", compteClient: true, surUnCandidat: false }),
    ).toBeNull();
  });

  it("un échange avec un candidat n'est jamais une marche business", () => {
    // C'est du recrutement, qui a son propre entonnoir.
    expect(etapeBusinessDe({ ...rdv, compteClient: false, surUnCandidat: true })).toBeNull();
  });

  it("emails, messages et notes ne sont pas des marches", () => {
    for (const type of ["EMAIL", "LINKEDIN", "NOTE", "AUTRE", "ENTRETIEN"]) {
      expect(etapeBusinessDe({ type, sens: "SORTANT", compteClient: false, surUnCandidat: false })).toBeNull();
    }
  });

  it("à venir, un rendez-vous est forcément pris ; passé, réalisé sauf demande contraire", () => {
    const maintenant = new Date("2026-11-12T10:00");
    expect(etatInitialRendezVous(new Date("2026-11-20T10:00"), "REALISE", maintenant)).toBe("PRIS");
    expect(etatInitialRendezVous(new Date("2026-11-10T10:00"), null, maintenant)).toBe("REALISE");
    expect(etatInitialRendezVous(new Date("2026-11-10T10:00"), "PRIS", maintenant)).toBe("PRIS");
  });

  it("seul le rendez-vous RÉALISÉ exige compte rendu et prochaine action", () => {
    // Un P+ s'obtient au téléphone : il n'y a encore rien à raconter.
    expect(exigeCompteRenduEtAction("REALISE")).toBe(true);
    expect(exigeCompteRenduEtAction("PRIS")).toBe(false);
    expect(exigeCompteRenduEtAction(null)).toBe(false);
  });
});

// -----------------------------------------------------------------------------
//  Le service : ce qu'il pose, et ce qu'il refuse
// -----------------------------------------------------------------------------

/** Échange minimal, comme l'enverra l'API : rien que l'obligatoire. */
function echange(surcharge: Record<string, unknown> = {}) {
  return {
    type: "RDV",
    sujet: "Point sur le besoin Data",
    dateActivite: "2026-10-16T14:00",
    ...surcharge,
  };
}

const complet = {
  compteRendu: "Périmètre confirmé, deux profils attendus avant la fin du mois.",
  prochaineActionTitre: "Envoyer deux CV",
  prochaineActionEcheanceLe: "2026-10-23T09:00",
};

describe("le service pose l'étape et exige ce qu'il faut", () => {
  it("pose un P+ réalisé, étiqueté prospect, sur un rendez-vous passé chez un prospect", async () => {
    const [moi, compte] = await Promise.all([creerUtilisateur(), creerCompte()]);

    const creee = attendreReussite(
      await activites.creerActivite(
        echange({ compteId: compte.id, ...complet }),
        contexteDe(moi.id),
      ),
    );

    expect(creee.etapeBusiness).toBe("P_PLUS");
    expect(creee.etatRendezVous).toBe("REALISE");
    expect(creee.natureCompte).toBe("PROSPECT");
    // Saisi après coup : il a été pris au plus tard le jour où il a eu lieu.
    expect(creee.rendezVousPrisLe).toEqual(new Date("2026-10-16T14:00"));
  });

  it("le statut CLIENT saisi ne suffit pas : il faut un D+ ou la case « déjà client »", async () => {
    const [moi, compte] = await Promise.all([creerUtilisateur(), creerCompte()]);
    await db.compte.update({ where: { id: compte.id }, data: { statut: "CLIENT" } });

    const sansCase = attendreReussite(
      await activites.creerActivite(echange({ compteId: compte.id, ...complet }), contexteDe(moi.id)),
    );
    expect(sansCase.natureCompte).toBe("PROSPECT");

    await db.compte.update({ where: { id: compte.id }, data: { dejaClientAvantCrm: true } });
    const avecCase = attendreReussite(
      await activites.creerActivite(echange({ compteId: compte.id, ...complet }), contexteDe(moi.id)),
    );
    expect(avecCase.natureCompte).toBe("CLIENT");
  });

  it("remonte au compte à travers le contact", async () => {
    const [moi, compte] = await Promise.all([creerUtilisateur(), creerCompte()]);
    await db.compte.update({ where: { id: compte.id }, data: { dejaClientAvantCrm: true } });
    const contact = await db.contact.create({
      data: { prenom: "Camille", nom: "Rivière", compteId: compte.id },
    });

    const creee = attendreReussite(
      await activites.creerActivite(
        echange({ contactId: contact.id, ...complet }),
        contexteDe(moi.id),
      ),
    );

    // C'est l'entreprise qui est prospect ou cliente, pas la personne.
    expect(creee.natureCompte).toBe("CLIENT");
  });

  it("l'étiquette reste figée quand le compte devient client ensuite", async () => {
    const [moi, compte] = await Promise.all([creerUtilisateur(), creerCompte()]);
    const creee = attendreReussite(
      await activites.creerActivite(
        echange({ compteId: compte.id, ...complet }),
        contexteDe(moi.id),
      ),
    );

    await db.compte.update({ where: { id: compte.id }, data: { dejaClientAvantCrm: true } });

    // Recalculer à la lecture réécrirait l'histoire : l'objectif « P+
    // prospects » des semaines passées changerait tout seul.
    const relue = await db.activite.findUniqueOrThrow({ where: { id: creee.id } });
    expect(relue.etapeBusiness).toBe("P_PLUS");
    expect(relue.natureCompte).toBe("PROSPECT");
  });

  it("refuse un rendez-vous RÉALISÉ sans compte rendu ni prochaine action (règle éteinte, production)", async () => {
    const [moi, compte] = await Promise.all([creerUtilisateur(), creerCompte()]);

    const refus = attendreEchec(
      await enProduction(() => activites.creerActivite(echange({ compteId: compte.id }), contexteDe(moi.id))),
    );

    expect(refus.message).toContain("RDV");
    expect(refus.erreurs?.compteRendu).toBeDefined();
    expect(refus.erreurs?.prochaineActionTitre).toBeDefined();
    expect(refus.erreurs?.prochaineActionEcheanceLe).toBeDefined();
  });

  it("accepte un rendez-vous PRIS sans compte rendu : on vient de l'obtenir", async () => {
    const [moi, compte] = await Promise.all([creerUtilisateur(), creerCompte()]);
    const dansUneSemaine = new Date(Date.now() + 7 * 24 * 3600 * 1000);

    const creee = attendreReussite(
      await activites.creerActivite(
        echange({ compteId: compte.id, dateActivite: dansUneSemaine.toISOString() }),
        contexteDe(moi.id),
      ),
    );

    expect(creee.etatRendezVous).toBe("PRIS");
    expect(creee.rendezVousPrisLe!.getTime()).toBeLessThanOrEqual(Date.now());
  });

  it("refuse une prochaine action sans date (règle éteinte, production)", async () => {
    const [moi, compte] = await Promise.all([creerUtilisateur(), creerCompte()]);

    const refus = attendreEchec(
      await enProduction(() =>
        activites.creerActivite(
          echange({ compteId: compte.id, ...complet, prochaineActionEcheanceLe: "" }),
          contexteDe(moi.id),
        ),
      ),
    );

    // Une action sans date ne remonte jamais dans « À faire ».
    expect(refus.erreurs?.prochaineActionEcheanceLe).toBeDefined();
  });

  it("lot S3 : un RDV RÉALISÉ sans rien passe — « Relancer » sept jours ouvrés plus tard, à 9 h", async () => {
    const [moi, compte] = await Promise.all([creerUtilisateur(), creerCompte()]);

    const rdv = attendreReussite(await activites.creerActivite(echange({ compteId: compte.id }), contexteDe(moi.id)));
    expect([rdv.etatRendezVous, rdv.compteRendu]).toEqual(["REALISE", null]);

    const tache = await db.tache.findFirstOrThrow({ where: { compteId: compte.id } });
    expect(tache.titre).toBe("Relancer");
    // Une date saisie l'emporte ; sans elle, 7 jours ouvrés après la saisie.
    expect(tache.echeanceLe?.getHours()).toBe(9);
    expect([0, 6]).not.toContain(tache.echeanceLe?.getDay());
  });

  it("n'exige rien de tel sur un cold call", async () => {
    const [moi, contact] = await Promise.all([creerUtilisateur(), creerContact()]);

    const creee = attendreReussite(
      await activites.creerActivite(
        echange({ type: "APPEL", sens: "SORTANT", contactId: contact.id, sujet: "Cold call" }),
        contexteDe(moi.id),
      ),
    );

    expect(creee.etapeBusiness).toBe("COLD_CALL");
  });
});

describe("la prochaine action naît avec l'échange", () => {
  it("crée la tâche dans la même transaction, et la journalise", async () => {
    const [moi, compte] = await Promise.all([creerUtilisateur(), creerCompte()]);

    attendreReussite(
      await activites.creerActivite(
        echange({ compteId: compte.id, ...complet }),
        contexteDe(moi.id),
      ),
    );

    const taches = await db.tache.findMany({ where: { compteId: compte.id } });
    expect(taches).toHaveLength(1);
    expect(taches[0].titre).toBe("Envoyer deux CV");
    expect(taches[0].echeanceLe).toEqual(new Date("2026-10-23T09:00"));
    expect(taches[0].assigneAId).toBe(moi.id);

    const trace = await db.journalModification.findMany({
      where: { objet: "TACHE", objetId: taches[0].id },
    });
    expect(trace.map((ligne) => ligne.action)).toEqual(["CREATION"]);
  });

  it("ne laisse aucune tâche derrière elle quand l'échange est refusé", async () => {
    const [moi, compte] = await Promise.all([creerUtilisateur(), creerCompte()]);

    // Sujet vide : la validation refuse. La tâche ne doit pas exister pour
    // autant — c'est tout l'intérêt de la transaction unique.
    attendreEchec(
      await activites.creerActivite(
        echange({ compteId: compte.id, ...complet, sujet: "" }),
        contexteDe(moi.id),
      ),
    );

    expect(await db.tache.count()).toBe(0);
  });

  it("accepte une relance facultative sur un échange qui n'est pas une marche", async () => {
    const [moi, contact] = await Promise.all([creerUtilisateur(), creerContact()]);

    attendreReussite(
      await activites.creerActivite(
        echange({ type: "EMAIL", contactId: contact.id, ...complet }),
        contexteDe(moi.id),
      ),
    );

    expect(await db.tache.count()).toBe(1);
  });

  it("n'en crée aucune quand elle n'est pas demandée", async () => {
    const [moi, contact] = await Promise.all([creerUtilisateur(), creerContact()]);

    attendreReussite(
      await activites.creerActivite(
        echange({ type: "EMAIL", contactId: contact.id }),
        contexteDe(moi.id),
      ),
    );

    expect(await db.tache.count()).toBe(0);
  });
});

// -----------------------------------------------------------------------------
//  Lot 10a — P+ puis RDV, l'issue d'un rendez-vous, la relance du lendemain
// -----------------------------------------------------------------------------

/** Un rendez-vous pris hier, encore sans issue. */
async function rendezVousPrisHier(auteurId: string, compteId: string) {
  const hier = new Date();
  hier.setDate(hier.getDate() - 1);
  hier.setHours(14, 0, 0, 0);
  return attendreReussite(
    await activites.creerActivite(
      echange({ compteId, dateActivite: hier.toISOString(), etatRendezVous: "PRIS" }),
      contexteDe(auteurId),
    ),
  );
}

describe("un P+ devient RDV quand il a eu lieu", () => {
  it("compte le P+ et le RDV séparément, chacun à sa date", async () => {
    const [moi, compte] = await Promise.all([creerUtilisateur(), creerCompte()]);
    const contexte = contexteDe(moi.id);
    const rdv = await rendezVousPrisHier(moi.id, compte.id);

    const avant = await pilotage.lireEntonnoir({ portee: "groupe", proprietaireId: moi.id, semaines: 2 }, contexte);
    const nombre = (entonnoir: typeof avant, marche: string) =>
      entonnoir.entonnoir.find((m) => m.valeur === marche)?.nombre;
    expect(nombre(avant, "P_PLUS")).toBe(1);
    expect(nombre(avant, "RDV")).toBe(0);

    attendreReussite(
      await activites.conclureRendezVous(rdv.id, { issue: "REALISE", ...complet }, contexteDe(moi.id)),
    );

    const apres = await pilotage.lireEntonnoir({ portee: "groupe", proprietaireId: moi.id, semaines: 2 }, contexte);
    expect(nombre(apres, "P_PLUS")).toBe(1);
    expect(nombre(apres, "RDV")).toBe(1);
    expect(apres.entonnoir.find((m) => m.valeur === "P_PLUS")?.dontProspects).toBe(1);
  });

  it("un P+ annulé reste un P+, jamais un RDV", async () => {
    const [moi, compte] = await Promise.all([creerUtilisateur(), creerCompte()]);
    const contexte = contexteDe(moi.id);
    const rdv = await rendezVousPrisHier(moi.id, compte.id);

    attendreReussite(await activites.conclureRendezVous(rdv.id, { issue: "ANNULE" }, contexteDe(moi.id)));

    const entonnoir = await pilotage.lireEntonnoir({ portee: "groupe", proprietaireId: moi.id, semaines: 2 }, contexte);
    expect(entonnoir.entonnoir.find((m) => m.valeur === "P_PLUS")?.nombre).toBe(1);
    expect(entonnoir.entonnoir.find((m) => m.valeur === "RDV")?.nombre).toBe(0);
  });

  it("réalisé, il exige compte rendu et prochaine action, et crée la tâche", async () => {
    const [moi, compte] = await Promise.all([creerUtilisateur(), creerCompte()]);
    const rdv = await rendezVousPrisHier(moi.id, compte.id);

    const refus = attendreEchec(
      await enProduction(() => activites.conclureRendezVous(rdv.id, { issue: "REALISE" }, contexteDe(moi.id))),
    );
    expect(refus.erreurs?.compteRendu).toBeDefined();

    attendreReussite(
      await activites.conclureRendezVous(rdv.id, { issue: "REALISE", ...complet }, contexteDe(moi.id)),
    );
    expect(await db.tache.count({ where: { compteId: compte.id } })).toBe(1);
    const trace = await db.journalModification.findFirst({
      where: { objet: "ACTIVITE", objetId: rdv.id, champ: "etatRendezVous" },
    });
    expect([trace?.ancienneValeur, trace?.nouvelleValeur]).toEqual(["PRIS", "REALISE"]);
  });

  it("refuse de déclarer réalisé un rendez-vous à venir", async () => {
    const [moi, compte] = await Promise.all([creerUtilisateur(), creerCompte()]);
    const demain = new Date(Date.now() + 24 * 3600 * 1000);
    const rdv = attendreReussite(
      await activites.creerActivite(
        echange({ compteId: compte.id, dateActivite: demain.toISOString() }),
        contexteDe(moi.id),
      ),
    );

    attendreEchec(
      await activites.conclureRendezVous(rdv.id, { issue: "REALISE", ...complet }, contexteDe(moi.id)),
    );
  });
});

describe("la relance du lendemain", () => {
  it("un P+ dont la date est passée remonte chez son auteur, et chez lui seul", async () => {
    const [moi, collegue, compte] = await Promise.all([creerUtilisateur(), creerUtilisateur(), creerCompte()]);
    const rdv = await rendezVousPrisHier(moi.id, compte.id);

    const miens = await activites.listerRendezVousAConclure(contexteDe(moi.id));
    expect(miens.map((r) => r.id)).toEqual([rdv.id]);
    expect(await activites.listerRendezVousAConclure(contexteDe(collegue.id))).toEqual([]);
  });

  it("n'est pas une tâche stockée : elle disparaît dès que le rendez-vous a une issue", async () => {
    const [moi, compte] = await Promise.all([creerUtilisateur(), creerCompte()]);
    const rdv = await rendezVousPrisHier(moi.id, compte.id);
    const taches = await db.tache.count();

    attendreReussite(await activites.conclureRendezVous(rdv.id, { issue: "NON_HONORE" }, contexteDe(moi.id)));

    expect(await activites.listerRendezVousAConclure(contexteDe(moi.id))).toEqual([]);
    // Règle 20 : rien n'a été posé, rien n'est à nettoyer.
    expect(await db.tache.count()).toBe(taches);
  });

  it("un rendez-vous du jour même n'est pas encore relancé", async () => {
    const [moi, compte] = await Promise.all([creerUtilisateur(), creerCompte()]);
    const ceMatin = new Date();
    ceMatin.setHours(0, 30, 0, 0);
    attendreReussite(
      await activites.creerActivite(
        echange({ compteId: compte.id, dateActivite: ceMatin.toISOString(), etatRendezVous: "PRIS" }),
        contexteDe(moi.id),
      ),
    );

    expect(await activites.listerRendezVousAConclure(contexteDe(moi.id))).toEqual([]);
  });
});

