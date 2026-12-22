-- =============================================================================
--  Le diplôme d'un candidat (22/12/2026)
-- =============================================================================
--  La table `formations` sert désormais deux usages SÉPARÉS, distingués par
--  `nature` : « FORMATION » (le dossier RH d'un consultant ou d'un
--  collaborateur, Q3b, lu comme ce dossier) et « DIPLOME » (le diplôme d'un
--  candidat, saisi au sourcing, lu comme sa fiche). Toutes les lignes
--  existantes sont des formations RH : la valeur par défaut le dit.
--  ADDITIVE : deux colonnes et un index ajoutés, rien de retiré ni réécrit.
-- =============================================================================

ALTER TABLE "formations" ADD COLUMN "nature" TEXT NOT NULL DEFAULT 'FORMATION';
ALTER TABLE "formations" ADD COLUMN "annee" INTEGER;

CREATE INDEX "formations_candidatId_nature_idx" ON "formations"("candidatId", "nature");
