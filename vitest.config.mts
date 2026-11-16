/**
 * =============================================================================
 *  Configuration des tests (Vitest)
 * =============================================================================
 *  Les tests portent sur la couche de services, contre une VRAIE base
 *  PostgreSQL dédiée — pas sur des simulacres. Un simulacre de Prisma
 *  vérifierait qu'on appelle les bonnes fonctions ; une vraie base vérifie que
 *  les données écrites sont les bonnes, contraintes d'unicité et clés
 *  étrangères comprises.
 *
 *  ⚠️ LA BASE DE TEST N'EST JAMAIS LA BASE DE DÉVELOPPEMENT. `DATABASE_URL`
 *  est imposée ici, avant le chargement de `src/lib/db.ts`, et
 *  `tests/preparation.ts` refuse de vider une base qui ne serait pas locale et
 *  nommée `…_test`. Sans ce double verrou, lancer les tests effacerait vos
 *  données de développement.
 * =============================================================================
 */

import os from "node:os";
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
    env: {
      DATABASE_URL: URL_BASE_TEST,
      // FUSEAU IMPOSÉ. Le CRM compte des jours de calendrier, et deux fois par
      // an une journée française fait 23 ou 25 heures : c'est ce qui a produit
      // les défauts de dates du lot 6. Les tests de non-régression ne veulent
      // rien dire sur une machine réglée en UTC, où ces journées-là n'existent
      // pas. On fixe donc le fuseau du métier, ici et pour tout le monde.
      TZ: "Europe/Paris",
      // Les documents déposés par les tests vont dans un dossier temporaire,
      // jamais dans le `.documents/` du développement.
      DOSSIER_DOCUMENTS: path.join(os.tmpdir(), "vectio-crm-tests-documents"),
      STOCKAGE_DOCUMENTS: "local",
      // Le mode d'authentification doit être écrit (audit du 16/11/2026) :
      // les tests tournent en mode local, comme le poste de développement.
      AUTHENTIFICATION: "locale",
    },
    globalSetup: ["tests/preparation-globale.ts"],
    setupFiles: ["tests/preparation.ts"],
    // Les fichiers de test s'exécutent les uns après les autres : ils
    // partagent une seule base, que chacun vide avant chaque test. En
    // parallèle, ils s'effaceraient mutuellement leurs données. (PostgreSQL,
    // lui, accepterait plusieurs écrivains : paralléliser demanderait une base
    // par processus de test.)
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
