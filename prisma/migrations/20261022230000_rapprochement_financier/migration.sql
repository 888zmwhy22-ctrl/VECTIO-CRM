-- Le rapprochement financier (lot 7, étape 4).
--
-- La seule table du lot qui porte une DÉCISION HUMAINE, et la seule qui soit
-- journalisée : re-pointer une facture d'un compte vers un autre déplace du
-- chiffre d'affaires, et qui l'a fait doit se lire. Les miroirs, eux, sont des
-- copies — on les resynchronise.
--
-- L'unicité `(type, source, clé)` interdit deux règles contradictoires sur la
-- même clé : le résultat dépendrait sinon de l'ordre d'application, donc du
-- hasard.
--
-- Trois colonnes s'ajoutent aussi sur les factures : l'identité du client
-- telle que la facture la porte. Qonto rend l'objet `client` DANS la réponse
-- de chaque facture — elles ne coûtent aucun appel de plus — et sans elles le
-- rapprochement d'un client ne pourrait se proposer que sur son nom
-- commercial. Le numéro de TVA français contient le SIREN, notre seule clé
-- forte. Elles sont facultatives : les factures déjà synchronisées restent
-- valides et se complèteront à la prochaine lecture.

-- AlterTable
ALTER TABLE "factures_clients" ADD COLUMN     "tiersEmail" TEXT,
ADD COLUMN     "tiersIdentifiantFiscal" TEXT,
ADD COLUMN     "tiersNumeroTva" TEXT;

-- CreateTable
CREATE TABLE "rapprochements_financiers" (
    "id" TEXT NOT NULL,
    "typeRapprochement" TEXT NOT NULL,
    "sourceExterne" TEXT NOT NULL,
    "cleExterne" TEXT NOT NULL,
    "libelleExterne" TEXT,
    "candidatId" TEXT,
    "compteId" TEXT,
    "missionId" TEXT,
    "confirmeParId" TEXT,
    "confirmeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rapprochements_financiers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "rapprochements_financiers_typeRapprochement_sourceExterne_c_key" ON "rapprochements_financiers"("typeRapprochement", "sourceExterne", "cleExterne");

-- CreateIndex
CREATE INDEX "rapprochements_financiers_typeRapprochement_idx" ON "rapprochements_financiers"("typeRapprochement");

-- CreateIndex
CREATE INDEX "rapprochements_financiers_candidatId_idx" ON "rapprochements_financiers"("candidatId");

-- CreateIndex
CREATE INDEX "rapprochements_financiers_compteId_idx" ON "rapprochements_financiers"("compteId");

-- CreateIndex
CREATE INDEX "rapprochements_financiers_missionId_idx" ON "rapprochements_financiers"("missionId");

-- AddForeignKey
ALTER TABLE "rapprochements_financiers" ADD CONSTRAINT "rapprochements_financiers_candidatId_fkey" FOREIGN KEY ("candidatId") REFERENCES "candidats"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rapprochements_financiers" ADD CONSTRAINT "rapprochements_financiers_compteId_fkey" FOREIGN KEY ("compteId") REFERENCES "comptes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rapprochements_financiers" ADD CONSTRAINT "rapprochements_financiers_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "missions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rapprochements_financiers" ADD CONSTRAINT "rapprochements_financiers_confirmeParId_fkey" FOREIGN KEY ("confirmeParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
