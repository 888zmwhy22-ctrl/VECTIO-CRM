/**
 * Lot « RDV plus clairs + statuts de contact + code couleur » (18/12/2026,
 * décisions de Louis) :
 *   · un RDV se lit « RDV planifié / effectué / annulé / non honoré », un
 *     badge coloré et sa date en évidence ;
 *   · « Rencontré » (RENCONTRE) n'apparaît qu'une fois un RDV EFFECTUÉ ;
 *     INTERESSE se relit « Intéressé » ;
 *   · « À relancer » (EN_DISCUSSION) est retiré : ses contacts passent
 *     « Contacté », « Rappeler le… » pose « Contacté » sans jamais faire
 *     redescendre un « Intéressé » ou un « Rencontré » ;
 *   · « Pas le bon interlocuteur » se pose à la main ;
 *   · la migration recalcule les contacts existants, journalisé.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ETATS_RENDEZ_VOUS, libelle, STATUTS_CONTACT } from "@/lib/referentiels";
import { statutApresIssue } from "@/lib/business";
import { dateEtHeureDuRendezVous, rendezVousAffiche } from "@/lib/rendez-vous-affichage";
import * as activites from "@/lib/services/activites";
import * as appels from "@/lib/services/appels";
import * as contacts from "@/lib/services/contacts";
import { attendreEchec, attendreReussite, contexteDe, creerCompte, creerContact, creerUtilisateur } from "../outils";

const MAINTENANT = new Date();
function jour(jours: number, heure = 10): string {
  const d = new Date(MAINTENANT);
  d.setDate(d.getDate() + jours);
  d.setHours(heure, 0, 0, 0);
  return d.toISOString();
}
const statutDe = async (id: string) => (await db.contact.findUniqueOrThrow({ where: { id } })).statut;

async function preparer(statut?: string) {
  const moi = await creerUtilisateur("MANAGER");
  const compte = await creerCompte(`Couleurs ${Math.random().toString(36).slice(2, 8)}`);
  const contact = await creerContact({ compteId: compte.id, proprietaireId: moi.id, ...(statut ? { statut } : {}) });
  return { moi, compte, contact, contexte: contexteDe(moi.id) };
}

describe("un rendez-vous se lit seul : un badge, une couleur, sa date", () => {
  it("les quatre états, leur libellé et leur ton", () => {
    expect(ETATS_RENDEZ_VOUS.map((e) => [e.valeur, e.libelle, e.ton])).toEqual([
      ["PRIS", "RDV planifié", "accent"],
      ["REALISE", "RDV effectué", "succes"],
      ["ANNULE", "RDV annulé", "neutre"],
      ["NON_HONORE", "RDV non honoré (client absent)", "danger"],
    ]);
  });

  it("« RDV planifié » et « 13/09/2027 à 14h00 »", () => {
    expect(dateEtHeureDuRendezVous(new Date(2027, 8, 13, 14, 0))).toBe("13/09/2027 à 14h00");
    expect(rendezVousAffiche("PRIS", new Date(2027, 8, 13, 14, 0))).toMatchObject({
      libelle: "RDV planifié",
      ton: "accent",
      date: "13/09/2027 à 14h00",
    });
    expect(rendezVousAffiche("REALISE", new Date(2027, 0, 5, 9, 30))).toMatchObject({ libelle: "RDV effectué", ton: "succes", date: "05/01/2027 à 09h30" });
    // Un échange qui n'est pas un rendez-vous n'a pas de badge de RDV.
    expect(rendezVousAffiche(null, new Date())).toBeNull();
  });
});

describe("« Rencontré » n'apparaît qu'une fois le RDV effectué", () => {
  it("planifié : le contact reste « Contacté » ; effectué : « Rencontré », journalisé", async () => {
    const { compte, contact, contexte } = await preparer();
    const rdv = attendreReussite(
      await activites.creerActivite(
        { type: "RDV", sujet: "Premier rendez-vous", dateActivite: jour(-1, 14), etatRendezVous: "PRIS", contactId: contact.id, compteId: compte.id },
        contexte,
      ),
    );
    expect(libelle(STATUTS_CONTACT, await statutDe(contact.id))).toBe("Contacté");
    attendreReussite(await activites.conclureRendezVous(rdv.id, { issue: "REALISE", compteRendu: "Bon échange" }, contexte, MAINTENANT));
    expect(await statutDe(contact.id)).toBe("RENCONTRE");
    expect(libelle(STATUTS_CONTACT, "RENCONTRE")).toBe("Rencontré");
    expect(
      await db.journalModification.count({ where: { objet: "CONTACT", objetId: contact.id, champ: "statut", nouvelleValeur: "RENCONTRE" } }),
    ).toBe(1);
  });

  it("un contact « Intéressé » qui prend un RDV reste « Intéressé » tant qu'il n'a pas eu lieu", async () => {
    const { contact, contexte } = await preparer("INTERESSE");
    attendreReussite(await appels.enregistrerResultatAppel({ contactId: contact.id, issue: "RDV_PRIS", rdvLe: jour(6) }, contexte, MAINTENANT));
    expect(libelle(STATUTS_CONTACT, await statutDe(contact.id))).toBe("Intéressé");
  });
});

describe("« Rappeler le… » : « Contacté », jamais vers le bas", () => {
  it("un contact à contacter passe « Contacté » ; un « Rencontré » le reste", async () => {
    const neuf = await preparer();
    attendreReussite(await appels.enregistrerResultatAppel({ contactId: neuf.contact.id, issue: "RAPPELER", rappelLe: jour(3) }, neuf.contexte, MAINTENANT));
    expect(await statutDe(neuf.contact.id)).toBe("CONTACTE");

    const vu = await preparer("RENCONTRE");
    attendreReussite(await appels.enregistrerResultatAppel({ contactId: vu.contact.id, issue: "RAPPELER", rappelLe: jour(3) }, vu.contexte, MAINTENANT));
    expect(await statutDe(vu.contact.id)).toBe("RENCONTRE");
  });

  it("l'échelle Contacté → Intéressé → Rencontré ne redescend pas ; un refus s'applique toujours", () => {
    expect(statutApresIssue("CONTACTE", "A_CONTACTER")).toBe("CONTACTE");
    expect(statutApresIssue("CONTACTE", "INTERESSE")).toBeNull();
    expect(statutApresIssue("NRP", "RENCONTRE")).toBeNull();
    expect(statutApresIssue("INTERESSE", "RENCONTRE")).toBeNull();
    expect(statutApresIssue("PAS_INTERESSE", "RENCONTRE")).toBe("PAS_INTERESSE");
    expect(statutApresIssue("PAS_BON_INTERLOCUTEUR", "INTERESSE")).toBe("PAS_BON_INTERLOCUTEUR");
    expect(statutApresIssue("", "A_CONTACTER")).toBeNull();
  });
});

describe("« Pas le bon interlocuteur » se pose à la main ; « À relancer » ne se pose plus", () => {
  it("posé depuis la fiche, journalisé ; l'ancien statut est refusé", async () => {
    const { contact, contexte } = await preparer("CONTACTE");
    attendreReussite(await contacts.changerStatutContact(contact.id, { statut: "PAS_BON_INTERLOCUTEUR" }, contexte));
    expect(libelle(STATUTS_CONTACT, await statutDe(contact.id))).toBe("Pas le bon interlocuteur");
    expect(await db.journalModification.count({ where: { objet: "CONTACT", objetId: contact.id, champ: "statut", nouvelleValeur: "PAS_BON_INTERLOCUTEUR" } })).toBe(1);
    attendreEchec(await contacts.changerStatutContact(contact.id, { statut: "EN_DISCUSSION" }, contexte));
  });
});

describe("la migration recalcule les contacts existants (20261231390000_statuts_contact_rencontre)", () => {
  it("« À relancer » → Contacté ; INTERESSE avec un RDV effectué → Rencontré, sans → Intéressé ; journalisé", async () => {
    const { moi, compte } = await preparer();
    const aRelancer = await creerContact({ compteId: compte.id, proprietaireId: moi.id, statut: "EN_DISCUSSION" });
    const vu = await creerContact({ compteId: compte.id, proprietaireId: moi.id, statut: "INTERESSE" });
    const seulementPlanifie = await creerContact({ compteId: compte.id, proprietaireId: moi.id, statut: "INTERESSE" });
    const commun = { type: "RDV", sujet: "RDV", etapeBusiness: "P_PLUS", compteId: compte.id, auteurId: moi.id };
    await db.activite.create({ data: { ...commun, contactId: vu.id, etatRendezVous: "REALISE", dateActivite: new Date(jour(-3)) } });
    await db.activite.create({ data: { ...commun, contactId: seulementPlanifie.id, etatRendezVous: "PRIS", dateActivite: new Date(jour(4)) } });

    const sql = readFileSync("prisma/migrations/20261231390000_statuts_contact_rencontre/migration.sql", "utf8")
      .split("\n")
      .filter((ligne) => !ligne.trim().startsWith("--"))
      .join("\n");
    for (const instruction of sql.split(/;\s*\n/).map((i) => i.trim()).filter(Boolean)) await db.$executeRawUnsafe(instruction);

    expect(await statutDe(aRelancer.id)).toBe("CONTACTE");
    expect(await statutDe(vu.id)).toBe("RENCONTRE");
    expect(await statutDe(seulementPlanifie.id)).toBe("INTERESSE");
    const journal = await db.journalModification.findMany({
      where: { objetId: { in: [aRelancer.id, vu.id, seulementPlanifie.id] }, origine: "MIGRATION", champ: "statut" },
      orderBy: { objetId: "asc" },
    });
    expect(journal.map((l) => [l.objetId, l.ancienneValeur, l.nouvelleValeur]).sort()).toEqual(
      [
        [aRelancer.id, "EN_DISCUSSION", "CONTACTE"],
        [vu.id, "INTERESSE", "RENCONTRE"],
      ].sort(),
    );
  });
});
