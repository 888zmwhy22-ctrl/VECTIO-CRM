-- =============================================================================
--  Références de candidats : la prise de référence (21/12/2026)
-- =============================================================================
--  Une fiche LÉGÈRE par référence donnée par un candidat. ADDITIVE : une table
--  ajoutée, rien de retiré ni de modifié.
-- =============================================================================

-- CreateTable
CREATE TABLE "references_candidats" (
    "id" TEXT NOT NULL,
    "candidatId" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "relation" TEXT,
    "telephone" TEXT,
    "email" TEXT,
    "statut" TEXT NOT NULL DEFAULT 'A_PRENDRE',
    "note" TEXT,
    "accordReference" TEXT NOT NULL DEFAULT 'A_DEMANDER',
    "accordReferenceLe" TIMESTAMP(3),
    "prisParId" TEXT,
    "prisLe" TIMESTAMP(3),
    "contactId" TEXT,
    "creeParId" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    "archiveLe" TIMESTAMP(3),
    "supprimeLe" TIMESTAMP(3),
    "archiveParId" TEXT,

    CONSTRAINT "references_candidats_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "references_candidats_candidatId_idx" ON "references_candidats"("candidatId");

-- CreateIndex
CREATE INDEX "references_candidats_statut_idx" ON "references_candidats"("statut");

-- CreateIndex
CREATE INDEX "references_candidats_contactId_idx" ON "references_candidats"("contactId");

-- CreateIndex
CREATE INDEX "references_candidats_archiveLe_idx" ON "references_candidats"("archiveLe");

-- AddForeignKey
ALTER TABLE "references_candidats" ADD CONSTRAINT "references_candidats_candidatId_fkey" FOREIGN KEY ("candidatId") REFERENCES "candidats"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "references_candidats" ADD CONSTRAINT "references_candidats_prisParId_fkey" FOREIGN KEY ("prisParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "references_candidats" ADD CONSTRAINT "references_candidats_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "contacts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "references_candidats" ADD CONSTRAINT "references_candidats_creeParId_fkey" FOREIGN KEY ("creeParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "references_candidats" ADD CONSTRAINT "references_candidats_archiveParId_fkey" FOREIGN KEY ("archiveParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

