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
import { adresseDeLaCliPrisma } from "./src/lib/garde-base-locale";

/**
 * L'ADRESSE ET SES DEUX GARDES vivent dans `adresseDeLaCliPrisma`
 * (`src/lib/garde-base-locale.ts`), testée sans base :
 *
 *  - LA BASE RÉELLE DU POSTE ET LA PRODUCTION NE PASSENT QUE PAR UNE LISTE
 *    BLANCHE (`migrate deploy`, `migrate status`, `generate`…). Les scripts du
 *    projet ont leur garde, mais la CLI Prisma se tape aussi directement, et
 *    `migrate dev` propose de TOUT EFFACER dès qu'il constate un écart. Ce
 *    fichier est lu par chaque commande Prisma : c'est le seul endroit où l'on
 *    peut l'arrêter avant qu'elle ne parle à la base.
 *  - SANS ADRESSE (lot 3b), seules les commandes qui ne parlent à aucune base
 *    (`generate`, `validate`, `format`, `version`) passent, avec une adresse
 *    FACTICE explicite : la livraison construit l'application avant de lire
 *    l'adresse au coffre, et ne doit recevoir aucun secret pour construire.
 */
const commandePrisma = process.argv.slice(2).filter((a) => !a.startsWith("-")).slice(0, 2).join(" ");
const urlBaseDeDonnees = adresseDeLaCliPrisma(commandePrisma, process.env.DATABASE_URL);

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
