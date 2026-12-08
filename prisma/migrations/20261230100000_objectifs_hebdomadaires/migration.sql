-- Lot C (décision de Louis du 08/12/2026) : les objectifs de la semaine
-- reviennent, en nombre entier, indépendants du mois. Migration additive.
CREATE TABLE "objectifs_hebdomadaires" (
    "id" TEXT NOT NULL,
    "objectifId" TEXT NOT NULL,
    "semaine" TEXT NOT NULL,
    "valeur" BIGINT,
    "prospectsSeulement" BOOLEAN NOT NULL DEFAULT false,
    "fixeParId" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "objectifs_hebdomadaires_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "objectifs_hebdomadaires_objectifId_semaine_key" ON "objectifs_hebdomadaires"("objectifId", "semaine");

ALTER TABLE "objectifs_hebdomadaires" ADD CONSTRAINT "objectifs_hebdomadaires_objectifId_fkey" FOREIGN KEY ("objectifId") REFERENCES "objectifs_annuels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "objectifs_hebdomadaires" ADD CONSTRAINT "objectifs_hebdomadaires_fixeParId_fkey" FOREIGN KEY ("fixeParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
