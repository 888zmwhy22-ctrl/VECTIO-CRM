-- =============================================================================
--  Lot I6 — Conservation et effacement des contacts (26/11/2026)
-- =============================================================================
--  ADDITIVE, ET RIEN D'AUTRE : des colonnes et des tables, aucune donnée
--  recopiée ni effacée.
--    - `contacts` : la prolongation motivée et l'anonymisation ;
--    - `missions.annuleeLe` : le délai d'un contact client repart de la fin
--      de sa mission, annulation comprise (vide pour une annulation plus
--      ancienne : la dernière modification de la fiche en tient lieu) ;
--    - `oppositions_demarchage` : la liste d'opposition en empreintes HMAC,
--      qui survit à l'effacement (règle 4) ;
--    - `parametres_rgpd` : la durée de conservation des contacts, réglable.
-- =============================================================================
-- AlterTable
ALTER TABLE "contacts" ADD COLUMN     "anonymiseLe" TIMESTAMP(3),
ADD COLUMN     "anonymiseParId" TEXT,
ADD COLUMN     "conservationJusquau" TIMESTAMP(3),
ADD COLUMN     "conservationMotif" TEXT;

-- AlterTable
ALTER TABLE "missions" ADD COLUMN     "annuleeLe" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "oppositions_demarchage" (
    "id" TEXT NOT NULL,
    "nature" TEXT NOT NULL,
    "empreinte" TEXT NOT NULL,
    "cleId" TEXT NOT NULL,
    "contactId" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "oppositions_demarchage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "parametres_rgpd" (
    "id" TEXT NOT NULL DEFAULT 'GENERAL',
    "dureeConservationContactsMois" INTEGER NOT NULL DEFAULT 36,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    "modifieParId" TEXT,

    CONSTRAINT "parametres_rgpd_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "oppositions_demarchage_empreinte_key" ON "oppositions_demarchage"("empreinte");

-- CreateIndex
CREATE INDEX "oppositions_demarchage_cleId_idx" ON "oppositions_demarchage"("cleId");

-- CreateIndex
CREATE INDEX "oppositions_demarchage_contactId_idx" ON "oppositions_demarchage"("contactId");

-- CreateIndex
CREATE INDEX "contacts_anonymiseLe_idx" ON "contacts"("anonymiseLe");

-- AddForeignKey
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_anonymiseParId_fkey" FOREIGN KEY ("anonymiseParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "oppositions_demarchage" ADD CONSTRAINT "oppositions_demarchage_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "contacts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parametres_rgpd" ADD CONSTRAINT "parametres_rgpd_modifieParId_fkey" FOREIGN KEY ("modifieParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

