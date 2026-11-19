-- =============================================================================
--  Lot « Qualité ISO 9001 », sous-lot Q1 — registre des réclamations (18/11/2026)
-- =============================================================================
--  ADDITIVE :
--    - deux tables, `reclamations` et `actions_qualite` ;
--    - deux permissions nouvelles : « déclarer » sur les sept habilitations
--      livrées (la norme attend que chacun puisse signaler), « traiter » sur
--      celles qui pilotent (COSMIC FOUNDER, Founder, Directeur, Responsable).
--      Une habilitation composée depuis l'écran ne reçoit rien : c'est à
--      Louis d'y cocher la case.
-- =============================================================================

-- CreateTable
CREATE TABLE "reclamations" (
    "id" TEXT NOT NULL,
    "numero" SERIAL NOT NULL,
    "type" TEXT NOT NULL,
    "origine" TEXT NOT NULL,
    "gravite" TEXT NOT NULL,
    "titre" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "constateeLe" TIMESTAMP(3) NOT NULL,
    "compteId" TEXT,
    "missionId" TEXT,
    "candidatId" TEXT,
    "declareeParId" TEXT,
    "piloteId" TEXT,
    "cause" TEXT,
    "analyseeLe" TIMESTAMP(3),
    "statut" TEXT NOT NULL DEFAULT 'OUVERTE',
    "motifSansSuite" TEXT,
    "clotureLe" TIMESTAMP(3),
    "clotureParId" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    "archiveLe" TIMESTAMP(3),
    "archiveParId" TEXT,

    CONSTRAINT "reclamations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "actions_qualite" (
    "id" TEXT NOT NULL,
    "reclamationId" TEXT NOT NULL,
    "nature" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "responsableId" TEXT,
    "echeanceLe" TIMESTAMP(3) NOT NULL,
    "realiseeLe" TIMESTAMP(3),
    "efficaciteVerifieeLe" TIMESTAMP(3),
    "efficaciteVerifieeParId" TEXT,
    "efficace" BOOLEAN,
    "commentaireVerification" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    "archiveLe" TIMESTAMP(3),
    "archiveParId" TEXT,

    CONSTRAINT "actions_qualite_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "reclamations_numero_key" ON "reclamations"("numero");

-- CreateIndex
CREATE INDEX "reclamations_statut_idx" ON "reclamations"("statut");

-- CreateIndex
CREATE INDEX "reclamations_compteId_idx" ON "reclamations"("compteId");

-- CreateIndex
CREATE INDEX "reclamations_missionId_idx" ON "reclamations"("missionId");

-- CreateIndex
CREATE INDEX "reclamations_candidatId_idx" ON "reclamations"("candidatId");

-- CreateIndex
CREATE INDEX "reclamations_piloteId_idx" ON "reclamations"("piloteId");

-- CreateIndex
CREATE INDEX "reclamations_constateeLe_idx" ON "reclamations"("constateeLe");

-- CreateIndex
CREATE INDEX "reclamations_archiveLe_idx" ON "reclamations"("archiveLe");

-- CreateIndex
CREATE INDEX "actions_qualite_reclamationId_idx" ON "actions_qualite"("reclamationId");

-- CreateIndex
CREATE INDEX "actions_qualite_responsableId_idx" ON "actions_qualite"("responsableId");

-- CreateIndex
CREATE INDEX "actions_qualite_echeanceLe_idx" ON "actions_qualite"("echeanceLe");

-- CreateIndex
CREATE INDEX "actions_qualite_archiveLe_idx" ON "actions_qualite"("archiveLe");

-- AddForeignKey
ALTER TABLE "reclamations" ADD CONSTRAINT "reclamations_compteId_fkey" FOREIGN KEY ("compteId") REFERENCES "comptes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reclamations" ADD CONSTRAINT "reclamations_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "missions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reclamations" ADD CONSTRAINT "reclamations_candidatId_fkey" FOREIGN KEY ("candidatId") REFERENCES "candidats"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reclamations" ADD CONSTRAINT "reclamations_declareeParId_fkey" FOREIGN KEY ("declareeParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reclamations" ADD CONSTRAINT "reclamations_piloteId_fkey" FOREIGN KEY ("piloteId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reclamations" ADD CONSTRAINT "reclamations_clotureParId_fkey" FOREIGN KEY ("clotureParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reclamations" ADD CONSTRAINT "reclamations_archiveParId_fkey" FOREIGN KEY ("archiveParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "actions_qualite" ADD CONSTRAINT "actions_qualite_reclamationId_fkey" FOREIGN KEY ("reclamationId") REFERENCES "reclamations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "actions_qualite" ADD CONSTRAINT "actions_qualite_responsableId_fkey" FOREIGN KEY ("responsableId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "actions_qualite" ADD CONSTRAINT "actions_qualite_efficaciteVerifieeParId_fkey" FOREIGN KEY ("efficaciteVerifieeParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "actions_qualite" ADD CONSTRAINT "actions_qualite_archiveParId_fkey" FOREIGN KEY ("archiveParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- RenameIndex
ALTER INDEX "challenge_classements_figes_details_classementId_indicateu_key" RENAME TO "challenge_classements_figes_details_classementId_indicateur_key";


INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_qd_' || md5(h."id"), h."id", 'QUALITE_DECLARER'
FROM "habilitations" h
WHERE h."code" IN ('COSMIC_FOUNDER', 'FOUNDER', 'DIRECTEUR', 'RESPONSABLE', 'MANAGER', 'RECRUTEUR', 'ALTERNANT')
ON CONFLICT ("habilitationId", "permission") DO NOTHING;

INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_qt_' || md5(h."id"), h."id", 'QUALITE_TRAITER'
FROM "habilitations" h
WHERE h."code" IN ('COSMIC_FOUNDER', 'FOUNDER', 'DIRECTEUR', 'RESPONSABLE')
ON CONFLICT ("habilitationId", "permission") DO NOTHING;
