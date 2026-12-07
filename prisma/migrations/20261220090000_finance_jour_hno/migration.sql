-- Lot « Finance au jour et HNO » : majorations d'heures non ouvrées, lignes
-- HNO du CRA, astreintes planifiées, heures par jour. Purement additive.

ALTER TABLE "missions" ADD COLUMN "uniteAstreinte" TEXT NOT NULL DEFAULT 'SEMAINE';
ALTER TABLE "missions" ADD COLUMN "astreintesPlanifiees" INTEGER;

ALTER TABLE "parametres_financiers" ADD COLUMN "heuresParJourCentiemes" INTEGER NOT NULL DEFAULT 700;

CREATE TABLE "majorations_hno" (
    "id" TEXT NOT NULL,
    "missionId" TEXT NOT NULL,
    "cote" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'AUCUNE',
    "valeur" INTEGER NOT NULL DEFAULT 0,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "majorations_hno_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "majorations_hno_missionId_cote_type_key" ON "majorations_hno"("missionId", "cote", "type");
ALTER TABLE "majorations_hno" ADD CONSTRAINT "majorations_hno_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "missions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "hno_cra" (
    "id" TEXT NOT NULL,
    "craId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "quantiteCentiemes" INTEGER NOT NULL DEFAULT 0,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "hno_cra_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "hno_cra_craId_type_key" ON "hno_cra"("craId", "type");
ALTER TABLE "hno_cra" ADD CONSTRAINT "hno_cra_craId_fkey" FOREIGN KEY ("craId") REFERENCES "cra_mensuels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
