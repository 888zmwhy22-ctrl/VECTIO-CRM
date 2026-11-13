/**
 * =============================================================================
 *  Le calendrier et la ligne hiérarchique du point hebdo (lot 10f)
 * =============================================================================
 *  Fonctions pures, sans base : l'échéance selon le jour réglé, l'ouverture
 *  de l'envoi le vendredi, la présence à l'arrivée et au départ (règle 31),
 *  et qui valide — le n+1, plus haut « à la place », jamais un pair.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import {
  ascendantsDe,
  echeanceDuPoint,
  envoiOuvert,
  etatDuPoint,
  presentLaSemaine,
  roleDansLaLigne,
  semaineEcoulee,
  validateurAttendu,
  type MaillonPyramide,
} from "@/lib/point-hebdo";
import { FUSEAU_ATTENDU, refusFuseau } from "@/lib/fuseau";

/** Semaine 45 : du lundi 2 au dimanche 8 novembre 2026. */
const S45 = "2026-11-02";
const PRESENT = { arriveeLe: new Date(2025, 0, 1), desactiveLe: null };

describe("le calendrier du point", () => {
  it("porte sur la semaine écoulée, du lundi au dimanche", () => {
    expect(semaineEcoulee(new Date(2026, 10, 9, 8))).toBe(S45);
    expect(semaineEcoulee(new Date(2026, 10, 15, 23, 59))).toBe(S45);
    expect(semaineEcoulee(new Date(2026, 10, 16, 0, 1))).toBe("2026-11-09");
  });

  it("est dû le jour réglé de la semaine suivante, en fin de journée", () => {
    expect(echeanceDuPoint(S45, 1)).toEqual(new Date(2026, 10, 9, 23, 59, 59, 999));
    expect(echeanceDuPoint(S45, 5)).toEqual(new Date(2026, 10, 13, 23, 59, 59, 999));
  });

  it("garde des jours civils au changement d'heure", () => {
    // Semaine du 26 octobre : le passage à l'heure d'hiver tombe la veille.
    expect(echeanceDuPoint("2026-10-19", 1)).toEqual(new Date(2026, 9, 26, 23, 59, 59, 999));
  });

  it("s'envoie dès le vendredi de sa semaine, pas avant", () => {
    expect(envoiOuvert("2026-11-09", new Date(2026, 10, 12, 23, 59))).toBe(false);
    expect(envoiOuvert("2026-11-09", new Date(2026, 10, 13, 0, 0))).toBe(true);
  });

  it("n'est en retard qu'après l'échéance, et jamais une fois envoyé ou non concerné", () => {
    const base = { semaine: S45, jourPointHebdo: 1, presence: PRESENT };
    expect(etatDuPoint({ ...base, statut: null, maintenant: new Date(2026, 10, 9, 18) })).toBe("A_REMPLIR");
    expect(etatDuPoint({ ...base, statut: null, maintenant: new Date(2026, 10, 10, 8) })).toBe("EN_RETARD");
    expect(etatDuPoint({ ...base, statut: "A_REMPLIR", maintenant: new Date(2026, 10, 10, 8) })).toBe("EN_RETARD");
    expect(etatDuPoint({ ...base, statut: "REMPLI", maintenant: new Date(2026, 11, 1) })).toBe("REMPLI");
    expect(etatDuPoint({ ...base, statut: "NON_CONCERNE", maintenant: new Date(2026, 11, 1) })).toBe("NON_CONCERNE");
  });
});

describe("arrivées et départs (règle 31)", () => {
  it("aucun point n'est dû pour une semaine qui se termine avant l'arrivée", () => {
    const arrive = { arriveeLe: new Date(2026, 10, 9, 10), desactiveLe: null };
    expect(presentLaSemaine(S45, arrive)).toBe(false);
    expect(etatDuPoint({ statut: null, semaine: S45, jourPointHebdo: 1, maintenant: new Date(2026, 11, 1), presence: arrive })).toBe(
      "HORS_PERIODE",
    );
    // La semaine d'arrivée, elle, appelle un point.
    expect(presentLaSemaine("2026-11-09", arrive)).toBe(true);
    // Arrivé le dimanche soir : la semaine est due.
    expect(presentLaSemaine(S45, { arriveeLe: new Date(2026, 10, 8, 20), desactiveLe: null })).toBe(true);
  });

  it("aucun point n'est dû pour une semaine qui commence après la désactivation", () => {
    const parti = { arriveeLe: new Date(2025, 0, 1), desactiveLe: new Date(2026, 9, 30, 17) };
    expect(presentLaSemaine(S45, parti)).toBe(false);
    expect(etatDuPoint({ statut: null, semaine: S45, jourPointHebdo: 1, maintenant: new Date(2026, 11, 1), presence: parti })).toBe(
      "HORS_PERIODE",
    );
    // La semaine du départ, elle, appelle un point.
    expect(presentLaSemaine("2026-10-26", parti)).toBe(true);
  });
});

describe("la ligne hiérarchique", () => {
  // Founder → Directeur → Manager → Alternant ; un autre Manager sous le même Directeur.
  const fiches: MaillonPyramide[] = [
    { id: "founder", responsableId: null, actif: true },
    { id: "autreFounder", responsableId: null, actif: true },
    { id: "directeur", responsableId: "founder", actif: true },
    { id: "manager", responsableId: "directeur", actif: true },
    { id: "pair", responsableId: "directeur", actif: true },
    { id: "alternant", responsableId: "manager", actif: true },
  ];
  const parId = new Map(fiches.map((f) => [f.id, f]));

  it("remonte du n+1 au sommet", () => {
    expect(ascendantsDe("alternant", parId)).toEqual(["manager", "directeur", "founder"]);
    expect(ascendantsDe("founder", parId)).toEqual([]);
  });

  it("le n+1 valide ; plus haut, on valide à sa place", () => {
    expect(roleDansLaLigne("manager", "alternant", parId)).toEqual({ peutValider: true, aLaPlaceDe: null });
    expect(roleDansLaLigne("directeur", "alternant", parId)).toEqual({ peutValider: true, aLaPlaceDe: "manager" });
    expect(roleDansLaLigne("founder", "alternant", parId)).toEqual({ peutValider: true, aLaPlaceDe: "manager" });
  });

  it("ni un pair, ni une autre branche, ni soi-même", () => {
    expect(roleDansLaLigne("pair", "alternant", parId).peutValider).toBe(false);
    expect(roleDansLaLigne("pair", "manager", parId).peutValider).toBe(false);
    expect(roleDansLaLigne("autreFounder", "alternant", parId).peutValider).toBe(false);
    expect(roleDansLaLigne("autreFounder", "founder", parId).peutValider).toBe(false);
    expect(roleDansLaLigne("alternant", "alternant", parId).peutValider).toBe(false);
  });

  it("un n+1 désactivé cède la place au suivant actif", () => {
    const sansManager = new Map(parId);
    sansManager.set("manager", { id: "manager", responsableId: "directeur", actif: false });
    expect(validateurAttendu(ascendantsDe("alternant", sansManager), sansManager)).toBe("directeur");
    expect(roleDansLaLigne("directeur", "alternant", sansManager)).toEqual({ peutValider: true, aLaPlaceDe: null });
    expect(roleDansLaLigne("manager", "alternant", sansManager).peutValider).toBe(false);
  });

  it("qui est au sommet n'a pas de validateur", () => {
    expect(validateurAttendu(ascendantsDe("founder", parId), parId)).toBeNull();
  });
});

describe("le fuseau horaire", () => {
  it("refuse tout autre fuseau que Paris, avec un message qui dit quoi faire", () => {
    expect(refusFuseau(FUSEAU_ATTENDU)).toBeNull();
    expect(refusFuseau("UTC")).toContain("TZ=Europe/Paris");
    expect(refusFuseau("UTC")).toContain("« UTC »");
  });
});
