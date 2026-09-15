/**
 * Petit utilitaire de diagnostic : affiche l'état de la base en un coup d'œil.
 * Lancement :  npm run db:apercu
 */

import "dotenv/config";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";

const db = new PrismaClient({
  adapter: new PrismaBetterSqlite3({ url: process.env.DATABASE_URL! }),
});

async function main() {
  const [contacts, comptes, listes, imports] = await Promise.all([
    db.contact.count(),
    db.compte.count(),
    db.liste.count(),
    db.importBatch.count(),
  ]);

  console.log(`\nContacts : ${contacts}   Comptes : ${comptes}   Listes : ${listes}   Imports : ${imports}\n`);

  const derniers = await db.contact.findMany({
    take: 5,
    orderBy: { creeLe: "desc" },
    select: { prenom: true, nom: true, email: true, creeLe: true },
  });

  console.log("5 derniers contacts créés :");
  for (const c of derniers) {
    console.log(`  ${c.prenom} ${c.nom} — ${c.email ?? "(sans email)"} — ${c.creeLe.toISOString()}`);
  }
  console.log();
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
