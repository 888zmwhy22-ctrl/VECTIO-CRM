-- =============================================================================
--  Le nombre de lignes de CHAQUE table du schéma public (lot 3b)
-- =============================================================================
--  Lu des deux côtés d'une copie de base (`scripts/transferer-la-base.sh`) :
--  le même fichier, donc la même façon de compter. Un vrai `count(*)` par
--  table, pas l'estimation des statistiques, qui peut être fausse juste après
--  une restauration.
--
--  Sortie : « table|lignes », une ligne par table, dans l'ordre alphabétique.
-- =============================================================================

SELECT table_name || '|' ||
       (xpath('/row/n/text()',
              query_to_xml(format('SELECT count(*) AS n FROM %I.%I', table_schema, table_name),
                           false, true, '')))[1]::text
FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_type = 'BASE TABLE'
ORDER BY table_name;
