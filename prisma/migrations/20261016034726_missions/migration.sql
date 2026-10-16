-- AlterTable
ALTER TABLE "documents" ADD COLUMN     "missionId" TEXT;

-- CreateTable
CREATE TABLE "missions" (
    "id" TEXT NOT NULL,
    "candidatId" TEXT NOT NULL,
    "compteId" TEXT NOT NULL,
    "contactId" TEXT,
    "besoinId" TEXT NOT NULL,
    "positionnementId" TEXT,
    "entite" TEXT NOT NULL DEFAULT 'mistral',
    "agenceId" TEXT,
    "proprietaireId" TEXT,
    "tjmVendu" INTEGER NOT NULL,
    "coutJournalier" INTEGER,
    "demarragePrevuLe" TIMESTAMP(3) NOT NULL,
    "demarrageReelLe" TIMESTAMP(3),
    "finPrevueLe" TIMESTAMP(3),
    "finReelleLe" TIMESTAMP(3),
    "statut" TEXT NOT NULL DEFAULT 'A_DEMARRER',
    "motifAnnulation" TEXT,
    "motifFin" TEXT,
    "commentaireFin" TEXT,
    "notes" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    "archiveLe" TIMESTAMP(3),
    "archiveParId" TEXT,

    CONSTRAINT "missions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "renouvellements" (
    "id" TEXT NOT NULL,
    "missionId" TEXT NOT NULL,
    "prendEffetLe" TIMESTAMP(3) NOT NULL,
    "finPrevueLe" TIMESTAMP(3) NOT NULL,
    "tjmVendu" INTEGER,
    "coutJournalier" INTEGER,
    "signeLe" TIMESTAMP(3),
    "notes" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    "archiveLe" TIMESTAMP(3),
    "archiveParId" TEXT,

    CONSTRAINT "renouvellements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "missions_positionnementId_key" ON "missions"("positionnementId");

-- CreateIndex
CREATE INDEX "missions_statut_idx" ON "missions"("statut");

-- CreateIndex
CREATE INDEX "missions_candidatId_idx" ON "missions"("candidatId");

-- CreateIndex
CREATE INDEX "missions_compteId_idx" ON "missions"("compteId");

-- CreateIndex
CREATE INDEX "missions_proprietaireId_idx" ON "missions"("proprietaireId");

-- CreateIndex
CREATE INDEX "missions_agenceId_idx" ON "missions"("agenceId");

-- CreateIndex
CREATE INDEX "missions_finPrevueLe_idx" ON "missions"("finPrevueLe");

-- CreateIndex
CREATE INDEX "missions_archiveLe_idx" ON "missions"("archiveLe");

-- CreateIndex
CREATE INDEX "renouvellements_missionId_idx" ON "renouvellements"("missionId");

-- CreateIndex
CREATE INDEX "renouvellements_archiveLe_idx" ON "renouvellements"("archiveLe");

-- CreateIndex
CREATE INDEX "documents_missionId_idx" ON "documents"("missionId");

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "missions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "missions" ADD CONSTRAINT "missions_candidatId_fkey" FOREIGN KEY ("candidatId") REFERENCES "candidats"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "missions" ADD CONSTRAINT "missions_compteId_fkey" FOREIGN KEY ("compteId") REFERENCES "comptes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "missions" ADD CONSTRAINT "missions_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "contacts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "missions" ADD CONSTRAINT "missions_besoinId_fkey" FOREIGN KEY ("besoinId") REFERENCES "besoins"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "missions" ADD CONSTRAINT "missions_positionnementId_fkey" FOREIGN KEY ("positionnementId") REFERENCES "positionnements"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "missions" ADD CONSTRAINT "missions_agenceId_fkey" FOREIGN KEY ("agenceId") REFERENCES "agences"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "missions" ADD CONSTRAINT "missions_proprietaireId_fkey" FOREIGN KEY ("proprietaireId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "missions" ADD CONSTRAINT "missions_archiveParId_fkey" FOREIGN KEY ("archiveParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "renouvellements" ADD CONSTRAINT "renouvellements_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "missions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "renouvellements" ADD CONSTRAINT "renouvellements_archiveParId_fkey" FOREIGN KEY ("archiveParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
