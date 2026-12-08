-- Lot D (décision de Louis du 08/12/2026) : « les Founders voient tout, plus
-- les indicateurs qualité ISO 9001 ». Une permission de LECTURE,
-- `VOIR_INDICATEURS_QUALITE`, posée sur le COSMIC FOUNDER (habilitation
-- verrouillée) et le Founder livré. Le pilotage de la qualité
-- (`QUALITE_PILOTER`) reste au COSMIC FOUNDER seul. Idempotent ; rien n'est
-- retiré.
INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_ld_' || md5(h."id" || 'VOIR_INDICATEURS_QUALITE'), h."id", 'VOIR_INDICATEURS_QUALITE'
FROM "habilitations" h
WHERE h."verrouillee" = true OR h."code" = 'FOUNDER'
ON CONFLICT ("habilitationId", "permission") DO NOTHING;
