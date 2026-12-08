-- Lot C (décision de Louis du 08/12/2026) : l'écran Direction — CA, marge
-- brute, occupation, EBITDA, EBIT estimés et charges détaillées — est réservé
-- aux Founders par une permission dédiée, `VOIR_DIRECTION`, posée sur le
-- COSMIC FOUNDER (habilitation verrouillée) et le Founder livré, et sur
-- aucune autre. Idempotent ; aucune ligne n'est retirée.
INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_lc_' || md5(h."id" || 'VOIR_DIRECTION'), h."id", 'VOIR_DIRECTION'
FROM "habilitations" h
WHERE h."verrouillee" = true OR h."code" = 'FOUNDER'
ON CONFLICT ("habilitationId", "permission") DO NOTHING;
