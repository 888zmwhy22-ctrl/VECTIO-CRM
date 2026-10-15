/**
 * =============================================================================
 *  Préparation globale des tests — une fois avant toute la série
 * =============================================================================
 *  Repart d'une structure vierge et lui applique toutes les migrations,
 *  exactement comme le ferait un déploiement. Les tests vérifient donc aussi
 *  que les migrations s'appliquent proprement, de bout en bout.
 *
 *  Du temps de SQLite, il suffisait de supprimer le fichier de la base. Une
 *  base PostgreSQL, elle, est un service : on vide son schéma, puis on le
 *  reconstruit.
 *
 *  POURQUOI PAS `prisma migrate reset` : la commande recharge aussi le jeu de
 *  démonstration (déclaré dans `prisma.config.ts`), dont les tests n'ont que
 *  faire, et sa version 7 n'offre plus d'option pour s'en passer — ni
 *  `--skip-seed`, ni `--skip-generate`. Les deux étapes ci-dessous font
 *  exactement ce qu'il faut, et rien de plus.
 * =============================================================================
 */

import { execFileSync } from "node:child_process";
import path from "node:path";
import { URL_BASE_TEST } from "./base-de-test.mjs";

const CLI_PRISMA = path.resolve("node_modules/prisma/build/index.js");

/**
 * La CLI Prisma est lancée via Node plutôt que via `npx` : `npx` s'appelle
 * `npx.cmd` sous Windows, ce qui casserait la commande sur un poste sur deux.
 */
function prisma(arguments_: string[], entree?: string) {
  execFileSync(process.execPath, [CLI_PRISMA, ...arguments_], {
    env: { ...process.env, DATABASE_URL: URL_BASE_TEST },
    input: entree,
    stdio: ["pipe", "pipe", "pipe"],
  });
}

export default function preparerBaseDeTest() {
  // `CASCADE` emporte les tables, les index et les contraintes : la base
  // revient à l'état d'une base neuve, sans la supprimer.
  prisma(["db", "execute", "--stdin"], "DROP SCHEMA public CASCADE; CREATE SCHEMA public;");

  prisma(["migrate", "deploy"]);
}
