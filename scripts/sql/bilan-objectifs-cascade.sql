-- =============================================================================
--  LECTURE SEULE — ce que les objectifs en cascade (09/12/2026) ne reprennent
--  pas tel quel. Aucune requête n'écrit. À lancer UNE PAR UNE (l'éditeur SQL
--  de Supabase n'affiche que la dernière), ou toutes avec psql.
--
--  Ce qui est repris SANS RIEN CHANGER : chaque objectif déjà saisi reste
--  l'objectif du PÉRIMÈTRE de la personne ; sa part perso, vide, est
--  proposée par le CRM (le reste non réparti), exactement le calcul d'avant.
-- =============================================================================

-- 1. Les objectifs « prospects seulement » (P+, RDV) : repris comme objectifs
--    TOTAUX — l'entonnoir compte tous les rendez-vous.
SELECT u."prenom", u."nom", a."annee", m."mois", a."indicateur", m."valeur"
FROM "objectifs_mensuels" m
JOIN "objectifs_annuels" a ON a."id" = m."objectifId"
JOIN "utilisateurs" u ON u."id" = a."utilisateurId"
WHERE m."prospectsSeulement" AND m."valeur" IS NOT NULL
UNION ALL
 SELECT u."prenom", u."nom", a."annee", NULL::int, a."indicateur" || ' (semaine du ' || h."semaine" || ')', h."valeur"
FROM "objectifs_hebdomadaires" h
JOIN "objectifs_annuels" a ON a."id" = h."objectifId"
JOIN "utilisateurs" u ON u."id" = a."utilisateurId"
WHERE h."prospectsSeulement" AND h."valeur" IS NOT NULL
UNION ALL
SELECT DISTINCT u."prenom", u."nom", a."annee", NULL::int, a."indicateur" || ' (ancien rythme)', NULL::bigint
FROM "objectifs_rythmes" r
JOIN "objectifs_annuels" a ON a."id" = r."objectifId"
JOIN "utilisateurs" u ON u."id" = a."utilisateurId"
WHERE r."prospectsSeulement" AND r."rythmeNumerateur" IS NOT NULL
ORDER BY 2, 1, 3, 4;

-- 2. Les objectifs de D+ : gardés en base, plus affichés sur l'écran des
--    objectifs (décision du 09/12/2026). Ils se lisent encore ailleurs.
SELECT u."prenom", u."nom", a."annee", m."mois", m."valeur"
FROM "objectifs_mensuels" m
JOIN "objectifs_annuels" a ON a."id" = m."objectifId"
JOIN "utilisateurs" u ON u."id" = a."utilisateurId"
WHERE a."indicateur" = 'D_PLUS' AND m."valeur" IS NOT NULL
ORDER BY 2, 1, 3, 4;

-- 3. Les objectifs encore en ANCIEN RYTHME (aucune ligne mensuelle) : ils se
--    relisent arrondis, comme avant ; « Convertir » (Réglages du pilotage)
--    les écrit en mois.
SELECT u."prenom", u."nom", a."annee", a."indicateur", COUNT(r."id") AS "versions"
FROM "objectifs_annuels" a
JOIN "utilisateurs" u ON u."id" = a."utilisateurId"
JOIN "objectifs_rythmes" r ON r."objectifId" = a."id"
WHERE NOT EXISTS (SELECT 1 FROM "objectifs_mensuels" m WHERE m."objectifId" = a."id")
GROUP BY 1, 2, 3, 4
ORDER BY 2, 1, 3, 4;

-- 4. Les objectifs CA et marge : plus d'objectif depuis le lot C, rien à
--    reprendre (pour mémoire).
SELECT a."indicateur", COUNT(*) AS "objectifs annuels"
FROM "objectifs_annuels" a
WHERE a."indicateur" IN ('CA', 'MARGE', 'MARGE_REELLE')
GROUP BY 1;
