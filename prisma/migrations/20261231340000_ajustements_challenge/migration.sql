-- =============================================================================
--  Bonus / malus manuel de challenge (18/12/2026, décision de Louis)
-- =============================================================================
--  Des points ajoutés ou retirés à la main à un participant, avec un motif.
--  ADDITIVE : une table nouvelle, rien de modifié ni de retiré.
-- =============================================================================

CREATE TABLE "ajustements_challenge" (
    "id" TEXT NOT NULL,
    "challengeId" TEXT NOT NULL,
    "utilisateurId" TEXT NOT NULL,
    "points" INTEGER NOT NULL,
    "motif" TEXT NOT NULL,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "creeParId" TEXT,
    "archiveLe" TIMESTAMP(3),
    "archiveParId" TEXT,
    CONSTRAINT "ajustements_challenge_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ajustements_challenge_challengeId_archiveLe_idx" ON "ajustements_challenge"("challengeId", "archiveLe");

ALTER TABLE "ajustements_challenge" ADD CONSTRAINT "ajustements_challenge_challengeId_fkey" FOREIGN KEY ("challengeId") REFERENCES "challenges"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ajustements_challenge" ADD CONSTRAINT "ajustements_challenge_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "utilisateurs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ajustements_challenge" ADD CONSTRAINT "ajustements_challenge_creeParId_fkey" FOREIGN KEY ("creeParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ajustements_challenge" ADD CONSTRAINT "ajustements_challenge_archiveParId_fkey" FOREIGN KEY ("archiveParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
