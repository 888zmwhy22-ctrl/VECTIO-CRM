/**
 * Conservation des CONTACTS (lot I6), fonctions pures : 36 mois (réglables)
 * à compter du dernier échange VENU DE LA PERSONNE, de sa collecte, ou de la
 * fin d'une mission qu'elle suivait. La même règle écrite en clause Prisma est
 * confrontée à celle-ci dans `tests/services/rgpd-contacts.test.ts`.
 */

import { describe, expect, it } from "vitest";
import { addMonths } from "date-fns";
import {
  echangeEmaneDuContact,
  etatConservationContact,
  finDeConservationContact,
  type DonneesConservationContact,
  type EchangePourConservation,
} from "@/lib/conservation-contacts";

const MAINTENANT = new Date("2026-11-26T10:00:00");
const ilYA = (mois: number) => addMonths(MAINTENANT, -mois);

const echange = (champs: Partial<EchangePourConservation>): EchangePourConservation => ({
  type: "APPEL",
  sens: "SORTANT",
  issueAppel: null,
  etatRendezVous: null,
  dateActivite: ilYA(1),
  archiveLe: null,
  ...champs,
});

const base: DonneesConservationContact = {
  dateCollecte: ilYA(40),
  conservationJusquau: null,
  anonymiseLe: null,
  dernierEchangeEmaneLe: null,
  missions: [],
};

describe("un échange vient-il de la personne ?", () => {
  it("un appel décroché, un échange entrant, un rendez-vous tenu", () => {
    expect(echangeEmaneDuContact(echange({ issueAppel: "RAPPELER" }), MAINTENANT)).toBe(true);
    expect(echangeEmaneDuContact(echange({ issueAppel: "PAS_INTERESSE" }), MAINTENANT)).toBe(true);
    expect(echangeEmaneDuContact(echange({ type: "EMAIL", sens: "ENTRANT" }), MAINTENANT)).toBe(true);
    expect(echangeEmaneDuContact(echange({ type: "RDV", etatRendezVous: "REALISE" }), MAINTENANT)).toBe(true);
    // Une réunion Teams, un rendez-vous Outlook : hors du cycle business.
    expect(echangeEmaneDuContact(echange({ type: "VISIO", etatRendezVous: null }), MAINTENANT)).toBe(true);
  });

  it("jamais une relance sans réponse, un rendez-vous non tenu, une note ni un échange futur", () => {
    expect(echangeEmaneDuContact(echange({}), MAINTENANT)).toBe(false);
    expect(echangeEmaneDuContact(echange({ issueAppel: "NRP" }), MAINTENANT)).toBe(false);
    expect(echangeEmaneDuContact(echange({ issueAppel: "REPONDEUR" }), MAINTENANT)).toBe(false);
    expect(echangeEmaneDuContact(echange({ type: "EMAIL" }), MAINTENANT)).toBe(false);
    expect(echangeEmaneDuContact(echange({ type: "LINKEDIN" }), MAINTENANT)).toBe(false);
    for (const etat of ["PRIS", "ANNULE", "NON_HONORE"]) {
      expect(echangeEmaneDuContact(echange({ type: "RDV", etatRendezVous: etat }), MAINTENANT)).toBe(false);
    }
    expect(echangeEmaneDuContact(echange({ type: "NOTE", sens: "ENTRANT" }), MAINTENANT)).toBe(false);
    expect(echangeEmaneDuContact(echange({ sens: "ENTRANT", archiveLe: ilYA(0) }), MAINTENANT)).toBe(false);
    expect(
      echangeEmaneDuContact(echange({ type: "VISIO", dateActivite: addMonths(MAINTENANT, 1) }), MAINTENANT),
    ).toBe(false);
  });
});

describe("l'échéance", () => {
  it("part de la collecte pour qui n'a jamais répondu", () => {
    expect(finDeConservationContact(base)).toEqual(ilYA(4));
    expect(etatConservationContact(base, MAINTENANT)).toBe("ECHUE");
  });

  it("repart du dernier échange venu de la personne", () => {
    const contact = { ...base, dernierEchangeEmaneLe: ilYA(10) };
    expect(finDeConservationContact(contact)).toEqual(addMonths(MAINTENANT, 26));
    expect(etatConservationContact(contact, MAINTENANT)).toBe("EN_COURS");
    expect(etatConservationContact({ ...base, dernierEchangeEmaneLe: ilYA(35) }, MAINTENANT)).toBe("BIENTOT");
  });

  it("ne se pose pas pendant une mission, et repart de sa fin ou de son annulation", () => {
    const mission = { finReelleLe: null, finPrevueLe: null, annuleeLe: null, modifieLe: ilYA(39), archiveLe: null };
    expect(finDeConservationContact({ ...base, missions: [{ ...mission, statut: "EN_COURS" }] })).toBeNull();
    expect(finDeConservationContact({ ...base, missions: [{ ...mission, statut: "A_DEMARRER" }] })).toBeNull();
    expect(
      finDeConservationContact({ ...base, missions: [{ ...mission, statut: "TERMINEE", finReelleLe: ilYA(2) }] }),
    ).toEqual(addMonths(MAINTENANT, 34));
    expect(
      finDeConservationContact({
        ...base,
        missions: [{ ...mission, statut: "ANNULEE_AVANT_DEMARRAGE", annuleeLe: ilYA(6) }],
      }),
    ).toEqual(addMonths(MAINTENANT, 30));
    // Une annulation d'avant le lot I6 n'a pas de date : sa dernière modification en tient lieu.
    expect(
      finDeConservationContact({
        ...base,
        missions: [{ ...mission, statut: "ANNULEE_AVANT_DEMARRAGE", modifieLe: ilYA(3) }],
      }),
    ).toEqual(addMonths(MAINTENANT, 33));
    // Une mission archivée ne compte plus.
    expect(
      finDeConservationContact({ ...base, missions: [{ ...mission, statut: "EN_COURS", archiveLe: ilYA(1) }] }),
    ).toEqual(ilYA(4));
  });

  it("suit la durée réglée", () => {
    expect(finDeConservationContact(base, 12)).toEqual(ilYA(28));
    expect(etatConservationContact({ ...base, dernierEchangeEmaneLe: ilYA(11) }, MAINTENANT, 12)).toBe("BIENTOT");
  });

  it("cède à une prolongation plus lointaine ; ne concerne pas une fiche anonymisée", () => {
    const prolongation = addMonths(MAINTENANT, 6);
    expect(finDeConservationContact({ ...base, conservationJusquau: prolongation })).toEqual(prolongation);
    expect(finDeConservationContact({ ...base, conservationJusquau: ilYA(20) })).toEqual(ilYA(4));
    expect(finDeConservationContact({ ...base, anonymiseLe: ilYA(1) })).toBeNull();
  });
});
