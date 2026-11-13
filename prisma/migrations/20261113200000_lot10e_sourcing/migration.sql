-- Lot 10e — Sourcing éclair : information RGPD du candidat sourcé (article 14)
-- et modèle de l'email d'information. Aucune donnée existante n'est réécrite :
-- les trois colonnes naissent vides, et seul le sourcing éclair pose une échéance.

-- AlterTable
ALTER TABLE "candidats" ADD COLUMN     "informationRgpdAvantLe" TIMESTAMP(3),
ADD COLUMN     "informationRgpdEnvoyeeA" TEXT,
ADD COLUMN     "informationRgpdEnvoyeeLe" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "modele_information_rgpd" (
    "id" TEXT NOT NULL DEFAULT 'GENERAL',
    "objet" TEXT NOT NULL,
    "corps" TEXT NOT NULL,
    "contactRgpd" TEXT,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    "modifieParId" TEXT,

    CONSTRAINT "modele_information_rgpd_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "modele_information_rgpd" ADD CONSTRAINT "modele_information_rgpd_modifieParId_fkey" FOREIGN KEY ("modifieParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

