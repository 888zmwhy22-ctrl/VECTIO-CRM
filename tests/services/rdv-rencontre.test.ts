/**
 * « RENCONTRÉ » SE POSE À LA CONFIRMATION, PAS À LA PRISE (décision de Louis
 * du 16/12/2026, lot « RDV », partie A).
 *   · un RDV PRIS laisse le contact « Contacté » — mode appel, saisie, Flunter ;
 *   · seul un RDV RÉALISÉ le fait passer « Rencontré » (RENCONTRE depuis le 18/12/2026), qu'il soit
 *     conclu après coup (`conclureRendezVous`) ou saisi d'emblée réalisé ;
 *   · « Non honoré » et « Annulé » ne changent rien ;
 *   · le statut ne fait que monter, et un refus (« Pas intéressé ») reste un refus.
 */
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { libelle, STATUTS_CONTACT } from "@/lib/referentiels";
import { statutParDefaut } from "@/lib/flunter/statuts";
import { statutApresRendezVousRealise } from "@/lib/business";
import * as activites from "@/lib/services/activites";
import * as appels from "@/lib/services/appels";
import { attendreReussite, contexteDe, creerCompte, creerContact, creerUtilisateur } from "../outils";

// `creerActivite` lit l'horloge : les dates sont relatives à aujourd'hui.
const MAINTENANT = new Date();

/** « AAAA-MM-JJTHH:MM » à `jours` d'aujourd'hui, à `heure` heures. */
function jour(jours: number, heure = 10): string {
  const date = new Date(MAINTENANT);
  date.setDate(date.getDate() + jours);
  date.setHours(heure, 0, 0, 0);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

const statutDe = async (id: string) => (await db.contact.findUniqueOrThrow({ where: { id } })).statut;

async function preparer() {
  const moi = await creerUtilisateur();
  const compte = await creerCompte("Rencontre Orion");
  const contact = await creerContact({ compteId: compte.id, proprietaireId: moi.id });
  return { moi, compte, contact, contexte: contexteDe(moi.id) };
}

/** Un P+ PRIS hier à 14 h, que la relance du lendemain demande de conclure. */
async function rdvPrisHier(contactId: string, compteId: string, contexte: ReturnType<typeof contexteDe>) {
  return attendreReussite(
    await activites.creerActivite(
      { type: "RDV", sujet: "Premier rendez-vous", dateActivite: jour(-1, 14), etatRendezVous: "PRIS", contactId, compteId },
      contexte,
    ),
  );
}

describe("un RDV pris laisse le contact « Contacté »", () => {
  it("« RDV pris » au mode appel : Contacté, et le RDV est bien PRIS", async () => {
    const { contact, contexte } = await preparer();
    const resultat = attendreReussite(
      await appels.enregistrerResultatAppel({ contactId: contact.id, issue: "RDV_PRIS", rdvLe: jour(6) }, contexte, MAINTENANT),
    );
    expect(libelle(STATUTS_CONTACT, await statutDe(contact.id))).toBe("Contacté");
    const rdv = await db.activite.findUniqueOrThrow({ where: { id: resultat.rendezVousId! } });
    expect(rdv.etatRendezVous).toBe("PRIS");
  });

  it("un P+ à venir saisi sur la fiche : Contacté", async () => {
    const { compte, contact, contexte } = await preparer();
    attendreReussite(
      await activites.creerActivite(
        { type: "RDV", sujet: "Démo", dateActivite: jour(6), contactId: contact.id, compteId: compte.id },
        contexte,
      ),
    );
    expect(await statutDe(contact.id)).toBe("CONTACTE");
  });

  it("Flunter « RDV pris », « meeting booked » : CONTACTE ; « gagné », « qualifié » font « Contacté » (22/12/2026), jamais « Rencontré »", () => {
    for (const [cle, libelleLead] of [
      ["custom_3", "RDV pris"],
      ["meeting_booked", null],
      ["custom_4", "Rendez-vous pris"],
    ] as const) {
      expect(statutParDefaut(cle, libelleLead), `${cle} ${libelleLead}`).toBe("CONTACTE");
    }
    expect(statutParDefaut("won")).toBe("CONTACTE");
    expect(statutParDefaut("custom_5", "Qualifié")).toBe("CONTACTE");
  });
});

describe("seul un RDV réalisé fait « Rencontré »", () => {
  it("confirmé réalisé : Rencontré, journalisé dans la même transaction", async () => {
    const { compte, contact, contexte } = await preparer();
    const rdv = await rdvPrisHier(contact.id, compte.id, contexte);
    expect(await statutDe(contact.id)).toBe("CONTACTE");

    attendreReussite(await activites.conclureRendezVous(rdv.id, { issue: "REALISE" }, contexte, MAINTENANT));
    expect(libelle(STATUTS_CONTACT, await statutDe(contact.id))).toBe("Rencontré");
    const trace = await db.journalModification.findFirst({
      where: { objet: "CONTACT", objetId: contact.id, champ: "statut", nouvelleValeur: "RENCONTRE" },
      orderBy: { creeLe: "desc" },
    });
    expect(trace?.ancienneValeur).toBe("CONTACTE");
  });

  it("non honoré ou annulé : le statut ne bouge pas", async () => {
    const { compte, contact, contexte } = await preparer();
    const absent = await rdvPrisHier(contact.id, compte.id, contexte);
    attendreReussite(await activites.conclureRendezVous(absent.id, { issue: "NON_HONORE" }, contexte, MAINTENANT));
    expect(await statutDe(contact.id)).toBe("CONTACTE");

    const annule = await rdvPrisHier(contact.id, compte.id, contexte);
    attendreReussite(await activites.conclureRendezVous(annule.id, { issue: "ANNULE" }, contexte, MAINTENANT));
    expect(await statutDe(contact.id)).toBe("CONTACTE");
  });

  it("un P+ passé saisi d'emblée réalisé : Rencontré", async () => {
    const { compte, contact, contexte } = await preparer();
    attendreReussite(
      await activites.creerActivite(
        { type: "RDV", sujet: "Rencontre au salon", dateActivite: jour(-6, 11), contactId: contact.id, compteId: compte.id },
        contexte,
      ),
    );
    expect(await statutDe(contact.id)).toBe("RENCONTRE");
  });

  it("le statut ne fait que monter : un refus reste un refus, « Rencontré » reste « Rencontré »", async () => {
    expect(statutApresRendezVousRealise("A_CONTACTER")).toBe("RENCONTRE");
    expect(statutApresRendezVousRealise("CONTACTE")).toBe("RENCONTRE");
    expect(statutApresRendezVousRealise("NRP")).toBe("RENCONTRE");
    expect(statutApresRendezVousRealise("INTERESSE")).toBe("RENCONTRE");
    expect(statutApresRendezVousRealise("PAS_BON_INTERLOCUTEUR")).toBe("RENCONTRE");
    expect(statutApresRendezVousRealise("RENCONTRE")).toBeNull();
    expect(statutApresRendezVousRealise("PAS_INTERESSE")).toBeNull();

    const { compte, contexte, moi } = await preparer();
    const refus = await creerContact({ compteId: compte.id, proprietaireId: moi.id, statut: "PAS_INTERESSE" });
    const rdv = await rdvPrisHier(refus.id, compte.id, contexte);
    attendreReussite(await activites.conclureRendezVous(rdv.id, { issue: "REALISE" }, contexte, MAINTENANT));
    expect(await statutDe(refus.id)).toBe("PAS_INTERESSE");
  });
});
