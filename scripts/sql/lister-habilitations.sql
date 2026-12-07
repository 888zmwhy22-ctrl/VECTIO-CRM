-- =============================================================================
--  LECTURE SEULE — qui porte quelle habilitation (avant la bascule à trois
--  habilitations, 07/12/2026). Trois requêtes, à lancer UNE PAR UNE dans
--  l'éditeur SQL de Supabase (recette, puis production) : l'éditeur n'affiche
--  que le résultat de la dernière. Aucune n'écrit quoi que ce soit.
-- =============================================================================

-- 1. Chaque utilisateur ACTIF, son habilitation, et ce qu'il aura après.
SELECT u."prenom", u."nom", u."email",
       COALESCE(h."nom", '(aucune)') AS "habilitation",
       h."code",
       CASE WHEN h."id" IS NULL THEN '(aucune, sans accès)'
            WHEN h."code" IN ('COSMIC_FOUNDER', 'FOUNDER') THEN h."nom"
            ELSE 'Business Manager' END AS "après la bascule"
FROM "utilisateurs" u
LEFT JOIN "habilitations" h ON h."id" = u."habilitationId"
WHERE u."actif"
ORDER BY 4, u."nom", u."prenom";

-- 2. Les habilitations : code, archivée ou non, porteurs actifs, permissions.
SELECT h."nom", h."code", (h."archiveLe" IS NOT NULL) AS "archivée",
       count(DISTINCT u."id") FILTER (WHERE u."actif") AS "porteurs actifs",
       count(DISTINCT p."id") AS "permissions"
FROM "habilitations" h
LEFT JOIN "utilisateurs" u ON u."habilitationId" = h."id"
LEFT JOIN "permissions_habilitation" p ON p."habilitationId" = h."id"
GROUP BY h."id"
ORDER BY h."nom";

-- 3. Les permissions ACTUELLES de Manager (le socle que Business Manager garde).
SELECT p."permission"
FROM "permissions_habilitation" p
JOIN "habilitations" h ON h."id" = p."habilitationId"
WHERE h."code" = 'MANAGER'
ORDER BY 1;
