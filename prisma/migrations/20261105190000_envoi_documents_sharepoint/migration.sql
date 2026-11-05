-- Jour J : la permission d'envoyer vers SharePoint les documents de la base
-- réelle restaurée. COSMIC FOUNDER seul la reçoit, parce qu'il porte TOUTES
-- les permissions : c'est un geste de mise en service, pas une tâche
-- courante, et aucune autre habilitation livrée n'a à le voir.
INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_sharepoint_' || md5(h."id"), h."id", 'ENVOYER_DOCUMENTS_SHAREPOINT'
FROM "habilitations" h
WHERE h."code" = 'COSMIC_FOUNDER'
ON CONFLICT ("habilitationId", "permission") DO NOTHING;
