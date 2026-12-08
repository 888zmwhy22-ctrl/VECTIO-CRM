-- Lot A (08/12/2026) : les HNO simples, un montant facturé en plus et un
-- montant payé en plus, par mission et par mois. Table ajoutée ; les tables
-- `majorations_hno` et `hno_cra` restent, ni lues ni écrites (audit I9 :
-- une migration n'efface rien).

CREATE TABLE "hno_mensuels" (
    "id" TEXT NOT NULL,
    "missionId" TEXT NOT NULL,
    "mois" TEXT NOT NULL,
    "factureEnPlusCentimes" INTEGER NOT NULL DEFAULT 0,
    "payeEnPlusCentimes" INTEGER NOT NULL DEFAULT 0,
    "commentaire" TEXT,
    "saisiParId" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "hno_mensuels_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "hno_mensuels_missionId_mois_key" ON "hno_mensuels"("missionId", "mois");
ALTER TABLE "hno_mensuels" ADD CONSTRAINT "hno_mensuels_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "missions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "hno_mensuels" ADD CONSTRAINT "hno_mensuels_saisiParId_fkey" FOREIGN KEY ("saisiParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
