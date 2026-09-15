/**
 * =============================================================================
 *  Connexion à la base de données
 * =============================================================================
 *
 *  LE « DRIVER ADAPTER »
 *  ---------------------
 *  Prisma 7 ne pilote plus la base via un moteur binaire propriétaire : il
 *  s'appuie sur un vrai driver Node, branché explicitement ici. C'est une bonne
 *  nouvelle pour votre feuille de route, car migrer vers PostgreSQL revient à
 *  changer deux lignes :
 *
 *    1. `prisma/schema.prisma`  →  provider = "postgresql"
 *    2. ce fichier              →  new PrismaPg({ connectionString: ... })
 *                                  (paquet `@prisma/adapter-pg`)
 *
 *  Tout le reste du code applicatif — requêtes, types, composants — reste
 *  strictement identique.
 *
 *  LE SINGLETON
 *  ------------
 *  En développement, Next.js recharge le code à chaque sauvegarde de fichier.
 *  Sans précaution, chaque rechargement ouvrirait une NOUVELLE connexion sans
 *  fermer l'ancienne, et la base finirait par les refuser. On mémorise donc
 *  l'instance sur l'objet global, qui survit aux rechargements. En production
 *  ce mécanisme est inutile (le code n'est chargé qu'une fois).
 * =============================================================================
 */

import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "@/generated/prisma/client";

const urlBaseDeDonnees = process.env.DATABASE_URL;

if (!urlBaseDeDonnees) {
  throw new Error(
    "DATABASE_URL est absente. Copiez `.env.example` vers `.env` puis relancez `npm run dev`.",
  );
}

function creerClient() {
  const adaptateur = new PrismaBetterSqlite3({ url: urlBaseDeDonnees });

  return new PrismaClient({
    adapter: adaptateur,
    // En développement on remonte les avertissements, utiles au débogage.
    // En production, uniquement les erreurs, pour ne pas polluer les journaux.
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

const globalPourPrisma = globalThis as unknown as {
  prisma: ReturnType<typeof creerClient> | undefined;
};

export const db = globalPourPrisma.prisma ?? creerClient();

if (process.env.NODE_ENV !== "production") {
  globalPourPrisma.prisma = db;
}
