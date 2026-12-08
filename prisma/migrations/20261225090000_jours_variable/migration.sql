-- Variable (décision de Louis du 08/12/2026) : les jours retenus pour le
-- variable, corrigés à la main avant de valider un mois. Sans ligne, les jours
-- se calculent (CRA, factures, sinon jours théoriques de la mission).
-- Additive : une table nouvelle, aucune donnée existante ne change.

CREATE TABLE "jours_variable" (
    "id" TEXT NOT NULL,
    "missionId" TEXT NOT NULL,
    "mois" TEXT NOT NULL,
    "joursCentiemes" INTEGER,
    "saisiParId" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "jours_variable_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "jours_variable_missionId_mois_key" ON "jours_variable"("missionId", "mois");

ALTER TABLE "jours_variable" ADD CONSTRAINT "jours_variable_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "missions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "jours_variable" ADD CONSTRAINT "jours_variable_saisiParId_fkey" FOREIGN KEY ("saisiParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
