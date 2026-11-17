-- =============================================================================
--  Erreurs du navigateur et traces d'accès (17/11/2026)
-- =============================================================================
--  ADDITIVE :
--    - la version qui tournait quand une erreur s'est produite ;
--    - une ligne de consultation de salaire par lecteur, fiche et JOUR —
--      garantie par la base, comme celle du variable ;
--    - la permission de lire les traces d'accès, sur l'habilitation COSMIC
--      FOUNDER, qui porte toutes les permissions du catalogue.
-- =============================================================================

ALTER TABLE "erreurs_serveur" ADD COLUMN "version" TEXT;

CREATE UNIQUE INDEX "journal_une_consultation_salaire_par_jour"
  ON "journal_modifications" ("objetId", "auteurId", "nouvelleValeur")
  WHERE "action" = 'CONSULTATION_SALAIRE';

INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_ta_' || md5(h."id"), h."id", 'CONSULTER_TRACES_ACCES'
FROM "habilitations" h
WHERE h."code" = 'COSMIC_FOUNDER'
ON CONFLICT ("habilitationId", "permission") DO NOTHING;
