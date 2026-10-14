-- CreateTable
CREATE TABLE "journal_modifications" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "evenementId" TEXT NOT NULL,
    "objet" TEXT NOT NULL,
    "objetId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "champ" TEXT,
    "ancienneValeur" TEXT,
    "nouvelleValeur" TEXT,
    "origine" TEXT NOT NULL DEFAULT 'INTERFACE',
    "auteurId" TEXT,
    "creeLe" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "journal_modifications_auteurId_fkey" FOREIGN KEY ("auteurId") REFERENCES "utilisateurs" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "journal_modifications_objet_objetId_creeLe_idx" ON "journal_modifications"("objet", "objetId", "creeLe");

-- CreateIndex
CREATE INDEX "journal_modifications_evenementId_idx" ON "journal_modifications"("evenementId");

-- CreateIndex
CREATE INDEX "journal_modifications_auteurId_idx" ON "journal_modifications"("auteurId");
