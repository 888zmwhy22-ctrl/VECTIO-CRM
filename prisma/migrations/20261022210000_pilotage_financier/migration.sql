-- Les tables miroir du pilotage financier (lot 7).
--
-- Des COPIES de ce que Payfit et Qonto savent, pas des saisies : le CRM ne
-- ressaisit ni CRA ni facture, il les lit et les rapproche de ses missions
-- (principe 9 de docs/VISION.md). Rien ne s'y modifie à la main — sauf les
-- colonnes de rapprochement, qui sont les seules décisions du CRM.
--
-- Six tables, aucune modification de l'existant : la migration n'ajoute que
-- des CREATE TABLE et leurs contraintes. Elle est donc sans risque sur une
-- base déjà peuplée, et sans effet sur un seul chiffre existant.
--
-- `sourceExterneId` est UNIQUE partout : c'est la base qui rend une
-- resynchronisation idempotente, pas une promesse du code. Un tableau de bord
-- rempli de doublons ne se répare pas, il se vide.
--
-- Les montants sont des entiers de CENTIMES et les quantités des entiers de
-- CENTIÈMES (règle 27 d'AGENTS.md) : aucune colonne flottante, pour qu'un
-- total additionné mille fois ne dépende pas d'un arrondi binaire.
--
-- Les clés étrangères vers les données métier sont en RESTRICT : un
-- rapprochement ne doit pas disparaître en silence derrière une suppression.
-- Seul `npm run db:vider`, outil d'administration, les efface — dans l'ordre.

-- CreateTable
CREATE TABLE "cra_mensuels" (
    "id" TEXT NOT NULL,
    "candidatId" TEXT,
    "salarieExterneId" TEXT NOT NULL,
    "salarieExterneNom" TEXT,
    "mois" TEXT NOT NULL,
    "quantiteCentiemes" INTEGER NOT NULL,
    "unite" TEXT NOT NULL DEFAULT 'JOURS',
    "statut" TEXT NOT NULL DEFAULT 'SAISI',
    "sourceExterne" TEXT NOT NULL,
    "sourceExterneId" TEXT NOT NULL,
    "synchroniseLe" TIMESTAMP(3) NOT NULL,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cra_mensuels_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "couts_consultants" (
    "id" TEXT NOT NULL,
    "candidatId" TEXT,
    "salarieExterneId" TEXT NOT NULL,
    "salarieExterneNom" TEXT,
    "mois" TEXT NOT NULL,
    "coutCentimes" INTEGER NOT NULL,
    "sourceExterne" TEXT NOT NULL,
    "sourceExterneId" TEXT NOT NULL,
    "synchroniseLe" TIMESTAMP(3) NOT NULL,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "couts_consultants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "factures_clients" (
    "id" TEXT NOT NULL,
    "compteId" TEXT,
    "missionId" TEXT,
    "tiersExterneId" TEXT,
    "tiersExterneNom" TEXT,
    "numero" TEXT,
    "emiseLe" TIMESTAMP(3) NOT NULL,
    "echeanceLe" TIMESTAMP(3),
    "prestationDu" TIMESTAMP(3),
    "prestationAu" TIMESTAMP(3),
    "montantHtCentimes" INTEGER NOT NULL,
    "montantTvaCentimes" INTEGER NOT NULL DEFAULT 0,
    "montantTtcCentimes" INTEGER NOT NULL,
    "devise" TEXT NOT NULL DEFAULT 'EUR',
    "statut" TEXT NOT NULL DEFAULT 'A_PAYER',
    "payeeLe" TIMESTAMP(3),
    "montantPayeCentimes" INTEGER NOT NULL DEFAULT 0,
    "reference" TEXT,
    "sourceExterne" TEXT NOT NULL,
    "sourceExterneId" TEXT NOT NULL,
    "synchroniseLe" TIMESTAMP(3) NOT NULL,
    "absenteDepuisLe" TIMESTAMP(3),
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "factures_clients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lignes_factures_clients" (
    "id" TEXT NOT NULL,
    "factureId" TEXT NOT NULL,
    "missionId" TEXT,
    "rang" INTEGER NOT NULL,
    "intitule" TEXT NOT NULL,
    "description" TEXT,
    "quantiteCentiemes" INTEGER NOT NULL,
    "unite" TEXT,
    "prixUnitaireCentimes" INTEGER NOT NULL,
    "montantHtCentimes" INTEGER NOT NULL,
    "tauxTvaCentiemes" INTEGER,
    "sourceExterne" TEXT NOT NULL,
    "sourceExterneId" TEXT NOT NULL,
    "synchroniseLe" TIMESTAMP(3) NOT NULL,
    "absenteDepuisLe" TIMESTAMP(3),
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lignes_factures_clients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "paiements" (
    "id" TEXT NOT NULL,
    "factureId" TEXT,
    "factureExterneRef" TEXT,
    "recuLe" TIMESTAMP(3) NOT NULL,
    "montantCentimes" INTEGER NOT NULL,
    "libelle" TEXT,
    "sourceExterne" TEXT NOT NULL,
    "sourceExterneId" TEXT NOT NULL,
    "synchroniseLe" TIMESTAMP(3) NOT NULL,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "paiements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "synchros_financieres" (
    "id" TEXT NOT NULL,
    "sourceExterne" TEXT NOT NULL,
    "connecteur" TEXT NOT NULL,
    "objet" TEXT NOT NULL,
    "demandeParId" TEXT,
    "debutLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finLe" TIMESTAMP(3),
    "lignesLues" INTEGER NOT NULL DEFAULT 0,
    "lignesEcrites" INTEGER NOT NULL DEFAULT 0,
    "lignesInchangees" INTEGER NOT NULL DEFAULT 0,
    "lignesEcartees" INTEGER NOT NULL DEFAULT 0,
    "succes" BOOLEAN NOT NULL DEFAULT false,
    "message" TEXT,

    CONSTRAINT "synchros_financieres_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "cra_mensuels_sourceExterneId_key" ON "cra_mensuels"("sourceExterneId");

-- CreateIndex
CREATE INDEX "cra_mensuels_mois_idx" ON "cra_mensuels"("mois");

-- CreateIndex
CREATE INDEX "cra_mensuels_candidatId_idx" ON "cra_mensuels"("candidatId");

-- CreateIndex
CREATE UNIQUE INDEX "couts_consultants_sourceExterneId_key" ON "couts_consultants"("sourceExterneId");

-- CreateIndex
CREATE INDEX "couts_consultants_mois_idx" ON "couts_consultants"("mois");

-- CreateIndex
CREATE INDEX "couts_consultants_candidatId_idx" ON "couts_consultants"("candidatId");

-- CreateIndex
CREATE UNIQUE INDEX "factures_clients_sourceExterneId_key" ON "factures_clients"("sourceExterneId");

-- CreateIndex
CREATE INDEX "factures_clients_emiseLe_idx" ON "factures_clients"("emiseLe");

-- CreateIndex
CREATE INDEX "factures_clients_echeanceLe_idx" ON "factures_clients"("echeanceLe");

-- CreateIndex
CREATE INDEX "factures_clients_statut_idx" ON "factures_clients"("statut");

-- CreateIndex
CREATE INDEX "factures_clients_compteId_idx" ON "factures_clients"("compteId");

-- CreateIndex
CREATE INDEX "factures_clients_missionId_idx" ON "factures_clients"("missionId");

-- CreateIndex
CREATE UNIQUE INDEX "lignes_factures_clients_sourceExterneId_key" ON "lignes_factures_clients"("sourceExterneId");

-- CreateIndex
CREATE INDEX "lignes_factures_clients_factureId_idx" ON "lignes_factures_clients"("factureId");

-- CreateIndex
CREATE INDEX "lignes_factures_clients_missionId_idx" ON "lignes_factures_clients"("missionId");

-- CreateIndex
CREATE UNIQUE INDEX "paiements_sourceExterneId_key" ON "paiements"("sourceExterneId");

-- CreateIndex
CREATE INDEX "paiements_recuLe_idx" ON "paiements"("recuLe");

-- CreateIndex
CREATE INDEX "paiements_factureId_idx" ON "paiements"("factureId");

-- CreateIndex
CREATE INDEX "synchros_financieres_debutLe_idx" ON "synchros_financieres"("debutLe");

-- CreateIndex
CREATE INDEX "synchros_financieres_sourceExterne_objet_idx" ON "synchros_financieres"("sourceExterne", "objet");

-- AddForeignKey
ALTER TABLE "cra_mensuels" ADD CONSTRAINT "cra_mensuels_candidatId_fkey" FOREIGN KEY ("candidatId") REFERENCES "candidats"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "couts_consultants" ADD CONSTRAINT "couts_consultants_candidatId_fkey" FOREIGN KEY ("candidatId") REFERENCES "candidats"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "factures_clients" ADD CONSTRAINT "factures_clients_compteId_fkey" FOREIGN KEY ("compteId") REFERENCES "comptes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "factures_clients" ADD CONSTRAINT "factures_clients_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "missions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lignes_factures_clients" ADD CONSTRAINT "lignes_factures_clients_factureId_fkey" FOREIGN KEY ("factureId") REFERENCES "factures_clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lignes_factures_clients" ADD CONSTRAINT "lignes_factures_clients_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "missions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "paiements" ADD CONSTRAINT "paiements_factureId_fkey" FOREIGN KEY ("factureId") REFERENCES "factures_clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "synchros_financieres" ADD CONSTRAINT "synchros_financieres_demandeParId_fkey" FOREIGN KEY ("demandeParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
