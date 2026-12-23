-- =============================================================================
--  23/12/2026 — LECTURE SEULE. Ce qui resterait à convertir maintenant que les
--  écrans « Objectifs du lot 10a » et « Objectifs en mois entiers » ont quitté
--  les Réglages généraux.
--
--  1. La conversion du lot 10a : la date où elle a été faite (vide = jamais),
--     et les anciens objectifs actifs qu'elle reprendrait. Une date posée, ou
--     zéro ancien objectif actif : rien à faire.
--  2. L'arrondi du lot 16 n'est plus nécessaire : un mois sans ligne relit
--     l'ancien rythme, arrondi, en silence. Le nombre ci-dessous dit combien
--     de personnes actives s'appuient encore sur ce filet — elles ne perdent
--     rien.
-- =============================================================================
SELECT 'conversion du lot 10a faite le' AS "contrôle",
       COALESCE(TO_CHAR("objectifsConvertisLe", 'YYYY-MM-DD HH24:MI'), 'jamais') AS "résultat"
FROM parametres_pilotage WHERE id = 'GENERAL'
UNION ALL
SELECT 'anciens objectifs (lot 10a) actifs', COUNT(*)::text
FROM objectifs WHERE "archiveLe" IS NULL
UNION ALL
SELECT 'personnes actives lues par l''ancien rythme (filet)', COUNT(DISTINCT a."utilisateurId")::text
FROM objectifs_annuels a
JOIN utilisateurs u ON u.id = a."utilisateurId" AND u.actif
WHERE EXISTS (SELECT 1 FROM objectifs_rythmes r WHERE r."objectifId" = a.id);
