-- =============================================================================
--  Export des données d'une personne (audit I7, droit d'accès RGPD)
-- =============================================================================
--  Aucune table : la permission vit dans le code (`src/lib/permissions.ts`).
--  Décision de Louis du 03/12/2026 : elle va, au départ, à TOUTES les
--  habilitations qui portent déjà `GERER_RGPD` — on l'accorde donc d'après
--  les données, pas d'après un nom d'habilitation (règle 15).
-- =============================================================================

INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_edp_' || md5(p."habilitationId"), p."habilitationId", 'EXPORTER_DONNEES_PERSONNE'
FROM "permissions_habilitation" p
WHERE p."permission" = 'GERER_RGPD'
ON CONFLICT ("habilitationId", "permission") DO NOTHING;
