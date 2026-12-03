-- Lot 11c — Les conseils de direction (décisions D1 et D2 de Louis, 03/12/2026).
--
-- 1. La nouvelle permission VOIR_CONSEILS_DIRECTION va à l'habilitation
--    VERROUILLÉE (COSMIC FOUNDER), qui porte toutes les permissions du
--    catalogue. On la désigne par `verrouillee`, jamais par son nom (règle 15).
INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_vcd_' || md5(h."id"), h."id", 'VOIR_CONSEILS_DIRECTION'
FROM "habilitations" h
WHERE h."verrouillee" = true
ON CONFLICT ("habilitationId", "permission") DO NOTHING;

-- 2. Déposer les modèles de documents (D1) et piloter la qualité (D2) sont
--    réservés au COSMIC FOUNDER : les deux permissions quittent toutes les
--    autres habilitations. Louis peut les redonner depuis l'écran des
--    habilitations s'il change d'avis ; une permission retirée n'efface
--    aucune donnée métier.
-- destructif-assume : décisions D1 et D2 de Louis, retirer deux permissions aux habilitations non verrouillées
DELETE FROM "permissions_habilitation"
WHERE "permission" IN ('GERER_MODELES_DOCUMENTS', 'QUALITE_PILOTER')
  AND "habilitationId" IN (SELECT "id" FROM "habilitations" WHERE "verrouillee" = false);
