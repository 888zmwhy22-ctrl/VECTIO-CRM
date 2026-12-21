-- =============================================================================
--  Type d'acquisition d'un candidat (21/12/2026)
-- =============================================================================
--  ANNONCE (il a répondu à une annonce) | SOURCING (on est allé le chercher) |
--  NON_PRECISE. Orthogonal à la source (l'outil). ADDITIVE : une colonne
--  ajoutée, avec sa valeur par défaut ; rien de retiré ni de modifié.
-- =============================================================================

ALTER TABLE "candidats" ADD COLUMN "typeAcquisition" TEXT NOT NULL DEFAULT 'NON_PRECISE';
