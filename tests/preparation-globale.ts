/**
 * =============================================================================
 *  Préparation globale des tests — une fois avant toute la série
 * =============================================================================
 *  Repart d'une base de test vierge et lui applique toutes les migrations,
 *  exactement comme le ferait un déploiement (`prisma migrate deploy`). Les
 *  tests vérifient donc aussi que les migrations s'appliquent proprement.
 * =============================================================================
 */

import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { URL_BASE_TEST } from "./base-de-test.mjs";

const DOSSIER_TEST = path.resolve(".test");

export default function preparerBaseDeTest() {
  rmSync(DOSSIER_TEST, { recursive: true, force: true });
  mkdirSync(DOSSIER_TEST, { recursive: true });

  // La CLI Prisma est lancée via Node plutôt que via `npx` : `npx` s'appelle
  // `npx.cmd` sous Windows, ce qui casserait la commande sur un poste sur deux.
  execFileSync(
    process.execPath,
    [path.resolve("node_modules/prisma/build/index.js"), "migrate", "deploy"],
    {
      env: { ...process.env, DATABASE_URL: URL_BASE_TEST },
      stdio: "pipe",
    },
  );
}
