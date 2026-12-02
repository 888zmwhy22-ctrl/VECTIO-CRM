/**
 * Un compte = un SIREN, garanti par la BASE (décision du 02/12/2026, point 4) :
 * l'index refuse un second compte au même SIREN, espaces ignorés, archives
 * comprises ; et la mise en production vérifie les doublons AVANT la
 * sauvegarde et les migrations, pour ne jamais laisser une migration en échec.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";

const RACINE = path.resolve(__dirname, "../..");

describe("l'index unique du SIREN", () => {
  it("refuse un second compte au même SIREN, même écrit avec des espaces ou archivé", async () => {
    await db.compte.create({ data: { nom: "Alpha SIREN", siren: "552120222", archiveLe: new Date() } });
    await expect(db.compte.create({ data: { nom: "Alpha SIREN bis", siren: "552 120 222" } })).rejects.toThrow();
  });

  it("laisse passer plusieurs comptes sans SIREN, ou au SIREN vide", async () => {
    await db.compte.create({ data: { nom: "Sans SIREN 1" } });
    await db.compte.create({ data: { nom: "Sans SIREN 2" } });
    await db.compte.create({ data: { nom: "SIREN vide 1", siren: " " } });
    await db.compte.create({ data: { nom: "SIREN vide 2", siren: "" } });
  });

  it("la migration refuse de s'appliquer s'il reste des doublons, et renvoie à la requête de recette", () => {
    const sql = readFileSync(path.join(RACINE, "prisma/migrations/20261203100000_siren_unique/migration.sql"), "utf8");
    expect(sql).toMatch(/RAISE EXCEPTION/);
    expect(sql).toContain("RECETTE-CORRECTIONS-TERRAIN-V1.md");
  });
});

describe("la mise en production", () => {
  it("vérifie les doublons de SIREN avant la sauvegarde et les migrations", () => {
    const workflow = readFileSync(path.join(RACINE, ".github/workflows/mise-en-production.yml"), "utf8");
    const verification = workflow.indexOf("Vérifier qu'aucun SIREN n'est porté par deux comptes");
    const sauvegarde = workflow.indexOf("Sauvegarder la base AVANT");
    expect(verification).toBeGreaterThan(0);
    expect(verification).toBeLessThan(sauvegarde);
    expect(workflow.slice(verification, sauvegarde)).toContain("exit 1");
  });
});
