-- Lot B — le variable du Business Manager (décisions de Louis du 08/12/2026).
-- Additive : deux colonnes, des archivages, une version de barème. Rien ne
-- s'efface.

ALTER TABLE "baremes_composantes" ADD COLUMN "moisAcquisition" INTEGER;
ALTER TABLE "baremes_composantes" ADD COLUMN "pasConsultants" INTEGER;

-- 1. Seul le poste Business Manager a du variable : les autres sont ARCHIVÉS.
--    Leurs barèmes et leurs affectations restent (l'historique), mais ne
--    comptent plus.
UPDATE "postes" SET "archiveLe" = CURRENT_TIMESTAMP, "modifieLe" = CURRENT_TIMESTAMP
WHERE "code" <> 'BUSINESS_MANAGER' AND "archiveLe" IS NULL;

-- 2. Le barème du Business Manager. Sans aucune version (base réelle,
--    production), on en crée une au 1er janvier 2026.
INSERT INTO "baremes" ("id", "posteId", "dateEffet", "creeLe", "modifieLe")
SELECT 'bareme-bm-lot-b', p."id", '2026-01-01', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "postes" p
WHERE p."code" = 'BUSINESS_MANAGER'
  AND NOT EXISTS (SELECT 1 FROM "baremes" b WHERE b."posteId" = p."id");

-- 3. TANT QU'AUCUN MOIS N'EST VALIDÉ, chaque version du barème du Business
--    Manager prend les règles du lot B : 1 000 € par D+ à trois mois de
--    mission, 1 500 € à l'ouverture d'un compte, 1 500 € par palier de cinq
--    consultants. Les autres composantes sont DÉSACTIVÉES, pas supprimées.
--    Un mois déjà validé ne se rejoue pas : on ne touche alors à rien, et
--    Louis compose une nouvelle version à l'écran.
UPDATE "baremes_composantes" c SET "active" = false
FROM "baremes" b, "postes" p
WHERE c."baremeId" = b."id" AND b."posteId" = p."id" AND p."code" = 'BUSINESS_MANAGER'
  AND c."type" NOT IN ('PRIME_DEMARRAGE', 'PRIME_OUVERTURE', 'PALIER_CONSULTANTS')
  AND NOT EXISTS (SELECT 1 FROM "validations_variables");

UPDATE "baremes_composantes" c
SET "active" = true, "montantCentimes" = 100000, "moisAcquisition" = 3, "joursAcquisition" = NULL
FROM "baremes" b, "postes" p
WHERE c."baremeId" = b."id" AND b."posteId" = p."id" AND p."code" = 'BUSINESS_MANAGER'
  AND c."type" = 'PRIME_DEMARRAGE'
  AND NOT EXISTS (SELECT 1 FROM "validations_variables");

UPDATE "baremes_composantes" c
SET "active" = true, "montantCentimes" = 150000
FROM "baremes" b, "postes" p
WHERE c."baremeId" = b."id" AND b."posteId" = p."id" AND p."code" = 'BUSINESS_MANAGER'
  AND c."type" = 'PRIME_OUVERTURE'
  AND NOT EXISTS (SELECT 1 FROM "validations_variables");

INSERT INTO "baremes_composantes" ("id", "baremeId", "type", "active", "montantCentimes", "moisAcquisition")
SELECT 'bmlotb-dplus-' || b."id", b."id", 'PRIME_DEMARRAGE', true, 100000, 3
FROM "baremes" b JOIN "postes" p ON p."id" = b."posteId"
WHERE p."code" = 'BUSINESS_MANAGER'
  AND NOT EXISTS (SELECT 1 FROM "validations_variables")
  AND NOT EXISTS (SELECT 1 FROM "baremes_composantes" c WHERE c."baremeId" = b."id" AND c."type" = 'PRIME_DEMARRAGE');

INSERT INTO "baremes_composantes" ("id", "baremeId", "type", "active", "montantCentimes")
SELECT 'bmlotb-ouverture-' || b."id", b."id", 'PRIME_OUVERTURE', true, 150000
FROM "baremes" b JOIN "postes" p ON p."id" = b."posteId"
WHERE p."code" = 'BUSINESS_MANAGER'
  AND NOT EXISTS (SELECT 1 FROM "validations_variables")
  AND NOT EXISTS (SELECT 1 FROM "baremes_composantes" c WHERE c."baremeId" = b."id" AND c."type" = 'PRIME_OUVERTURE');

INSERT INTO "baremes_composantes" ("id", "baremeId", "type", "active", "montantCentimes", "pasConsultants")
SELECT 'bmlotb-palier-' || b."id", b."id", 'PALIER_CONSULTANTS', true, 150000, 5
FROM "baremes" b JOIN "postes" p ON p."id" = b."posteId"
WHERE p."code" = 'BUSINESS_MANAGER'
  AND NOT EXISTS (SELECT 1 FROM "validations_variables")
  AND NOT EXISTS (SELECT 1 FROM "baremes_composantes" c WHERE c."baremeId" = b."id" AND c."type" = 'PALIER_CONSULTANTS');
