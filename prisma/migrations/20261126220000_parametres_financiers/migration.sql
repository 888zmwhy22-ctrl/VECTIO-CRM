-- =============================================================================
--  Corrections terrain V1, point 4 — les paramètres financiers
-- =============================================================================
--  Une table de VERSIONS datées : charges, structure, jours, frais. Aucune
--  ligne n'est insérée : aucune valeur n'est inventée, un Founder les saisit.
--  La permission de les régler va aux Founders (COSMIC FOUNDER et Founder),
--  comme `GERER_VARIABLES` au lot « Variable ».
-- =============================================================================

CREATE TABLE "parametres_financiers" (
    "id" TEXT NOT NULL,
    "dateEffet" TEXT NOT NULL,
    "tauxChargesCentiemes" INTEGER NOT NULL,
    "tauxStructureCentiemes" INTEGER NOT NULL,
    "joursOuvresParAn" INTEGER NOT NULL,
    "joursCongesParAn" INTEGER NOT NULL,
    "ticketsRestaurantCentimesParJour" INTEGER NOT NULL DEFAULT 0,
    "transportCentimesParJour" INTEGER NOT NULL DEFAULT 0,
    "mutuelleCentimesParJour" INTEGER NOT NULL DEFAULT 0,
    "modifieParId" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "parametres_financiers_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "parametres_financiers_dateEffet_key" ON "parametres_financiers"("dateEffet");

ALTER TABLE "parametres_financiers" ADD CONSTRAINT "parametres_financiers_modifieParId_fkey"
    FOREIGN KEY ("modifieParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_gpf_' || md5(h."id"), h."id", 'GERER_PARAMETRES_FINANCIERS'
FROM "habilitations" h
WHERE h."code" IN ('COSMIC_FOUNDER', 'FOUNDER')
ON CONFLICT ("habilitationId", "permission") DO NOTHING;
