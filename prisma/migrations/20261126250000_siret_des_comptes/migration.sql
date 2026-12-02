-- =============================================================================
--  Corrections terrain V1, point 10 — le SIRET des comptes
-- =============================================================================
--  Une colonne NOUVELLE, vide partout : l'index unique ne peut rencontrer
--  aucun doublon (PostgreSQL autorise plusieurs valeurs vides).
--
--  LE SIREN, LUI, N'A PAS D'INDEX UNIQUE ICI, et c'est voulu (décision de
--  Louis) : l'import des panels a pu créer deux comptes au même SIREN. Tant
--  que la requête de recette en trouve, on les fusionne à la main ; l'index
--  viendra dans une migration à part, une fois la base propre.
-- =============================================================================

ALTER TABLE "comptes" ADD COLUMN "siret" TEXT;
CREATE UNIQUE INDEX "comptes_siret_key" ON "comptes"("siret");
