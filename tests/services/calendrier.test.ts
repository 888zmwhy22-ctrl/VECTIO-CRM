/**
 * =============================================================================
 *  Le calendrier des jours ouvrés (lot « Objectifs : cohérence »)
 * =============================================================================
 *  Fonctions pures, sans base : Pâques et les fêtes mobiles, le réglage du
 *  lundi de Pentecôte, et les jours ouvrés d'une semaine, d'un mois, d'une
 *  année — ceux sur lesquels les objectifs se répartissent.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import {
  calendrier,
  decalerJours,
  dimancheDePaques,
  joursFeries,
  numeroDeJour,
  cleDeNumero,
} from "@/lib/calendrier";

describe("Pâques", () => {
  it("tombe aux dates connues, y compris les extrêmes", () => {
    expect(dimancheDePaques(2000)).toBe("2000-04-23");
    expect(dimancheDePaques(2024)).toBe("2024-03-31");
    expect(dimancheDePaques(2025)).toBe("2025-04-20");
    expect(dimancheDePaques(2026)).toBe("2026-04-05");
    expect(dimancheDePaques(2027)).toBe("2027-03-28");
    expect(dimancheDePaques(2038)).toBe("2038-04-25"); // la plus tardive possible
    expect(dimancheDePaques(2285)).toBe("2285-03-22"); // la plus précoce possible
  });

  it("donne les fêtes mobiles de 2026 : lundi de Pâques, Ascension, Pentecôte", () => {
    const cles = joursFeries(2026).map((ferie) => ferie.cle);
    expect(cles).toContain("2026-04-06");
    expect(cles).toContain("2026-05-14");
    expect(cles).toContain("2026-05-25");
    expect(cles).toHaveLength(11);
  });
});

describe("Le lundi de Pentecôte", () => {
  it("est férié par défaut, et se règle année par année", () => {
    const travaille2026 = calendrier({ lundiPentecoteFerie: (annee) => annee !== 2026 });
    expect(calendrier().estOuvre("2026-05-25")).toBe(false);
    expect(travaille2026.estOuvre("2026-05-25")).toBe(true);
    // L'année suivante n'est pas touchée par le réglage de 2026.
    expect(travaille2026.estOuvre("2027-05-17")).toBe(false);
  });
});

describe("Les jours ouvrés", () => {
  const cal = calendrier();

  it("retirent week-ends et fériés d'une année entière", () => {
    expect(cal.joursOuvres("2026-01-01", "2026-12-31")).toBe(252);
    expect(cal.joursOuvres("2027-01-01", "2027-12-31")).toBe(254);
    expect(calendrier({ lundiPentecoteFerie: () => false }).joursOuvres("2026-01-01", "2026-12-31")).toBe(253);
  });

  it("comptent un mois avec ses fériés : mai 2026 n'en a que 17", () => {
    // 21 jours de semaine, moins le 1er, le 8, l'Ascension et la Pentecôte.
    expect(cal.joursOuvres("2026-05-01", "2026-05-31")).toBe(17);
    expect(cal.joursOuvres("2026-11-01", "2026-11-30")).toBe(20);
    expect(cal.joursOuvres("2026-12-01", "2026-12-31")).toBe(22);
  });

  it("comptent la semaine du 11 novembre pour quatre jours", () => {
    expect(cal.joursOuvres("2026-11-09", "2026-11-15")).toBe(4);
    expect(cal.joursOuvres("2026-11-16", "2026-11-22")).toBe(5);
  });

  it("partagent une semaine à cheval sur deux mois selon ses jours", () => {
    // Du lundi 28 septembre au dimanche 4 octobre 2026 : 3 jours en
    // septembre, 2 en octobre, et la semaine entière en fait bien 5.
    expect(cal.joursOuvres("2026-09-28", "2026-09-30")).toBe(3);
    expect(cal.joursOuvres("2026-10-01", "2026-10-04")).toBe(2);
    expect(cal.joursOuvres("2026-09-28", "2026-10-04")).toBe(5);
  });

  it("valent zéro quand la fin précède le début", () => {
    expect(cal.joursOuvres("2026-11-20", "2026-11-19")).toBe(0);
  });
});

describe("Les numéros de jour", () => {
  it("traversent le changement d'heure sans perdre ni gagner de jour", () => {
    // Nuit du 25 au 26 octobre 2026 : passage à l'heure d'hiver.
    expect(decalerJours("2026-10-25", 1)).toBe("2026-10-26");
    expect(decalerJours("2026-03-29", -1)).toBe("2026-03-28");
    expect(cleDeNumero(numeroDeJour("2026-02-28") + 1)).toBe("2026-03-01");
  });
});
