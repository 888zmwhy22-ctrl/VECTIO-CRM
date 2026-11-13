-- Lot 10d : RT & besoins en colonnes.

-- 1. La référence d'un besoin (« B-0041 »). Écrite à la main plutôt qu'en
--    SERIAL : un ADD COLUMN SERIAL numérote les lignes dans l'ordre PHYSIQUE
--    de la table, que rien ne garantit. On numérote donc dans l'ordre de
--    création, puis la séquence reprend après le dernier numéro.
CREATE SEQUENCE "besoins_numero_seq";
ALTER TABLE "besoins" ADD COLUMN "numero" INTEGER;
UPDATE "besoins" AS b
SET "numero" = o.rang
FROM (SELECT "id", ROW_NUMBER() OVER (ORDER BY "creeLe", "id") AS rang FROM "besoins") AS o
WHERE b."id" = o."id";
SELECT setval('"besoins_numero_seq"', COALESCE((SELECT MAX("numero") FROM "besoins"), 0) + 1, false);
ALTER TABLE "besoins" ALTER COLUMN "numero" SET DEFAULT nextval('"besoins_numero_seq"');
ALTER TABLE "besoins" ALTER COLUMN "numero" SET NOT NULL;
ALTER SEQUENCE "besoins_numero_seq" OWNED BY "besoins"."numero";
CREATE UNIQUE INDEX "besoins_numero_key" ON "besoins"("numero");

-- 2. Les probabilités d'aboutir, réglables par le COSMIC FOUNDER. Les
--    valeurs par défaut sont celles qu'écrivait le code jusqu'ici : aucun
--    tableau de bord ne change de chiffre ce jour-là.
ALTER TABLE "parametres_pilotage" ADD COLUMN "probabiliteOuvert" INTEGER NOT NULL DEFAULT 10;
ALTER TABLE "parametres_pilotage" ADD COLUMN "probabiliteShoote" INTEGER NOT NULL DEFAULT 25;
ALTER TABLE "parametres_pilotage" ADD COLUMN "probabiliteRt" INTEGER NOT NULL DEFAULT 50;
ALTER TABLE "parametres_pilotage" ADD COLUMN "probabiliteRPlus" INTEGER NOT NULL DEFAULT 90;
