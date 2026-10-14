/**
 * =============================================================================
 *  Préparation de chaque test
 * =============================================================================
 *  Chaque test part d'une base vide : un test qui dépendrait des données
 *  laissées par le précédent échouerait ou réussirait selon l'ordre
 *  d'exécution, ce qui est pire que pas de test du tout.
 * =============================================================================
 */

import { afterAll, beforeEach } from "vitest";
import { db } from "@/lib/db";

// Second verrou (le premier est dans `vitest.config.mts`) : on ne vide JAMAIS
// une base qui ne serait pas la base de test.
if (!process.env.DATABASE_URL?.includes("/.test/")) {
  throw new Error(
    `Tests interrompus : DATABASE_URL (${process.env.DATABASE_URL}) ne désigne pas la base de test.`,
  );
}

beforeEach(async () => {
  // Ordre imposé par les clés étrangères : les liaisons d'abord, les objets
  // auxquels tout se rattache (comptes, utilisateurs) en dernier.
  await db.$transaction([
    db.journalModification.deleteMany(),
    db.contactDansListe.deleteMany(),
    db.tagSurContact.deleteMany(),
    db.tagSurCompte.deleteMany(),
    db.tache.deleteMany(),
    db.activite.deleteMany(),
    db.besoin.deleteMany(),
    db.contact.deleteMany(),
    db.liste.deleteMany(),
    db.tag.deleteMany(),
    db.importBatch.deleteMany(),
    db.compte.deleteMany(),
    db.utilisateur.deleteMany(),
  ]);
});

afterAll(async () => {
  await db.$disconnect();
});
