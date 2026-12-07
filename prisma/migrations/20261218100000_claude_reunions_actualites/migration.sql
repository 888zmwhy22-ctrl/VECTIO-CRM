-- Lot 20 bis : l'analyse de réunion et les actualités d'une entreprise
-- s'activent elles aussi dans Administration › IA, éteintes par défaut.
-- Poser la clé Anthropic n'allume plus rien tout seul.
ALTER TABLE "parametres_pilotage" ADD COLUMN "claudeReunionsActif" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "parametres_pilotage" ADD COLUMN "claudeActualitesActif" BOOLEAN NOT NULL DEFAULT false;
