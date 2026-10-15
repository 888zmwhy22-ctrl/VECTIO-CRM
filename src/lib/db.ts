/**
 * =============================================================================
 *  Connexion à la base de données
 * =============================================================================
 *  Point d'entrée unique de l'application vers PostgreSQL. Tout le code lit et
 *  écrit à travers ce `db` : personne n'ouvre sa propre connexion.
 *
 *  POURQUOI UN SINGLETON MÉMORISÉ SUR `globalThis` : en développement, Next
 *  recharge les modules à chaque sauvegarde. Sans cette mémorisation, chaque
 *  rechargement créerait un nouveau pool de connexions, et la base finirait
 *  par les refuser. En production, le module n'est chargé qu'une fois : la
 *  mémorisation est inutile, et on ne la fait pas.
 *
 *  Le réglage du client (moteur, pool, TLS) vit dans `client-prisma.ts`, qui
 *  sert aussi aux scripts d'administration.
 * =============================================================================
 */

import { creerClientPrisma } from "@/lib/client-prisma";

const globalPourPrisma = globalThis as unknown as {
  prisma: ReturnType<typeof creerClientPrisma> | undefined;
};

export const db = globalPourPrisma.prisma ?? creerClientPrisma();

if (process.env.NODE_ENV !== "production") {
  globalPourPrisma.prisma = db;
}
