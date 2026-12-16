/**
 * STATUTS DE CONTACT ET RÉSULTATS D'APPEL NETTOYÉS (décision de Louis du
 * 14/12/2026). Règle 14 : on change des LIBELLÉS, jamais des valeurs.
 *   · EN_DISCUSSION se lit « À relancer », INTERESSE se lit « Rencontré » ;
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
  it("« À relancer » et « Rencontré », les autres inchangés", () => {
    expect(STATUTS_CONTACT.map((s) => [s.valeur, s.libelle])).toEqual([
      ["A_CONTACTER", "À contacter"],
      ["CONTACTE", "Contacté"],
      ["EN_DISCUSSION", "À relancer"],
      ["INTERESSE", "Rencontré"],
      ["NRP", "Ne répond pas"],
      ["PAS_INTERESSE", "Pas intéressé"],
      ["INJOIGNABLE", "Injoignable"],
    ]);
    expect(lireReferentiel(STATUTS_CONTACT, "EN_DISCUSSION").aide).toBe("On a échangé, pas fermé, pas encore de RDV — à rappeler.");
    expect(lireReferentiel(STATUTS_CONTACT, "INTERESSE").aide).toBe("Rendez-vous réalisé.");
  });

  it("le panel d'import suit : RDV → Rencontré, ECHANGE → À relancer, CHAOTIQUE → Contacté, X → Pas intéressé", () => {
    const attendus: Record<string, string> = { RDV: "Rencontré", ECHANGE: "À relancer", CHAOTIQUE: "Contacté", X: "Pas intéressé" };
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
  it("« RDV pris » laisse « Contacté », « Rappeler » pose « À relancer »", async () => {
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
    expect(libelle(STATUTS_CONTACT, await statutDe(rappel.id))).toBe("À relancer");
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

describe("Flunter : un lead chaud est « À relancer », un rendez-vous pris « Contacté » (défaut du code)", () => {
  it("Warm lead, Hot lead, Intéressé → EN_DISCUSSION ; RDV, meeting → CONTACTE ; gagné → INTERESSE", () => {
    for (const [cle, libelleLead] of [
      ["warm_lead", "Warm lead"],
      ["hot_lead", "Hot lead"],
      ["custom_1", "Intéressé"],
      ["outcome.interested", null],
      ["custom_2", "Lead chaud"],
    ] as const) {
      expect(statutParDefaut(cle, libelleLead), `${cle} ${libelleLead}`).toBe("EN_DISCUSSION");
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
    expect(libelle(STATUTS_CONTACT, statutParDefaut("warm_lead", "Warm lead")!)).toBe("À relancer");
  });
});
