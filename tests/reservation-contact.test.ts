/**
 * Lot 14 — la règle pure du « pas de double appel » : ce qui réserve un
 * contact, à qui, et jusqu'à quand. Sans base.
 */

import { describe, expect, it } from "vitest";
import {
  compteClientPourLeDemarchage,
  libelleReservation,
  natureDeLEchange,
  REGLAGES_RESERVATION_PAR_DEFAUT,
  reservationEnCours,
  reserveAUnAutre,
  type EchangeJuge,
} from "@/lib/reservation-contact";

const vide = { sens: null, issueAppel: null, etapeBusiness: null, etatRendezVous: null };
const JOUR = 86_400_000;
const MAINTENANT = new Date(2026, 11, 7, 10, 0);
const ilYa = (jours: number) => new Date(MAINTENANT.getTime() - jours * JOUR);

describe("la nature d'un échange (décision 2 de Louis)", () => {
  it("un appel décroché, « pas intéressé » compris, ou sans issue (Flunter répondu) est un vrai échange", () => {
    for (const issue of ["PAS_INTERESSE", "RAPPELER", "RDV_PRIS", "BESOIN", null]) {
      expect(natureDeLEchange({ ...vide, type: "APPEL", sens: "SORTANT", issueAppel: issue }), String(issue)).toBe("VRAI");
    }
  });

  it("un appel sans réponse réserve moins longtemps", () => {
    expect(natureDeLEchange({ ...vide, type: "APPEL", sens: "SORTANT", issueAppel: "NRP" })).toBe("SANS_REPONSE");
    expect(natureDeLEchange({ ...vide, type: "APPEL", sens: "SORTANT", issueAppel: "REPONDEUR" })).toBe("SANS_REPONSE");
  });

  it("un appel entrant est un vrai échange", () => {
    expect(natureDeLEchange({ ...vide, type: "APPEL", sens: "ENTRANT", issueAppel: "NRP" })).toBe("VRAI");
  });

  it("un email, un message LinkedIn ou un SMS REÇU est un vrai échange ; ENVOYÉ, il attend sa réponse", () => {
    for (const type of ["EMAIL", "LINKEDIN", "SMS"]) {
      expect(natureDeLEchange({ ...vide, type, sens: "ENTRANT" }), type).toBe("VRAI");
      expect(natureDeLEchange({ ...vide, type, sens: "SORTANT" }), type).toBe("SANS_REPONSE");
      expect(natureDeLEchange({ ...vide, type, sens: null }), type).toBe("SANS_REPONSE");
    }
  });

  it("un rendez-vous pris, réalisé ou non honoré réserve ; annulé, non", () => {
    expect(natureDeLEchange({ ...vide, type: "RDV", etatRendezVous: "PRIS" })).toBe("VRAI");
    expect(natureDeLEchange({ ...vide, type: "VISIO", etatRendezVous: "REALISE" })).toBe("VRAI");
    expect(natureDeLEchange({ ...vide, type: "APPEL", etapeBusiness: "P_PLUS", etatRendezVous: "NON_HONORE" })).toBe("VRAI");
    expect(natureDeLEchange({ ...vide, type: "RDV", etatRendezVous: "ANNULE" })).toBeNull();
    expect(natureDeLEchange({ ...vide, type: "APPEL", etapeBusiness: "P_PLUS", etatRendezVous: "ANNULE" })).toBeNull();
  });

  it("une note ne réserve rien", () => {
    expect(natureDeLEchange({ ...vide, type: "NOTE" })).toBeNull();
    expect(natureDeLEchange({ ...vide, type: "AUTRE" })).toBeNull();
  });
});

function echange(auteurId: string, jours: number, nature: EchangeJuge["nature"], contactId = "c1"): EchangeJuge {
  return { contactId, auteurId, dateActivite: ilYa(jours), consigneLe: ilYa(jours), nature };
}

const actifs = new Set(["a", "b"]);
const aucune = new Map<string, Date>();
const reserver = (echanges: EchangeJuge[], liberations = aucune, qui = actifs) =>
  reservationEnCours(echanges, liberations, qui, REGLAGES_RESERVATION_PAR_DEFAUT, MAINTENANT);

describe("la réservation", () => {
  it("un vrai échange réserve 90 jours à son auteur, comptés depuis l'échange", () => {
    const r = reserver([echange("a", 10, "VRAI")]);
    expect(r?.parId).toBe("a");
    expect(r?.jusquAu.getTime()).toBe(ilYa(10).getTime() + 90 * JOUR);
    expect(reserver([echange("a", 91, "VRAI")])).toBeNull();
  });

  it("un échange sans réponse réserve 14 jours", () => {
    expect(reserver([echange("a", 13, "SANS_REPONSE")])?.parId).toBe("a");
    expect(reserver([echange("a", 15, "SANS_REPONSE")])).toBeNull();
  });

  it("celui qui suit est l'auteur du DERNIER vrai échange", () => {
    expect(reserver([echange("a", 40, "VRAI"), echange("b", 5, "VRAI")])?.parId).toBe("b");
  });

  it("un vrai échange l'emporte sur un sans-réponse plus récent d'un autre", () => {
    expect(reserver([echange("a", 40, "VRAI"), echange("b", 2, "SANS_REPONSE")])?.parId).toBe("a");
  });

  it("un auteur désactivé ne réserve plus rien", () => {
    expect(reserver([echange("a", 5, "VRAI")], aucune, new Set(["b"]))).toBeNull();
    expect(reserver([echange("a", 5, "VRAI"), echange("b", 30, "VRAI")], aucune, new Set(["b"]))?.parId).toBe("b");
  });

  it("une libération efface les échanges saisis avant elle, pas ceux saisis après", () => {
    const liberations = new Map([["c1", ilYa(3)]]);
    expect(reserver([echange("a", 5, "VRAI")], liberations)).toBeNull();
    expect(reserver([echange("a", 5, "VRAI"), echange("b", 1, "SANS_REPONSE")], liberations)?.parId).toBe("b");
    // Daté d'avant la libération, mais consigné après : il réserve.
    expect(reserver([{ ...echange("a", 5, "VRAI"), consigneLe: ilYa(1) }], liberations)?.parId).toBe("a");
  });

  it("les fiches au même numéro partagent la réservation, chacune avec ses libérations", () => {
    const liberations = new Map([["c2", ilYa(3)]]);
    expect(reserver([echange("a", 5, "VRAI", "c1"), echange("b", 8, "VRAI", "c2")], liberations)?.parId).toBe("a");
    expect(reserver([echange("b", 8, "VRAI", "c2")], liberations)).toBeNull();
  });

  it("sa propre réservation n'écarte rien", () => {
    const r = reserver([echange("a", 5, "VRAI")]);
    expect(reserveAUnAutre(r, "a")).toBe(false);
    expect(reserveAUnAutre(r, "b")).toBe(true);
    expect(reserveAUnAutre(null, "b")).toBe(false);
  });

  it("l'écran dit qui suit et jusqu'à quand", () => {
    expect(libelleReservation({ type: "RESERVE", par: "Camille Moreau", jusquAu: new Date(2027, 2, 7) })).toBe(
      "Suivi par Camille Moreau jusqu'au 07/03",
    );
    expect(libelleReservation({ type: "CLIENT", gerePar: "Sabine Roussel" })).toBe("Client — contact géré par Sabine Roussel");
  });
});

describe("le client, défini une fois (décision 4 de Louis)", () => {
  const prospect = { ouvert: false, dejaClientAvantCrm: false, statut: "PROSPECT", missionsNonAnnulees: 0 };
  it("D+, déjà client avant le CRM, mission non annulée, statut Client ou Client inactif", () => {
    expect(compteClientPourLeDemarchage(prospect)).toBe(false);
    expect(compteClientPourLeDemarchage({ ...prospect, ouvert: true })).toBe(true);
    expect(compteClientPourLeDemarchage({ ...prospect, dejaClientAvantCrm: true })).toBe(true);
    expect(compteClientPourLeDemarchage({ ...prospect, missionsNonAnnulees: 1 })).toBe(true);
    expect(compteClientPourLeDemarchage({ ...prospect, statut: "CLIENT" })).toBe(true);
    expect(compteClientPourLeDemarchage({ ...prospect, statut: "CLIENT_INACTIF" })).toBe(true);
  });
});
