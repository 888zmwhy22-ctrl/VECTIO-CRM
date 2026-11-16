-- =============================================================================
--  Lot « Variable » · étape 4 — Coûts des consultants saisis à la main
-- =============================================================================
--  Faute de paie synchronisée, le coût employeur d'un mois se saisit. La marge
--  réelle lit la paie d'abord, puis ceci. Journalisé et réservé comme le
--  salaire (règle 19).
-- =============================================================================

CREATE TABLE "couts_saisis" (
    "id" TEXT NOT NULL,
    "candidatId" TEXT NOT NULL,
    "mois" TEXT NOT NULL,
    "coutCentimes" INTEGER NOT NULL,
    "saisiParId" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "couts_saisis_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "couts_saisis_candidatId_mois_key" ON "couts_saisis"("candidatId", "mois");

ALTER TABLE "couts_saisis" ADD CONSTRAINT "couts_saisis_candidatId_fkey" FOREIGN KEY ("candidatId") REFERENCES "candidats"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "couts_saisis" ADD CONSTRAINT "couts_saisis_saisiParId_fkey" FOREIGN KEY ("saisiParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
