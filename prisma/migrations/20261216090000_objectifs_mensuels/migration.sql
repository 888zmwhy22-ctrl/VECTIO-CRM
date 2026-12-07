-- Lot 16 — Un objectif est un nombre entier par mois (décision de Louis du 07/12/2026).
-- Une ligne par objectif annuel et par mois ; l'ancien rythme reste lisible, et
-- l'écran « Objectifs en mois entiers » y recopie ses arrondis, journalisés.
CREATE TABLE "objectifs_mensuels" (
    "id" TEXT NOT NULL,
    "objectifId" TEXT NOT NULL,
    "mois" INTEGER NOT NULL,
    "valeur" BIGINT,
    "prospectsSeulement" BOOLEAN NOT NULL DEFAULT false,
    "origine" TEXT NOT NULL DEFAULT 'SAISIE',
    "fixeParId" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "objectifs_mensuels_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "objectifs_mensuels_objectifId_mois_key" ON "objectifs_mensuels"("objectifId", "mois");
ALTER TABLE "objectifs_mensuels" ADD CONSTRAINT "objectifs_mensuels_objectifId_fkey" FOREIGN KEY ("objectifId") REFERENCES "objectifs_annuels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "objectifs_mensuels" ADD CONSTRAINT "objectifs_mensuels_fixeParId_fkey" FOREIGN KEY ("fixeParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "objectifs_mensuels" ADD CONSTRAINT "objectifs_mensuels_mois_check" CHECK ("mois" BETWEEN 1 AND 12);
