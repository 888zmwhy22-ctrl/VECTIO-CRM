/**
 * Lot 11c — Les conseils de direction (décisions D1 et D2 de Louis,
 * 03/12/2026) : qui les lit, et ce que la migration a retiré.
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { CONSEILS_DIRECTION, PERMISSIONS_D_ECRAN_DE_CONSEIL } from "@/lib/conseils-direction";
import { HABILITATIONS_INITIALES } from "@/lib/habilitations-initiales";
import type { Permission } from "@/lib/permissions";

const RESERVEES: readonly Permission[] = [
  "VOIR_CONSEILS_DIRECTION",
  "GERER_MODELES_DOCUMENTS",
  "QUALITE_PILOTER",
  ...PERMISSIONS_D_ECRAN_DE_CONSEIL,
];

describe("les conseils de direction", () => {
  it("chaque conseil a un code unique", () => {
    const codes = CONSEILS_DIRECTION.map((conseil) => conseil.code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it("aucune habilitation livrée, hors COSMIC FOUNDER, ne porte une permission de conseil", () => {
    for (const habilitation of HABILITATIONS_INITIALES) {
      const portees = RESERVEES.filter((permission) => habilitation.permissions.includes(permission));
      expect(portees, habilitation.code).toEqual(habilitation.verrouillee ? RESERVEES : []);
    }
  });

  it("la migration a fait de même dans la base : seule l'habilitation verrouillée les porte", async () => {
    const lignes = await db.permissionHabilitation.findMany({
      // Les habilitations LIVRÉES seulement (un code) : les tests en composent d'autres.
      where: { permission: { in: [...RESERVEES] }, habilitation: { code: { not: null } } },
      select: { permission: true, habilitation: { select: { verrouillee: true } } },
    });
    expect(lignes.length).toBeGreaterThan(0);
    expect(lignes.every((ligne) => ligne.habilitation.verrouillee)).toBe(true);
    expect(new Set(lignes.map((ligne) => ligne.permission))).toEqual(new Set(RESERVEES));
  });
});
