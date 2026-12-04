-- Lot 13 : le journal des modifications est réservé au COSMIC FOUNDER.
-- La permission VOIR_JOURNAL n'est donnée qu'à l'habilitation VERROUILLÉE,
-- comme VOIR_CONSEILS_DIRECTION (lot 11c). Idempotent : une ligne déjà là
-- n'est pas recréée.
INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_journal_' || md5(h."id"), h."id", 'VOIR_JOURNAL'
FROM "habilitations" h
WHERE h."verrouillee" = true
ON CONFLICT ("habilitationId", "permission") DO NOTHING;
