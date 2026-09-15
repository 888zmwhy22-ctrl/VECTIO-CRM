/**
 * =============================================================================
 *  Configuration Prisma
 * =============================================================================
 *  Depuis Prisma 7 :
 *    - la configuration ne vit plus dans `package.json` mais ici ;
 *    - le chargement du `.env` n'est plus automatique, on le fait explicitement ;
 *    - l'URL de connexion a quitté `schema.prisma` pour atterrir dans ce fichier.
 *
 *  Ce fichier n'est utilisé que par la CLI Prisma (migrations, studio, seed).
 *  L'application, elle, se connecte via `src/lib/db.ts`.
 * =============================================================================
 */

import "dotenv/config";
import path from "node:path";
import { defineConfig } from "prisma/config";

const urlBaseDeDonnees = process.env.DATABASE_URL;

if (!urlBaseDeDonnees) {
  throw new Error(
    "DATABASE_URL est absente. Copiez `.env.example` vers `.env` puis relancez la commande.",
  );
}

export default defineConfig({
  schema: path.join("prisma", "schema.prisma"),

  datasource: {
    url: urlBaseDeDonnees,
  },

  migrations: {
    // Commande exécutée par `npm run db:seed` et après une remise à zéro.
    // `tsx` permet de lancer un script TypeScript sans étape de compilation.
    seed: "tsx prisma/seed.ts",
  },
});
