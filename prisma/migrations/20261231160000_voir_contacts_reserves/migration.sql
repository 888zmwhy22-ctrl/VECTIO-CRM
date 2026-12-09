-- Mode appel (décision de Louis du 09/12/2026) : COSMIC FOUNDER et Founder
-- voient aussi les contacts réservés à un collègue, son nom en badge. Une
-- permission, `VOIR_CONTACTS_RESERVES`, posée sur le COSMIC FOUNDER
-- (habilitation verrouillée) et le Founder livré. Idempotent ; rien n'est
-- retiré.
INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_vcr_' || md5(h."id" || 'VOIR_CONTACTS_RESERVES'), h."id", 'VOIR_CONTACTS_RESERVES'
FROM "habilitations" h
WHERE h."verrouillee" = true OR h."code" = 'FOUNDER'
ON CONFLICT ("habilitationId", "permission") DO NOTHING;
