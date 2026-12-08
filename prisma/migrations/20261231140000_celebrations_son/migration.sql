-- Lot K (décision de Louis du 08/12/2026) : le son des célébrations.
-- Additive seulement (règle des migrations) : une préférence et une table.

-- Le son est COUPÉ PAR DÉFAUT pour tout le monde : chacun l'allume dans « Mon profil ».
ALTER TABLE "utilisateurs" ADD COLUMN "sonAnimations" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "sons_animations" (
    "id" TEXT NOT NULL,
    "evenement" TEXT NOT NULL,
    "titre" TEXT,
    "nomFichier" TEXT NOT NULL,
    "typeMime" TEXT NOT NULL,
    "tailleOctets" INTEGER NOT NULL,
    "dureeMs" INTEGER NOT NULL,
    "contenu" BYTEA NOT NULL,
    "deposeParId" TEXT,
    "retireLe" TIMESTAMP(3),
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sons_animations_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "sons_animations_evenement_idx" ON "sons_animations"("evenement");

ALTER TABLE "sons_animations" ADD CONSTRAINT "sons_animations_deposeParId_fkey" FOREIGN KEY ("deposeParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
