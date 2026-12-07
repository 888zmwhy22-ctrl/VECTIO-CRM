-- Lot 20 : Claude dans le CRM (décisions de Louis du 07/12/2026).
-- Le coût de chaque appel, le plafond du mois (100 $, alerte à 80 $), et les
-- deux bascules qu'active le COSMIC FOUNDER, éteintes par défaut.
ALTER TABLE "appels_ia" ADD COLUMN "coutMicrodollars" INTEGER;
ALTER TABLE "parametres_pilotage" ADD COLUMN "plafondIaDollarsMois" INTEGER NOT NULL DEFAULT 100;
ALTER TABLE "parametres_pilotage" ADD COLUMN "alerteIaDollarsMois" INTEGER NOT NULL DEFAULT 80;
ALTER TABLE "parametres_pilotage" ADD COLUMN "claudeDossierActif" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "parametres_pilotage" ADD COLUMN "claudeProfilsActif" BOOLEAN NOT NULL DEFAULT false;

-- La permission d'activer Claude, sur le COSMIC FOUNDER (l'habilitation
-- VERROUILLÉE) et sur aucune autre. Idempotent.
INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_l20_' || md5(h."id" || 'ACTIVER_CLAUDE'), h."id", 'ACTIVER_CLAUDE'
FROM "habilitations" h
WHERE h."verrouillee" = true
ON CONFLICT ("habilitationId", "permission") DO NOTHING;
