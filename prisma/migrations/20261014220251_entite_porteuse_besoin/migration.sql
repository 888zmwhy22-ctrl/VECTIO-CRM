-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_besoins" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "titre" TEXT NOT NULL,
    "description" TEXT,
    "compteId" TEXT NOT NULL,
    "contactId" TEXT,
    "seniorite" TEXT,
    "competences" TEXT,
    "tjmMin" INTEGER,
    "tjmMax" INTEGER,
    "nbPostes" INTEGER NOT NULL DEFAULT 1,
    "dateDebut" DATETIME,
    "dureeMois" INTEGER,
    "lieu" TEXT,
    "teletravail" TEXT,
    "entite" TEXT NOT NULL DEFAULT 'mistral',
    "statut" TEXT NOT NULL DEFAULT 'OUVERT',
    "priorite" TEXT NOT NULL DEFAULT 'NORMALE',
    "motifPerte" TEXT,
    "proprietaireId" TEXT,
    "notes" TEXT,
    "creeLe" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" DATETIME NOT NULL,
    "archiveLe" DATETIME,
    "archiveParId" TEXT,
    CONSTRAINT "besoins_compteId_fkey" FOREIGN KEY ("compteId") REFERENCES "comptes" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "besoins_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "contacts" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "besoins_proprietaireId_fkey" FOREIGN KEY ("proprietaireId") REFERENCES "utilisateurs" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "besoins_archiveParId_fkey" FOREIGN KEY ("archiveParId") REFERENCES "utilisateurs" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_besoins" ("archiveLe", "archiveParId", "competences", "compteId", "contactId", "creeLe", "dateDebut", "description", "dureeMois", "id", "lieu", "modifieLe", "motifPerte", "nbPostes", "notes", "priorite", "proprietaireId", "seniorite", "statut", "teletravail", "titre", "tjmMax", "tjmMin") SELECT "archiveLe", "archiveParId", "competences", "compteId", "contactId", "creeLe", "dateDebut", "description", "dureeMois", "id", "lieu", "modifieLe", "motifPerte", "nbPostes", "notes", "priorite", "proprietaireId", "seniorite", "statut", "teletravail", "titre", "tjmMax", "tjmMin" FROM "besoins";
DROP TABLE "besoins";
ALTER TABLE "new_besoins" RENAME TO "besoins";
CREATE INDEX "besoins_statut_idx" ON "besoins"("statut");
CREATE INDEX "besoins_compteId_idx" ON "besoins"("compteId");
CREATE INDEX "besoins_proprietaireId_idx" ON "besoins"("proprietaireId");
CREATE INDEX "besoins_archiveLe_idx" ON "besoins"("archiveLe");
CREATE INDEX "besoins_entite_idx" ON "besoins"("entite");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
