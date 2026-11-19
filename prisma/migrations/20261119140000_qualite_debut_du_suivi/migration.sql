-- =============================================================================
--  Lot « Qualité ISO 9001 » — le délai de fin de mission et la date
--  « Suivi qualité à partir du » deviennent des RÉGLAGES (décision du 19/11/2026)
-- =============================================================================
--  ADDITIVE : deux colonnes dans `parametres_qualite`. Valeur par défaut du
--  délai : 60 jours, celle qui était écrite dans le code. Date vide : tout
--  l'historique compte, comme avant.
-- =============================================================================

-- AlterTable
ALTER TABLE "parametres_qualite" ADD COLUMN     "delaiEnqueteFinJours" INTEGER NOT NULL DEFAULT 60,
ADD COLUMN     "suiviQualiteAPartirDu" TIMESTAMP(3);

