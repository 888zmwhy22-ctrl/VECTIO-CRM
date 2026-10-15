-- =============================================================================
--  Bases créées au PREMIER démarrage du conteneur PostgreSQL
-- =============================================================================
--  `vectio_dev` est créée par la variable POSTGRES_DB du `docker-compose.yml`.
--  Il en faut une seconde, pour les tests : `npm test` recrée entièrement son
--  schéma à chaque lancement, ce qui effacerait les données de développement
--  si les deux partageaient la même base.
--
--  Ce fichier n'est rejoué que si le volume de données est vide. Après un
--  `docker compose down -v`, donc — pas à chaque démarrage.
-- =============================================================================

CREATE DATABASE vectio_test OWNER vectio;
