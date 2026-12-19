-- =============================================================================
--  Référents de région (19/12/2026, retours de Sophie)
-- =============================================================================
--  Une INFORMATION sur le prospect, jamais un accès. ADDITIVE : une table
--  ajoutée, rien de retiré ni de modifié.
-- =============================================================================

CREATE TABLE "referents_regions" (
    "id" TEXT NOT NULL,
    "region" TEXT NOT NULL,
    "utilisateurId" TEXT NOT NULL,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "retireLe" TIMESTAMP(3),

    CONSTRAINT "referents_regions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "referents_regions_region_utilisateurId_key" ON "referents_regions"("region", "utilisateurId");
CREATE INDEX "referents_regions_utilisateurId_idx" ON "referents_regions"("utilisateurId");

ALTER TABLE "referents_regions" ADD CONSTRAINT "referents_regions_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "utilisateurs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
