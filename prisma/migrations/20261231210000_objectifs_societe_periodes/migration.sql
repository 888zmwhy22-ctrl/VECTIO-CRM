-- L'objectif d'une société tapé en vue Semaine, Trimestre ou Année
-- (décision de Louis du 10/12/2026). Additive : une table de plus, rien ne
-- change dans `objectifs_societes` (le mois).
CREATE TABLE "objectifs_societes_periodes" (
    "id" TEXT NOT NULL,
    "societeCode" TEXT NOT NULL,
    "periodicite" TEXT NOT NULL,
    "debutPeriode" TEXT NOT NULL,
    "indicateur" TEXT NOT NULL,
    "valeur" BIGINT,
    "fixeParId" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "objectifs_societes_periodes_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "objectifs_societes_periodes_societeCode_periodicite_debutPe_key"
    ON "objectifs_societes_periodes"("societeCode", "periodicite", "debutPeriode", "indicateur");

ALTER TABLE "objectifs_societes_periodes" ADD CONSTRAINT "objectifs_societes_periodes_societeCode_fkey"
    FOREIGN KEY ("societeCode") REFERENCES "societes"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "objectifs_societes_periodes" ADD CONSTRAINT "objectifs_societes_periodes_fixeParId_fkey"
    FOREIGN KEY ("fixeParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
