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
import { mentionneLaBaseReelle, refusBaseReelle } from "./src/lib/garde-base-locale";

const urlBaseDeDonnees = process.env.DATABASE_URL;

if (!urlBaseDeDonnees) {
  throw new Error(
    "DATABASE_URL est absente. Copiez `.env.example` vers `.env` puis relancez la commande.",
  );
}

/**
 * LA BASE RÉELLE DU POSTE NE PASSE QUE PAR `migrate deploy`. Les scripts du
 * projet ont leur garde, mais la CLI Prisma se tape aussi directement, et
 * `migrate dev` propose de TOUT EFFACER dès qu'il constate un écart entre
 * l'historique et la base. Ce fichier est lu par chaque commande Prisma :
 * c'est le seul endroit où l'on peut l'arrêter avant qu'elle ne parle à la
 * base. On liste ce qui est SÛR plutôt que ce qui est dangereux — une
 * commande ajoutée par une version future de Prisma sera refusée par défaut.
 */
const COMMANDES_SURES_SUR_LA_BASE_REELLE = [
  "migrate deploy",
  "migrate status",
  "generate",
  "studio",
  "validate",
  "format",
  "version",
];
const commandePrisma = process.argv.slice(2).filter((a) => !a.startsWith("-")).slice(0, 2).join(" ");
if (
  mentionneLaBaseReelle(urlBaseDeDonnees) &&
  !COMMANDES_SURES_SUR_LA_BASE_REELLE.some((sure) => `${commandePrisma} `.startsWith(`${sure} `))
) {
  throw new Error(refusBaseReelle(`prisma ${commandePrisma}`));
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
