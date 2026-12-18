-- =============================================================================
--  Nationalité sur la fiche candidat (18/12/2026, décision de Louis)
-- =============================================================================
--  Inverse l'ancienne règle 16 (« jamais de colonne nationalité ») : voulu.
--  Texte libre, nullable. ADDITIVE : une colonne ajoutée, rien de retiré.
-- =============================================================================

ALTER TABLE "candidats" ADD COLUMN "nationalite" TEXT;
