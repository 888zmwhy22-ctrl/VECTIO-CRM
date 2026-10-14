/**
 * =============================================================================
 *  Configuration des tests (Vitest)
 * =============================================================================
 *  Les tests portent sur la couche de services, contre une VRAIE base SQLite
 *  dédiée — pas sur des simulacres. Un simulacre de Prisma vérifierait qu'on
 *  appelle les bonnes fonctions ; une vraie base vérifie que les données
 *  écrites sont les bonnes, contraintes d'unicité et clés étrangères comprises.
 *
 *  ⚠️ LA BASE DE TEST N'EST JAMAIS `dev.db`. `DATABASE_URL` est imposée ici,
 *  avant le chargement de `src/lib/db.ts`, et `tests/preparation.ts` refuse de
 *  vider une base dont le chemin ne pointe pas vers `.test/`. Sans ce double
 *  verrou, lancer les tests effacerait vos données de développement.
 * =============================================================================
 */

import path from "node:path";
import { defineConfig } from "vitest/config";
import { URL_BASE_TEST } from "./tests/base-de-test.mjs";

export default defineConfig({
  resolve: {
    // Même alias que `tsconfig.json` : `@/lib/...` → `src/lib/...`.
    alias: { "@": path.resolve(import.meta.dirname, "src") },
  },
  test: {
    // Les services ne touchent pas au DOM : inutile de simuler un navigateur.
    environment: "node",
    include: ["tests/**/*.test.ts"],
    env: { DATABASE_URL: URL_BASE_TEST },
    globalSetup: ["tests/preparation-globale.ts"],
    setupFiles: ["tests/preparation.ts"],
    // SQLite n'accepte qu'un écrivain à la fois : les fichiers de test
    // s'exécutent les uns après les autres, sur la même base.
    fileParallelism: false,
    // `npm run test:couverture` : part du code de `src/lib` exécutée par les
    // tests. Le client Prisma généré n'est pas le nôtre : il est exclu.
    coverage: {
      provider: "v8",
      include: ["src/lib/**"],
      exclude: ["src/generated/**"],
      reporter: ["text-summary", "text"],
    },
  },
});
