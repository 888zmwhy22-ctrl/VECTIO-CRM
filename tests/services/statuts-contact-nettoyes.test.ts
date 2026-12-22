/**
 * STATUTS DE CONTACT ET RÉSULTATS D'APPEL NETTOYÉS (décision de Louis du
 * 14/12/2026). Règle 14 : on change des LIBELLÉS, jamais des valeurs.
 *   · (18/12/2026) EN_DISCUSSION est RETIRÉ (relu, jamais proposé), INTERESSE
 *     se relit « Intéressé », « Rencontré » a sa valeur RENCONTRE ;
 *   · « Besoin détecté » (BESOIN) n'est plus PROPOSÉ ni accepté à la saisie,
 *     mais reste RECONNU : un ancien appel qui le porte s'affiche et se corrige ;
 *   · un besoin se crée toujours sur le compte, et se compte comme avant.
 */
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  ISSUES_APPEL,
  ISSUES_APPEL_PROPOSEES,
  STATUTS_CONTACT,
  STATUTS_CONTACT_PROPOSES,
  libelle,
  lireReferentiel,
} from "@/lib/referentiels";
import { statutParDefaut } from "@/lib/flunter/statuts";
import { EFFETS_SUIVI, lireCodeSuivi } from "@/lib/import/suivi-prospection";
import * as activites from "@/lib/services/activites";
import * as appels from "@/lib/services/appels";
import * as besoins from "@/lib/services/besoins";
import { lireEvenementsActivite } from "@/lib/services/indicateurs";
import { perimetreDe } from "@/lib/services/perimetre";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  contexteDuCode,
  creerCompte,
  creerContact,
  creerUtilisateur,
} from "../outils";

const MAINTENANT = new Date(2026, 11, 14, 10, 0);

async function unBusinessManager() {
  const utilisateur = await creerUtilisateur("MANAGER");
  return { utilisateur, contexte: contexteDe(utilisateur.id, contexteDuCode("MANAGER")) };
}

describe("les libellés changent, les valeurs restent (règle 14)", () => {
  it("18/12/2026 : « Intéressé », « Rencontré », « Pas le bon interlocuteur » ; « À relancer » relu, jamais proposé", () => {
    expect(STATUTS_CONTACT_PROPOSES.map((s) => [s.valeur, s.libelle, s.ton])).toEqual([
      ["A_CONTACTER", "À contacter", "neutre"],
      ["CONTACTE", "Contacté", "info"],
      ["INTERESSE", "Intéressé", "accent"],
      ["RENCONTRE", "Rencontré", "succes"],
      ["PAS_BON_INTERLOCUTEUR", "Pas le bon interlocuteur", "neutre"],
      ["NRP", "Ne répond pas", "attention"],
      ["PAS_INTERESSE", "Pas intéressé", "danger"],
      ["INJOIGNABLE", "Injoignable", "danger"],
    ]);
    expect(lireReferentiel(STATUTS_CONTACT, "RENCONTRE").aide).toBe("Un rendez-vous a eu lieu.");
    expect(lireReferentiel(STATUTS_CONTACT, "PAS_BON_INTERLOCUTEUR").aide).toBe("Intermédiaire : créer le vrai décideur chez ce compte.");
    // L'ancienne valeur se RELIT (journal, anciens réglages), jamais proposée.
    expect(lireReferentiel(STATUTS_CONTACT, "EN_DISCUSSION").libelle).toMatch(/ancien/);
    expect(STATUTS_CONTACT_PROPOSES.some((s) => (s.valeur as string) === "EN_DISCUSSION")).toBe(false);
  });

  it("le panel d'import suit (22/12/2026) : ECHANGE et CHAOTIQUE → Contacté, X → Pas intéressé ; RDV est un P+, pas un statut", () => {
    expect(EFFETS_SUIVI.RDV).toMatchObject({ statut: null, rendezVous: true });
    const attendus: Record<string, string> = { ECHANGE: "Contacté", CHAOTIQUE: "Contacté", X: "Pas intéressé" };
    for (const [code, libelleAttendu] of Object.entries(attendus)) {
      const lu = lireCodeSuivi(code);
      expect(lu, code).toBe(code);
      expect(libelle(STATUTS_CONTACT, EFFETS_SUIVI[lu!].statut!), code).toBe(libelleAttendu);
    }
  });
});

describe("« Besoin détecté » : relu, plus proposé", () => {
  it("cinq résultats proposés ; BESOIN reste reconnu avec son libellé", () => {
    expect(ISSUES_APPEL_PROPOSEES.map((i) => i.valeur)).toEqual(["REPONDEUR", "NRP", "PAS_INTERESSE", "RAPPELER", "RDV_PRIS"]);
    expect(ISSUES_APPEL.map((i) => i.valeur)).toContain("BESOIN");
    expect(libelle(ISSUES_APPEL, "BESOIN")).toBe("Besoin détecté");
  });

  // 16/12/2026 : un RDV PRIS ne fait plus « Rencontré » — seul un RDV réalisé
  // le pose (tests/services/rdv-rencontre.test.ts).
  it("« RDV pris » laisse « Contacté », « Rappeler » pose « Contacté » (18/12/2026)", async () => {
    const { utilisateur, contexte } = await unBusinessManager();
    const compte = await creerCompte("Statuts Lumen");
    const rdv = await creerContact({ compteId: compte.id, proprietaireId: utilisateur.id });
    const rappel = await creerContact({ compteId: compte.id, proprietaireId: utilisateur.id });

    attendreReussite(
      await appels.enregistrerResultatAppel({ contactId: rdv.id, issue: "RDV_PRIS", rdvLe: "2026-12-20T10:00" }, contexte, MAINTENANT),
    );
    attendreReussite(
      await appels.enregistrerResultatAppel({ contactId: rappel.id, issue: "RAPPELER", rappelLe: "2026-12-16T09:00" }, contexte, MAINTENANT),
    );
    const statutDe = async (id: string) => (await db.contact.findUniqueOrThrow({ where: { id } })).statut;
    expect(libelle(STATUTS_CONTACT, await statutDe(rdv.id))).toBe("Contacté");
    expect(libelle(STATUTS_CONTACT, await statutDe(rappel.id))).toBe("Contacté");
  });

  it("un appel ne pose plus BESOIN, ni par le Mode appel ni par la saisie d'un échange", async () => {
    const { utilisateur, contexte } = await unBusinessManager();
    const compte = await creerCompte("Statuts Méridien");
    const contact = await creerContact({ compteId: compte.id, proprietaireId: utilisateur.id });

    const avant = { activites: await db.activite.count({ where: { contactId: contact.id } }), besoins: await db.besoin.count({ where: { compteId: compte.id } }) };
    attendreEchec(
      await appels.enregistrerResultatAppel({ contactId: contact.id, issue: "BESOIN", besoinTitre: "Data Engineer" }, contexte, MAINTENANT),
    );
    attendreEchec(
      await activites.creerActivite(
        { type: "APPEL", sens: "SORTANT", sujet: "Appel", dateActivite: "2026-12-14T09:00", contactId: contact.id, issueAppel: "BESOIN" },
        contexte,
      ),
    );
    expect(await db.activite.count({ where: { contactId: contact.id } })).toBe(avant.activites);
    expect(await db.besoin.count({ where: { compteId: compte.id } })).toBe(avant.besoins);

    // Les autres issues passent toujours par la saisie d'un échange.
    attendreReussite(
      await activites.creerActivite(
        { type: "APPEL", sens: "SORTANT", sujet: "Appel", dateActivite: "2026-12-14T09:00", contactId: contact.id, issueAppel: "NRP" },
        contexte,
      ),
    );
  });

  it("un ancien appel « Besoin détecté » se relit et se corrige, son issue intacte", async () => {
    const { utilisateur, contexte } = await unBusinessManager();
    const contact = await creerContact({ proprietaireId: utilisateur.id });
    const ancien = await db.activite.create({
      data: {
        type: "APPEL",
        sens: "SORTANT",
        sujet: "Appel — Besoin détecté",
        dateActivite: new Date(2026, 9, 2, 10),
        etapeBusiness: "COLD_CALL",
        issueAppel: "BESOIN",
        contactId: contact.id,
        auteurId: utilisateur.id,
      },
    });
    expect(lireReferentiel(ISSUES_APPEL, ancien.issueAppel).libelle).toBe("Besoin détecté");

    const corrige = attendreReussite(await activites.modifierActivite(ancien.id, { compteRendu: "Besoin data, rappel en janvier" }, contexte, MAINTENANT));
    expect(corrige.issueAppel).toBe("BESOIN");
    expect(corrige.compteRendu).toBe("Besoin data, rappel en janvier");
  });
});

describe("le besoin se crée toujours sur le compte, et se compte", () => {
  it("créé sur le compte, il entre dans l'indicateur « Besoins »", async () => {
    const contexte = contexteDe(null);
    const compte = await creerCompte("Statuts Besoin");
    const periode = { debut: new Date(Date.now() - 60_000), fin: new Date(Date.now() + 60_000) };
    const perimetre = await perimetreDe(contexte);
    const compter = async () => (await lireEvenementsActivite(perimetre, periode)).filter((e) => e.indicateur === "BESOIN").length;

    const avant = await compter();
    attendreReussite(await besoins.creerBesoin({ titre: "Architecte cloud", compteId: compte.id, statut: "OUVERT", priorite: "NORMALE" }, contexte));
    expect(await compter()).toBeGreaterThanOrEqual(avant + 1);
  });
});

describe("Flunter : un lead chaud est « Intéressé », un rendez-vous pris « Contacté » (défaut du code, 18/12/2026)", () => {
  it("Warm lead, Hot lead, Intéressé → INTERESSE ; RDV, meeting, rappel → CONTACTE ; gagné → INTERESSE ; jamais RENCONTRE", () => {
    for (const [cle, libelleLead] of [
      ["warm_lead", "Warm lead"],
      ["hot_lead", "Hot lead"],
      ["custom_1", "Intéressé"],
      ["outcome.interested", null],
      ["custom_2", "Lead chaud"],
    ] as const) {
      expect(statutParDefaut(cle, libelleLead), `${cle} ${libelleLead}`).toBe("INTERESSE");
    }
    for (const [cle, libelleLead] of [
      ["custom_3", "RDV pris"],
      ["meeting_booked", null],
      ["custom_4", "Rendez-vous pris"],
    ] as const) {
      // 16/12/2026 : un rendez-vous PRIS n'est pas une rencontre.
      expect(statutParDefaut(cle, libelleLead), `${cle} ${libelleLead}`).toBe("CONTACTE");
    }
    expect(statutParDefaut("won")).toBe("INTERESSE");
    // « Pas intéressé » reste un refus, jamais « À relancer ».
    expect(statutParDefaut("not_interested")).toBe("PAS_INTERESSE");
    expect(statutParDefaut("custom_5", "Pas intéressé")).toBe("PAS_INTERESSE");
    expect(libelle(STATUTS_CONTACT, statutParDefaut("warm_lead", "Warm lead")!)).toBe("Intéressé");
    expect(statutParDefaut("custom_6", "À rappeler")).toBe("CONTACTE");
    expect(statutParDefaut("follow_up")).toBe("CONTACTE");
  });
});
