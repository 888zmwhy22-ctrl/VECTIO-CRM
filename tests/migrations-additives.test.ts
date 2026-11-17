/**
 * =============================================================================
 *  Une migration n'efface rien — audit du 16/11/2026, point I9
 * =============================================================================
 *  Neuf migrations du développement ont supprimé ou renommé des colonnes,
 *  chacune après avoir recopié ses données. Avant la mise en ligne, c'était
 *  sans risque : la base réelle les a toutes reçues, et la démo se refait.
 *  Après, une migration destructrice ne se rattrape plus qu'avec la
 *  sauvegarde de la nuit — et ce qui a été saisi depuis est perdu.
 *
 *  LA RÈGLE DEVIENT MÉCANIQUE : toute migration datée à partir de
 *  `PREMIERE_MIGRATION_CONTROLEE` est lue, et ce test échoue si elle
 *    - supprime une table ou une colonne (`DROP TABLE`, `DROP COLUMN`) ;
 *    - renomme une table ou une colonne (`ALTER TABLE … RENAME`) — pour
 *      l'application déjà déployée, c'est une suppression ;
 *    - vide des lignes (`DELETE FROM`, `TRUNCATE`) ;
 *    - change le type d'une colonne (`ALTER COLUMN … TYPE`), sauf vers `TEXT`
 *      ou `BIGINT`, qui contiennent tout ce que contenait l'ancien type.
 *
 *  UNE SEULE ÉCHAPPATOIRE, ÉCRITE DANS LE FICHIER : une ligne
 *  `-- destructif-assume : <la raison>`. Elle se relit en revue et reste dans
 *  l'historique ; une exception tenue dans ce test serait oubliée.
 *
 *  Ce qui reste permis, parce que rien n'est perdu : créer, ajouter, indexer,
 *  retirer un index ou une contrainte, renommer un INDEX, poser ou retirer un
 *  défaut, rendre une colonne facultative, recopier des données (`UPDATE`,
 *  `INSERT`).
 * =============================================================================
 */

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const DOSSIER = path.join(process.cwd(), "prisma", "migrations");

/**
 * Les migrations plus anciennes sont appliquées à la base réelle et ne se
 * réécrivent pas : on ne les relit pas. Toutes celles qui suivent, si.
 */
const PREMIERE_MIGRATION_CONTROLEE = "20261117000000";

/** Les deux types qui reçoivent sans perte n'importe quelle valeur de l'ancien. */
const TYPES_ELARGIS = /^(TEXT|BIGINT)\b/i;

const ASSUME = /^--\s*destructif-assume\s*:\s*(\S.{9,})$/im;

/** Le SQL sans commentaires ni chaînes : un mot cité ne doit rien déclencher. */
function nettoyer(sql: string): string {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/--[^\n]*/g, " ")
    .replace(/'(?:[^']|'')*'/g, "''");
}

/** Les opérations destructrices d'un fichier de migration, nommées. */
export function operationsDestructives(sql: string): string[] {
  const trouvees: string[] = [];
  for (const brute of nettoyer(sql).split(";")) {
    const instruction = brute.replace(/\s+/g, " ").trim();
    if (instruction === "") continue;
    const court = instruction.slice(0, 120);

    if (/^DROP TABLE\b/i.test(instruction)) trouvees.push(`suppression de table : ${court}`);
    if (/^TRUNCATE\b/i.test(instruction)) trouvees.push(`vidage de table : ${court}`);
    if (/^DELETE FROM\b/i.test(instruction)) trouvees.push(`suppression de lignes : ${court}`);

    if (!/^ALTER TABLE\b/i.test(instruction)) continue;

    if (/\bRENAME\b/i.test(instruction)) trouvees.push(`renommage : ${court}`);

    // `DROP COLUMN x`, ou `DROP x` (COLUMN est facultatif en PostgreSQL) —
    // mais pas `DROP CONSTRAINT`, ni `ALTER COLUMN x DROP DEFAULT / NOT NULL`.
    for (const clause of instruction.split(/,(?![^()]*\))/)) {
      const c = clause.trim();
      if (/\bALTER\s+(COLUMN\s+)?"?\w+"?\s+DROP\b/i.test(c)) continue;
      if (/\bDROP\s+(?!CONSTRAINT\b|DEFAULT\b|NOT\s+NULL\b|IDENTITY\b|EXPRESSION\b)(COLUMN\b|"?\w)/i.test(c)) {
        trouvees.push(`suppression de colonne : ${c.slice(0, 120)}`);
      }
      const type = /\bALTER\s+(?:COLUMN\s+)?"?\w+"?\s+(?:SET\s+DATA\s+)?TYPE\s+(.+)$/i.exec(c);
      if (type && !TYPES_ELARGIS.test(type[1].trim())) {
        trouvees.push(`changement de type : ${c.slice(0, 120)}`);
      }
    }
  }
  return trouvees;
}

function migrations(): { nom: string; sql: string }[] {
  return readdirSync(DOSSIER, { withFileTypes: true })
    .filter((entree) => entree.isDirectory())
    .map((entree) => ({
      nom: entree.name,
      sql: readFileSync(path.join(DOSSIER, entree.name, "migration.sql"), "utf8"),
    }))
    .sort((a, b) => a.nom.localeCompare(b.nom));
}

describe("I9 — une migration n'efface rien", () => {
  it("chaque dossier de migration commence par sa date : c'est elle qui décide s'il est contrôlé", () => {
    for (const { nom } of migrations()) {
      expect(nom, nom).toMatch(/^\d{14}_[a-z0-9_]+$/);
    }
  });

  it("aucune migration récente ne supprime, ne renomme ni ne réduit — sauf exception écrite dans le fichier", () => {
    const fautes: string[] = [];
    for (const { nom, sql } of migrations()) {
      if (nom.slice(0, 14) < PREMIERE_MIGRATION_CONTROLEE) continue;
      const destructives = operationsDestructives(sql);
      if (destructives.length > 0 && !ASSUME.test(sql)) {
        fautes.push(`${nom}\n    ${destructives.join("\n    ")}`);
      }
    }
    expect(
      fautes,
      "Migration destructrice. Rendez-la additive (ajouter, recopier, laisser l'ancienne colonne), " +
        "ou écrivez dans le fichier « -- destructif-assume : <la raison> » et faites une sauvegarde avant de l'appliquer.",
    ).toEqual([]);
  });

  it("sait devenir rouge : les migrations anciennes qui renommaient et supprimaient sont reconnues", () => {
    const anciennes = migrations().filter(
      ({ nom, sql }) => nom.slice(0, 14) < PREMIERE_MIGRATION_CONTROLEE && operationsDestructives(sql).length > 0,
    );
    expect(anciennes.map(({ nom }) => nom)).toContain("20261015114701_recrutement");
  });

  it.each([
    ['DROP TABLE "voir_comme";', "suppression de table"],
    ['ALTER TABLE "contacts" DROP COLUMN "fax";', "suppression de colonne"],
    ['ALTER TABLE "contacts" DROP "fax";', "suppression de colonne"],
    ['ALTER TABLE "contacts" ADD COLUMN "x" TEXT, DROP COLUMN "fax";', "suppression de colonne"],
    ['ALTER TABLE "imports" RENAME COLUMN "a" TO "b";', "renommage"],
    ['ALTER TABLE "imports" RENAME TO "imports_v2";', "renommage"],
    ['DELETE FROM "taches" WHERE "statut" = \'FAITE\';', "suppression de lignes"],
    ['TRUNCATE "journal_modifications";', "vidage de table"],
    ['ALTER TABLE "missions" ALTER COLUMN "tjm" SET DATA TYPE INTEGER;', "changement de type"],
    ['ALTER TABLE "missions" ALTER COLUMN "nom" TYPE VARCHAR(20);', "changement de type"],
  ])("refuse : %s", (sql, attendu) => {
    expect(operationsDestructives(sql).join(" | ")).toContain(attendu);
  });

  it.each([
    'CREATE TABLE "erreurs" ("id" TEXT NOT NULL);',
    'ALTER TABLE "contacts" ADD COLUMN "fax" TEXT;',
    'CREATE INDEX "x_idx" ON "contacts"("entite");',
    'DROP INDEX "x_idx";',
    'ALTER INDEX "ancien_nom_trop_long" RENAME TO "nouveau_nom";',
    'ALTER TABLE "contacts" DROP CONSTRAINT "contacts_fkey";',
    'ALTER TABLE "contacts" ALTER COLUMN "fax" DROP NOT NULL;',
    'ALTER TABLE "contacts" ALTER COLUMN "fax" DROP DEFAULT;',
    'ALTER TABLE "contacts" ALTER COLUMN "fax" SET DEFAULT \'DROP TABLE x\';',
    'ALTER TABLE "missions" ALTER COLUMN "montant" SET DATA TYPE BIGINT;',
    'ALTER TABLE "missions" ALTER COLUMN "note" TYPE TEXT;',
    'UPDATE "contacts" SET "entite" = \'MISTRAL\' WHERE "entite" IS NULL;',
    "-- On ne fait plus DROP TABLE ici, voir la note.\nSELECT 1;",
  ])("laisse passer : %s", (sql) => {
    expect(operationsDestructives(sql)).toEqual([]);
  });

  it("l'exception doit dire pourquoi", () => {
    expect(ASSUME.test("-- destructif-assume : la colonne fax n'a jamais été remplie")).toBe(true);
    expect(ASSUME.test("-- destructif-assume :")).toBe(false);
    expect(ASSUME.test("-- destructif-assume : ok")).toBe(false);
  });
});
