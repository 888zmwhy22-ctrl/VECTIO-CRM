-- Audit « moins de clics », ligne 12 (décision de Louis du 10/12/2026) : le
-- télétravail d'une MISSION, corrigé sur place depuis sa fiche. Additive :
-- une colonne facultative, vide sur les missions existantes (le besoin garde
-- le sien, qui disait ce qui était demandé ; la mission dit ce qui se vit).
ALTER TABLE "missions" ADD COLUMN "teletravail" TEXT;
