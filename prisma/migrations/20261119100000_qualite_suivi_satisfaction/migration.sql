-- =============================================================================
--  Lot « Qualité ISO 9001 », sous-lot Q2 — suivi de mission et satisfaction
-- =============================================================================
--  ADDITIVE :
--    - `parametres_qualite` (une ligne, les rythmes), `points_suivi`,
--      `enquetes_satisfaction` ;
--    - la permission « piloter la qualité » sur les habilitations de
--      direction livrées (COSMIC FOUNDER, Founder, Directeur).
-- =============================================================================

-- CreateTable
CREATE TABLE "parametres_qualite" (
    "id" TEXT NOT NULL DEFAULT 'GENERAL',
    "premierPointSuiviJours" INTEGER NOT NULL DEFAULT 30,
    "periodicitePointConsultantJours" INTEGER NOT NULL DEFAULT 90,
    "periodicitePointClientJours" INTEGER NOT NULL DEFAULT 90,
    "periodiciteEnqueteMois" INTEGER NOT NULL DEFAULT 6,
    "seuilNoteReclamation" INTEGER NOT NULL DEFAULT 2,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    "modifieParId" TEXT,

    CONSTRAINT "parametres_qualite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "points_suivi" (
    "id" TEXT NOT NULL,
    "candidatId" TEXT NOT NULL,
    "missionId" TEXT,
    "avecQui" TEXT NOT NULL,
    "contactId" TEXT,
    "faitLe" TIMESTAMP(3) NOT NULL,
    "meneParId" TEXT,
    "signal" TEXT NOT NULL,
    "compteRenduMission" TEXT,
    "compteRenduPersonne" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    "archiveLe" TIMESTAMP(3),
    "archiveParId" TEXT,

    CONSTRAINT "points_suivi_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "enquetes_satisfaction" (
    "id" TEXT NOT NULL,
    "missionId" TEXT NOT NULL,
    "contactId" TEXT,
    "motif" TEXT NOT NULL,
    "moyen" TEXT NOT NULL,
    "reponduLe" TIMESTAMP(3) NOT NULL,
    "note" INTEGER NOT NULL,
    "commentaire" TEXT,
    "saisieParId" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    "archiveLe" TIMESTAMP(3),
    "archiveParId" TEXT,

    CONSTRAINT "enquetes_satisfaction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "points_suivi_candidatId_idx" ON "points_suivi"("candidatId");

-- CreateIndex
CREATE INDEX "points_suivi_missionId_idx" ON "points_suivi"("missionId");

-- CreateIndex
CREATE INDEX "points_suivi_faitLe_idx" ON "points_suivi"("faitLe");

-- CreateIndex
CREATE INDEX "points_suivi_archiveLe_idx" ON "points_suivi"("archiveLe");

-- CreateIndex
CREATE INDEX "enquetes_satisfaction_missionId_idx" ON "enquetes_satisfaction"("missionId");

-- CreateIndex
CREATE INDEX "enquetes_satisfaction_reponduLe_idx" ON "enquetes_satisfaction"("reponduLe");

-- CreateIndex
CREATE INDEX "enquetes_satisfaction_archiveLe_idx" ON "enquetes_satisfaction"("archiveLe");

-- AddForeignKey
ALTER TABLE "parametres_qualite" ADD CONSTRAINT "parametres_qualite_modifieParId_fkey" FOREIGN KEY ("modifieParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "points_suivi" ADD CONSTRAINT "points_suivi_candidatId_fkey" FOREIGN KEY ("candidatId") REFERENCES "candidats"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "points_suivi" ADD CONSTRAINT "points_suivi_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "missions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "points_suivi" ADD CONSTRAINT "points_suivi_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "contacts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "points_suivi" ADD CONSTRAINT "points_suivi_meneParId_fkey" FOREIGN KEY ("meneParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "points_suivi" ADD CONSTRAINT "points_suivi_archiveParId_fkey" FOREIGN KEY ("archiveParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enquetes_satisfaction" ADD CONSTRAINT "enquetes_satisfaction_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "missions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enquetes_satisfaction" ADD CONSTRAINT "enquetes_satisfaction_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "contacts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enquetes_satisfaction" ADD CONSTRAINT "enquetes_satisfaction_saisieParId_fkey" FOREIGN KEY ("saisieParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enquetes_satisfaction" ADD CONSTRAINT "enquetes_satisfaction_archiveParId_fkey" FOREIGN KEY ("archiveParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;


INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_qp_' || md5(h."id"), h."id", 'QUALITE_PILOTER'
FROM "habilitations" h
WHERE h."code" IN ('COSMIC_FOUNDER', 'FOUNDER', 'DIRECTEUR')
ON CONFLICT ("habilitationId", "permission") DO NOTHING;
