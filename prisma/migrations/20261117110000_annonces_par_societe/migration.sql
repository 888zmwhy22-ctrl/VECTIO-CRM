-- =============================================================================
--  Annonces d'ouverture bornées à la société du compte (audit du 16/11/2026)
-- =============================================================================
--  ADDITIVE : une colonne, fausse par défaut. Faux = une ouverture n'est
--  annoncée qu'à la société du compte et au Groupe ; vrai = à tout le groupe,
--  comme avant cette migration. Le réglage se change dans Administration ›
--  Réglages du pilotage, et se journalise.
-- =============================================================================

ALTER TABLE "parametres_pilotage" ADD COLUMN "annoncerOuverturesAuGroupe" BOOLEAN NOT NULL DEFAULT false;
