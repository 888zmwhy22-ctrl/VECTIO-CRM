-- OBJECTIFS EN CASCADE (décision de Louis du 09/12/2026).
-- Additive seulement : les objectifs existants gardent leur valeur, qui reste
-- l'objectif du PÉRIMÈTRE ; la part perso, vide, est proposée par le CRM
-- (le reste non réparti) — exactement le calcul d'avant.

ALTER TABLE "objectifs_mensuels" ADD COLUMN "partPerso" BIGINT;
ALTER TABLE "objectifs_mensuels" ADD COLUMN "partPersoFixeeParId" TEXT;
ALTER TABLE "objectifs_mensuels" ADD CONSTRAINT "objectifs_mensuels_partPersoFixeeParId_fkey"
  FOREIGN KEY ("partPersoFixeeParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "objectifs_hebdomadaires" ADD COLUMN "partPerso" BIGINT;
ALTER TABLE "objectifs_hebdomadaires" ADD COLUMN "partPersoFixeeParId" TEXT;
ALTER TABLE "objectifs_hebdomadaires" ADD CONSTRAINT "objectifs_hebdomadaires_partPersoFixeeParId_fkey"
  FOREIGN KEY ("partPersoFixeeParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "objectifs_societes" (
    "id" TEXT NOT NULL,
    "societeCode" TEXT NOT NULL,
    "annee" INTEGER NOT NULL,
    "mois" INTEGER NOT NULL,
    "indicateur" TEXT NOT NULL,
    "valeur" BIGINT,
    "fixeParId" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "objectifs_societes_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "objectifs_societes_societeCode_annee_mois_indicateur_key"
  ON "objectifs_societes"("societeCode", "annee", "mois", "indicateur");
ALTER TABLE "objectifs_societes" ADD CONSTRAINT "objectifs_societes_societeCode_fkey"
  FOREIGN KEY ("societeCode") REFERENCES "societes"("code") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "objectifs_societes" ADD CONSTRAINT "objectifs_societes_fixeParId_fkey"
  FOREIGN KEY ("fixeParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "taux_entonnoir" (
    "id" TEXT NOT NULL,
    "societeCode" TEXT NOT NULL,
    "transition" TEXT NOT NULL,
    "pourMille" INTEGER,
    "fixeParId" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "taux_entonnoir_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "taux_entonnoir_societeCode_transition_key" ON "taux_entonnoir"("societeCode", "transition");
ALTER TABLE "taux_entonnoir" ADD CONSTRAINT "taux_entonnoir_societeCode_fkey"
  FOREIGN KEY ("societeCode") REFERENCES "societes"("code") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "taux_entonnoir" ADD CONSTRAINT "taux_entonnoir_fixeParId_fkey"
  FOREIGN KEY ("fixeParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
