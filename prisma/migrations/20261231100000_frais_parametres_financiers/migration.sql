-- Lot F (décision de Louis du 08/12/2026) : les frais ajoutés aux paramètres
-- financiers (logiciel, visite médicale…), chacun avec sa périodicité. Une
-- table de plus ; rien n'est retiré ni modifié (migration additive).
CREATE TABLE "frais_parametres_financiers" (
    "id" TEXT NOT NULL,
    "parametresId" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "montantCentimes" INTEGER NOT NULL,
    "periodicite" TEXT NOT NULL,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "retireLe" TIMESTAMP(3),
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "frais_parametres_financiers_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "frais_parametres_financiers_parametresId_idx" ON "frais_parametres_financiers"("parametresId");

ALTER TABLE "frais_parametres_financiers" ADD CONSTRAINT "frais_parametres_financiers_parametresId_fkey" FOREIGN KEY ("parametresId") REFERENCES "parametres_financiers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
