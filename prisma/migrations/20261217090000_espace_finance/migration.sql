-- Lot 17 : l'Espace Finance (décisions de Louis du 07/12/2026).

-- Un CRA saisi à la main porte sa mission et sa date de réception.
ALTER TABLE "cra_mensuels" ADD COLUMN "missionId" TEXT;
ALTER TABLE "cra_mensuels" ADD COLUMN "recuLe" TIMESTAMP(3);
ALTER TABLE "cra_mensuels" ADD CONSTRAINT "cra_mensuels_missionId_fkey"
  FOREIGN KEY ("missionId") REFERENCES "missions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "cra_mensuels_missionId_idx" ON "cra_mensuels"("missionId");

-- Une facture : envoyée le, et qui l'a dite réglée.
ALTER TABLE "factures_clients" ADD COLUMN "envoyeeLe" TIMESTAMP(3);
ALTER TABLE "factures_clients" ADD COLUMN "reglementSource" TEXT;

-- Les charges d'un mois, par société.
CREATE TABLE "charges_mensuelles" (
    "id" TEXT NOT NULL,
    "entite" TEXT NOT NULL,
    "mois" TEXT NOT NULL,
    "chargesExploitationCentimes" INTEGER,
    "amortissementsCentimes" INTEGER,
    "saisiParId" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "charges_mensuelles_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "charges_mensuelles_entite_mois_key" ON "charges_mensuelles"("entite", "mois");
ALTER TABLE "charges_mensuelles" ADD CONSTRAINT "charges_mensuelles_saisiParId_fkey"
  FOREIGN KEY ("saisiParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- SAISIR_FINANCE : CRA, factures et charges, sur le COSMIC FOUNDER et le
-- Founder livré seulement. Idempotent.
INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_l17_' || md5(h."id" || 'SAISIR_FINANCE'), h."id", 'SAISIR_FINANCE'
FROM "habilitations" h
WHERE h."verrouillee" = true OR h."code" = 'FOUNDER'
ON CONFLICT ("habilitationId", "permission") DO NOTHING;
