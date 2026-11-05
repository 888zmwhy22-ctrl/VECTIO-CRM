-- Lot 9d : la permission d'accorder l'accès à un compte d'une autre société
-- (règle 32), ajoutée aux deux habilitations livrées qui la portent. Une
-- habilitation composée depuis l'écran ne la reçoit pas : c'est à son
-- propriétaire de décider.
INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_acces_' || md5(h."id"), h."id", 'ACCORDER_ACCES_COMPTES'
FROM "habilitations" h
WHERE h."code" IN ('COSMIC_FOUNDER', 'FOUNDER')
ON CONFLICT ("habilitationId", "permission") DO NOTHING;
