-- AlterTable
ALTER TABLE "contacts" ADD COLUMN "localisation" TEXT;

-- CreateTable
CREATE TABLE "besoins" (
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
    "statut" TEXT NOT NULL DEFAULT 'OUVERT',
    "priorite" TEXT NOT NULL DEFAULT 'NORMALE',
    "motifPerte" TEXT,
    "proprietaireId" TEXT,
    "notes" TEXT,
    "creeLe" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" DATETIME NOT NULL,
    CONSTRAINT "besoins_compteId_fkey" FOREIGN KEY ("compteId") REFERENCES "comptes" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "besoins_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "contacts" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "besoins_proprietaireId_fkey" FOREIGN KEY ("proprietaireId") REFERENCES "utilisateurs" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "activites" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "type" TEXT NOT NULL,
    "sens" TEXT,
    "sujet" TEXT NOT NULL,
    "compteRendu" TEXT,
    "dateActivite" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "contactId" TEXT,
    "compteId" TEXT,
    "besoinId" TEXT,
    "auteurId" TEXT,
    "creeLe" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" DATETIME NOT NULL,
    CONSTRAINT "activites_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "contacts" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "activites_compteId_fkey" FOREIGN KEY ("compteId") REFERENCES "comptes" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "activites_besoinId_fkey" FOREIGN KEY ("besoinId") REFERENCES "besoins" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "activites_auteurId_fkey" FOREIGN KEY ("auteurId") REFERENCES "utilisateurs" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "taches" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "titre" TEXT NOT NULL,
    "description" TEXT,
    "echeanceLe" DATETIME NOT NULL,
    "statut" TEXT NOT NULL DEFAULT 'A_FAIRE',
    "priorite" TEXT NOT NULL DEFAULT 'NORMALE',
    "termineeLe" DATETIME,
    "contactId" TEXT,
    "compteId" TEXT,
    "besoinId" TEXT,
    "assigneAId" TEXT,
    "creeLe" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" DATETIME NOT NULL,
    CONSTRAINT "taches_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "contacts" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "taches_compteId_fkey" FOREIGN KEY ("compteId") REFERENCES "comptes" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "taches_besoinId_fkey" FOREIGN KEY ("besoinId") REFERENCES "besoins" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "taches_assigneAId_fkey" FOREIGN KEY ("assigneAId") REFERENCES "utilisateurs" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "besoins_statut_idx" ON "besoins"("statut");

-- CreateIndex
CREATE INDEX "besoins_compteId_idx" ON "besoins"("compteId");

-- CreateIndex
CREATE INDEX "besoins_proprietaireId_idx" ON "besoins"("proprietaireId");

-- CreateIndex
CREATE INDEX "activites_dateActivite_idx" ON "activites"("dateActivite");

-- CreateIndex
CREATE INDEX "activites_contactId_idx" ON "activites"("contactId");

-- CreateIndex
CREATE INDEX "activites_compteId_idx" ON "activites"("compteId");

-- CreateIndex
CREATE INDEX "activites_besoinId_idx" ON "activites"("besoinId");

-- CreateIndex
CREATE INDEX "taches_statut_echeanceLe_idx" ON "taches"("statut", "echeanceLe");

-- CreateIndex
CREATE INDEX "taches_contactId_idx" ON "taches"("contactId");

-- CreateIndex
CREATE INDEX "taches_compteId_idx" ON "taches"("compteId");

-- CreateIndex
CREATE INDEX "taches_besoinId_idx" ON "taches"("besoinId");
