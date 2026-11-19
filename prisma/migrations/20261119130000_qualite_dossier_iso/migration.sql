-- =============================================================================
--  Lot « Qualité ISO 9001 », sous-lot Q5 — dossier ISO 9001
-- =============================================================================
--  ADDITIVE : la liste des pièces du dossier qui vivent hors du CRM.
-- =============================================================================

-- CreateTable
CREATE TABLE "pieces_dossier_iso" (
    "id" TEXT NOT NULL,
    "exigence" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "emplacement" TEXT NOT NULL,
    "revisionLe" TIMESTAMP(3),
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    "modifieParId" TEXT,
    "archiveLe" TIMESTAMP(3),
    "archiveParId" TEXT,

    CONSTRAINT "pieces_dossier_iso_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "pieces_dossier_iso_archiveLe_idx" ON "pieces_dossier_iso"("archiveLe");

-- AddForeignKey
ALTER TABLE "pieces_dossier_iso" ADD CONSTRAINT "pieces_dossier_iso_modifieParId_fkey" FOREIGN KEY ("modifieParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pieces_dossier_iso" ADD CONSTRAINT "pieces_dossier_iso_archiveParId_fkey" FOREIGN KEY ("archiveParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

