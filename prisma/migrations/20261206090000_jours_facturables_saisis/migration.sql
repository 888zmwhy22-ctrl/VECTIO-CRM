-- Paramètres financiers : les jours facturables se SAISISSENT (décision de
-- Louis du 03/12/2026). Ils ne se déduisent plus des jours ouvrés moins les
-- congés et RTT.
--
-- Additif (audit I9) : la nouvelle colonne est remplie par l'ancienne
-- soustraction pour chaque version déjà là, de sorte qu'aucun coût
-- journalier, aucune marge ni aucun variable déjà calculé ne bouge. Les deux
-- anciennes colonnes restent, sans plus être lues ni écrites : elles perdent
-- seulement leur NOT NULL, puisqu'une nouvelle version ne les remplit plus.

ALTER TABLE "parametres_financiers" ADD COLUMN "joursFacturablesParAn" INTEGER;

UPDATE "parametres_financiers"
SET "joursFacturablesParAn" = "joursOuvresParAn" - "joursCongesParAn"
WHERE "joursFacturablesParAn" IS NULL;

ALTER TABLE "parametres_financiers" ALTER COLUMN "joursFacturablesParAn" SET NOT NULL;

ALTER TABLE "parametres_financiers" ALTER COLUMN "joursOuvresParAn" DROP NOT NULL;
ALTER TABLE "parametres_financiers" ALTER COLUMN "joursCongesParAn" DROP NOT NULL;
