-- =============================================================================
--  Réservation territoriale par département (21/12/2026, lot « Territoires »,
--  partie B). ADDITIVE : une table ajoutée, rien de retiré ni de modifié.
-- =============================================================================

CREATE TABLE "reservations_territoire" (
    "id" TEXT NOT NULL,
    "societeCode" TEXT NOT NULL,
    "departement" TEXT NOT NULL,
    "utilisateurId" TEXT NOT NULL,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "retireLe" TIMESTAMP(3),

    CONSTRAINT "reservations_territoire_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "reservations_territoire_societeCode_departement_idx" ON "reservations_territoire"("societeCode", "departement");
CREATE INDEX "reservations_territoire_utilisateurId_idx" ON "reservations_territoire"("utilisateurId");

-- UN SEUL RÉSERVATAIRE ACTIF par (société, département) : la base le garantit.
CREATE UNIQUE INDEX "reservations_territoire_actif_unique" ON "reservations_territoire"("societeCode", "departement") WHERE "retireLe" IS NULL;

ALTER TABLE "reservations_territoire" ADD CONSTRAINT "reservations_territoire_societeCode_fkey" FOREIGN KEY ("societeCode") REFERENCES "societes"("code") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reservations_territoire" ADD CONSTRAINT "reservations_territoire_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "utilisateurs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
