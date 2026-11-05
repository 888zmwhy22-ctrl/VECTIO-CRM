/**
 * =============================================================================
 *  Remise à zéro complète de la base
 * =============================================================================
 *  Efface la base, rejoue toutes les migrations, puis recharge le jeu de
 *  démonstration. C'est la commande à lancer quand la structure locale est
 *  dans un état incertain.
 *
 *  Lancement :  npm run db:reset
 *
 *  POURQUOI CE SCRIPT PLUTÔT QUE `prisma migrate reset` DIRECTEMENT : la
 *  commande de Prisma ne sait pas distinguer une base locale d'une base en
 *  ligne, et on ne peut rien lui greffer. Ce script vérifie d'abord la cible,
 *  puis lui passe la main. Sa demande de confirmation est conservée : elle
 *  s'affiche normalement.
 * =============================================================================
 */

import "dotenv/config";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { baseVisee } from "../src/lib/client-prisma";
import { exigerBaseJetable } from "../src/lib/garde-base-reelle";

async function main() {
  // La garde passe AVANT que Prisma ne reçoive les options : un `--force`
  // relayé plus bas ne saute que la confirmation de Prisma, jamais ce refus.
  await exigerBaseJetable("npm run db:reset");

  console.log(`Base visée : ${baseVisee()}`);

  // La CLI Prisma est lancée via Node plutôt que via `npx` : `npx` s'appelle
  // `npx.cmd` sous Windows, ce qui casserait la commande sur un poste sur deux.
  // `stdio: "inherit"` laisse passer la question de confirmation de Prisma.
  execFileSync(
    process.execPath,
    [
      path.resolve("node_modules/prisma/build/index.js"),
      "migrate",
      "reset",
      // Les options passées à npm (par exemple `--force`) sont relayées telles
      // quelles : `npm run db:reset -- --force` reste possible dans un script.
      ...process.argv.slice(2),
    ],
    { stdio: "inherit" },
  );
}

main().catch((erreur) => {
  console.error(erreur instanceof Error ? erreur.message : erreur);
  process.exit(1);
});
