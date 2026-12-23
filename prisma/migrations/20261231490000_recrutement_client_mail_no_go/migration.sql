-- Recrutement chez un client (chasse de tête) et modèles de mail no go (23/12/2026,
-- décision de Louis). Additive : deux tables, deux colonnes sur les candidats,
-- et la permission `GERER_MODELES_MAILS` posée sur le COSMIC FOUNDER, le
-- Founder livré et Admin CRM. Rien n'est retiré, rien n'est réécrit.

-- AlterTable
ALTER TABLE "candidats" ADD COLUMN "mailNoGoEnvoyeLe" TIMESTAMP(3),
ADD COLUMN "mailNoGoEnvoyeParId" TEXT;

-- CreateTable
CREATE TABLE "recrutements_clients" (
    "id" TEXT NOT NULL,
    "compteId" TEXT NOT NULL,
    "contactId" TEXT,
    "poste" TEXT NOT NULL,
    "fourchetteMinCentimes" INTEGER,
    "fourchetteMaxCentimes" INTEGER,
    "candidatId" TEXT,
    "statut" TEXT NOT NULL DEFAULT 'EN_COURS',
    "etape" TEXT NOT NULL DEFAULT 'PRESENTE',
    "salaireRecruteCentimes" INTEGER,
    "pourcentageFeesCentiemes" INTEGER,
    "recruteLe" TIMESTAMP(3),
    "motifAbandon" TEXT,
    "notes" TEXT,
    "proprietaireId" TEXT,
    "entite" TEXT NOT NULL,
    "creeParId" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    "archiveLe" TIMESTAMP(3),
    "archiveParId" TEXT,

    CONSTRAINT "recrutements_clients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "modeles_mails_no_go" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "objet" TEXT NOT NULL,
    "corps" TEXT NOT NULL,
    "creeParId" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    "archiveLe" TIMESTAMP(3),
    "archiveParId" TEXT,

    CONSTRAINT "modeles_mails_no_go_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "recrutements_clients_proprietaireId_statut_recruteLe_idx" ON "recrutements_clients"("proprietaireId", "statut", "recruteLe");

-- CreateIndex
CREATE INDEX "recrutements_clients_compteId_idx" ON "recrutements_clients"("compteId");

-- CreateIndex
CREATE INDEX "recrutements_clients_candidatId_idx" ON "recrutements_clients"("candidatId");

-- AddForeignKey
ALTER TABLE "candidats" ADD CONSTRAINT "candidats_mailNoGoEnvoyeParId_fkey" FOREIGN KEY ("mailNoGoEnvoyeParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recrutements_clients" ADD CONSTRAINT "recrutements_clients_compteId_fkey" FOREIGN KEY ("compteId") REFERENCES "comptes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recrutements_clients" ADD CONSTRAINT "recrutements_clients_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "contacts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recrutements_clients" ADD CONSTRAINT "recrutements_clients_candidatId_fkey" FOREIGN KEY ("candidatId") REFERENCES "candidats"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recrutements_clients" ADD CONSTRAINT "recrutements_clients_proprietaireId_fkey" FOREIGN KEY ("proprietaireId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recrutements_clients" ADD CONSTRAINT "recrutements_clients_creeParId_fkey" FOREIGN KEY ("creeParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recrutements_clients" ADD CONSTRAINT "recrutements_clients_archiveParId_fkey" FOREIGN KEY ("archiveParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "modeles_mails_no_go" ADD CONSTRAINT "modeles_mails_no_go_creeParId_fkey" FOREIGN KEY ("creeParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "modeles_mails_no_go" ADD CONSTRAINT "modeles_mails_no_go_archiveParId_fkey" FOREIGN KEY ("archiveParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- La permission de gérer les modèles de mail, aux Founders et à Admin CRM.
INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_mml_' || md5(h."id" || 'GERER_MODELES_MAILS'), h."id", 'GERER_MODELES_MAILS'
FROM "habilitations" h
WHERE h."verrouillee" = true OR h."code" IN ('FOUNDER', 'ADMIN_CRM')
ON CONFLICT ("habilitationId", "permission") DO NOTHING;
