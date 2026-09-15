/**
 * =============================================================================
 *  Vidage complet de la base
 * =============================================================================
 *  Supprime TOUTES les données (y compris le jeu de démonstration) sans toucher
 *  à la structure des tables. À utiliser pour démarrer sur une base vierge avant
 *  d'importer vos vrais fichiers de prospection.
 *
 *  Lancement :  npm run db:vider
 *
 *  ⚠️ Action irréversible. Une confirmation est demandée, sauf si l'on passe
 *     l'option `--force`.
 * =============================================================================
 */

import "dotenv/config";
import { createInterface } from "node:readline/promises";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";

const db = new PrismaClient({
  adapter: new PrismaBetterSqlite3({ url: process.env.DATABASE_URL! }),
});

async function main() {
  const [nbComptes, nbContacts, nbListes, nbImports] = await Promise.all([
    db.compte.count(),
    db.contact.count(),
    db.liste.count(),
    db.importBatch.count(),
  ]);

  console.log("\nContenu actuel de la base :");
  console.log(`  ${nbContacts} contact(s)`);
  console.log(`  ${nbComptes} compte(s)`);
  console.log(`  ${nbListes} liste(s)`);
  console.log(`  ${nbImports} import(s) historisé(s)`);

  if (nbComptes + nbContacts + nbListes + nbImports === 0) {
    console.log("\n✅ La base est déjà vide. Rien à faire.\n");
    return;
  }

  if (!process.argv.includes("--force")) {
    const lecture = createInterface({ input: process.stdin, output: process.stdout });
    const reponse = await lecture.question(
      "\n⚠️  Tout supprimer définitivement ? Tapez SUPPRIMER pour confirmer : ",
    );
    lecture.close();

    if (reponse.trim() !== "SUPPRIMER") {
      console.log("\nAnnulé. Aucune donnée n'a été touchée.\n");
      return;
    }
  }

  // L'ordre respecte les contraintes de clés étrangères : les tables de liaison
  // d'abord, les tables pivots ensuite.
  await db.contactDansListe.deleteMany();
  await db.tagSurContact.deleteMany();
  await db.tagSurCompte.deleteMany();
  await db.contact.deleteMany();
  await db.liste.deleteMany();
  await db.tag.deleteMany();
  await db.importBatch.deleteMany();
  await db.compte.deleteMany();
  await db.utilisateur.deleteMany();

  console.log("\n✅ Base vidée. Vous pouvez importer vos fichiers de prospection.\n");
}

main()
  .catch((erreur) => {
    console.error("❌ Échec du vidage :", erreur);
    process.exit(1);
  })
  .finally(async () => {
    await db.$disconnect();
  });
