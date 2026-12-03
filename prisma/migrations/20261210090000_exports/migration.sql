-- Lot 12 — Exports (décision de Louis, 03/12/2026).
--
-- 1. EXPORTER_DONNEES (listes et analyses en Excel ou en page imprimable)
--    va aux deux Founders : l'habilitation VERROUILLÉE (COSMIC FOUNDER) et
--    celle dont le code stable est FOUNDER. On les désigne par
--    `verrouillee` et par `code`, jamais par leur nom affiché (règle 15).
-- 2. EXPORTER_DONNEES_PERSONNE (droit d'accès RGPD) va aussi au Founder.
--
-- L'ancienne permission EXPORTER, que rien ne vérifiait, a quitté le
-- catalogue : ses lignes restent en base, ignorées à la lecture
-- (`estPermission`). Une migration n'efface rien.
INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_exd_' || md5(h."id"), h."id", 'EXPORTER_DONNEES'
FROM "habilitations" h
WHERE h."verrouillee" = true OR h."code" = 'FOUNDER'
ON CONFLICT ("habilitationId", "permission") DO NOTHING;

INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_edp_' || md5(h."id"), h."id", 'EXPORTER_DONNEES_PERSONNE'
FROM "habilitations" h
WHERE h."verrouillee" = true OR h."code" = 'FOUNDER'
ON CONFLICT ("habilitationId", "permission") DO NOTHING;
