-- « Changer l'auteur d'un échange » (décision de Louis du 23/12/2026).
-- Additive : la permission réservée `REATTRIBUER_ACTIVITES` posée sur le
-- COSMIC FOUNDER (habilitation verrouillée), le Founder livré et Admin CRM
-- (qui porte tout le catalogue). Idempotent ; rien n'est retiré.
INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_rea_' || md5(h."id" || 'REATTRIBUER_ACTIVITES'), h."id", 'REATTRIBUER_ACTIVITES'
FROM "habilitations" h
WHERE h."verrouillee" = true OR h."code" IN ('FOUNDER', 'ADMIN_CRM')
ON CONFLICT ("habilitationId", "permission") DO NOTHING;
