/**
 * =============================================================================
 *  L'entonnoir business — Cold call → P+ → RDV
 * =============================================================================
 *  LA RÈGLE QUI COMPTE : le BM saisit « rendez-vous », et l'outil décide seul
 *  si c'est un P+ (prospect) ou un RDV (client). Un BM qui devrait choisir
 *  lui-même se tromperait, et le jour où un prospect devient client, personne
 *  ne penserait à changer d'étiquette.
 *
 *  Et l'étape est STOCKÉE : un prospect devenu client depuis ne doit pas
 *  réécrire l'histoire de ses P+.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { estClient, etapeBusinessDe, exigeCompteRenduEtAction } from "@/lib/business";
import * as activites from "@/lib/services/activites";
import {
  attendreEchec,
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

  it("un rendez-vous chez un prospect est un P+", () => {
    expect(etapeBusinessDe({ ...rdv, statutCompte: "PROSPECT" })).toBe("P_PLUS");
    expect(etapeBusinessDe({ ...rdv, statutCompte: "PROSPECT_QUALIFIE" })).toBe("P_PLUS");
  });

  it("le même rendez-vous chez un client est un RDV", () => {
    expect(etapeBusinessDe({ ...rdv, statutCompte: "CLIENT" })).toBe("RDV");
  });

  it("un client inactif reste un client : ce n'est pas une première rencontre", () => {
    // Compter un P+ là-dessus gonflerait la prospection d'un contact qui n'en
    // est pas une.
    expect(estClient("CLIENT_INACTIF")).toBe(true);
    expect(etapeBusinessDe({ ...rdv, statutCompte: "CLIENT_INACTIF" })).toBe("RDV");
  });

  it("une visio compte comme un rendez-vous", () => {
    expect(etapeBusinessDe({ ...rdv, type: "VISIO", statutCompte: "PROSPECT" })).toBe("P_PLUS");
  });

  it("un compte inconnu est traité comme un prospect", () => {
    // C'est l'hypothèse qui ne fait pas disparaître la marche de l'entonnoir.
    expect(etapeBusinessDe({ ...rdv, statutCompte: null })).toBe("P_PLUS");
  });

  it("un appel sortant chez un prospect est un cold call", () => {
    expect(
      etapeBusinessDe({ type: "APPEL", sens: "SORTANT", statutCompte: "PROSPECT", surUnCandidat: false }),
    ).toBe("COLD_CALL");
  });

  it("un appel ENTRANT n'en est pas un : ce n'est pas nous qui prospectons", () => {
    expect(
      etapeBusinessDe({ type: "APPEL", sens: "ENTRANT", statutCompte: "PROSPECT", surUnCandidat: false }),
    ).toBeNull();
  });

  it("un appel sortant chez un client n'est pas un cold call", () => {
    expect(
      etapeBusinessDe({ type: "APPEL", sens: "SORTANT", statutCompte: "CLIENT", surUnCandidat: false }),
    ).toBeNull();
  });

  it("un échange avec un candidat n'est jamais une marche business", () => {
    // C'est du recrutement, qui a son propre entonnoir.
    expect(etapeBusinessDe({ ...rdv, statutCompte: "PROSPECT", surUnCandidat: true })).toBeNull();
  });

  it("emails, messages et notes ne sont pas des marches", () => {
    for (const type of ["EMAIL", "LINKEDIN", "NOTE", "AUTRE", "ENTRETIEN"]) {
      expect(etapeBusinessDe({ type, sens: "SORTANT", statutCompte: "PROSPECT", surUnCandidat: false })).toBeNull();
    }
  });

  it("seuls le P+ et le RDV exigent compte rendu et prochaine action", () => {
    // Un cold call se saisit en deux clics : l'exiger ferait renoncer à le
    // consigner, et l'entonnoir perdrait sa première marche.
    expect(exigeCompteRenduEtAction("P_PLUS")).toBe(true);
    expect(exigeCompteRenduEtAction("RDV")).toBe(true);
    expect(exigeCompteRenduEtAction("COLD_CALL")).toBe(false);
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
  it("pose P+ sur un rendez-vous chez un prospect", async () => {
    const [moi, compte] = await Promise.all([creerUtilisateur(), creerCompte()]);

    const creee = attendreReussite(
      await activites.creerActivite(
        echange({ compteId: compte.id, ...complet }),
        contexteDe(moi.id),
      ),
    );

    expect(creee.etapeBusiness).toBe("P_PLUS");
  });

  it("pose RDV sur le même rendez-vous chez un client", async () => {
    const [moi, compte] = await Promise.all([creerUtilisateur(), creerCompte()]);
    await db.compte.update({ where: { id: compte.id }, data: { statut: "CLIENT" } });

    const creee = attendreReussite(
      await activites.creerActivite(
        echange({ compteId: compte.id, ...complet }),
        contexteDe(moi.id),
      ),
    );

    expect(creee.etapeBusiness).toBe("RDV");
  });

  it("remonte au compte à travers le contact", async () => {
    const [moi, compte] = await Promise.all([creerUtilisateur(), creerCompte()]);
    await db.compte.update({ where: { id: compte.id }, data: { statut: "CLIENT" } });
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
    expect(creee.etapeBusiness).toBe("RDV");
  });

  it("l'étape reste figée quand le compte devient client ensuite", async () => {
    const [moi, compte] = await Promise.all([creerUtilisateur(), creerCompte()]);
    const creee = attendreReussite(
      await activites.creerActivite(
        echange({ compteId: compte.id, ...complet }),
        contexteDe(moi.id),
      ),
    );

    await db.compte.update({ where: { id: compte.id }, data: { statut: "CLIENT" } });

    // Recalculer à la lecture réécrirait l'histoire : l'entonnoir des semaines
    // passées changerait tout seul.
    const relue = await db.activite.findUniqueOrThrow({ where: { id: creee.id } });
    expect(relue.etapeBusiness).toBe("P_PLUS");
  });

  it("refuse un rendez-vous sans compte rendu ni prochaine action, et dit tout ce qui manque", async () => {
    const [moi, compte] = await Promise.all([creerUtilisateur(), creerCompte()]);

    const refus = attendreEchec(
      await activites.creerActivite(echange({ compteId: compte.id }), contexteDe(moi.id)),
    );

    expect(refus.message).toContain("P+");
    expect(refus.erreurs?.compteRendu).toBeDefined();
    expect(refus.erreurs?.prochaineActionTitre).toBeDefined();
    expect(refus.erreurs?.prochaineActionEcheanceLe).toBeDefined();
  });

  it("refuse une prochaine action sans date", async () => {
    const [moi, compte] = await Promise.all([creerUtilisateur(), creerCompte()]);

    const refus = attendreEchec(
      await activites.creerActivite(
        echange({ compteId: compte.id, ...complet, prochaineActionEcheanceLe: "" }),
        contexteDe(moi.id),
      ),
    );

    // Une action sans date ne remonte jamais dans « À faire ».
    expect(refus.erreurs?.prochaineActionEcheanceLe).toBeDefined();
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
