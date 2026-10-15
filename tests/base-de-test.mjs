/**
 * Adresse de la base de test, partagée par la configuration Vitest et la
 * préparation globale.
 *
 * POURQUOI UNE BASE À PART ET NON LA BASE DE DÉVELOPPEMENT : `npm test` recrée
 * toute la structure à chaque lancement et vide les tables entre chaque test.
 * Lancé sur `vectio_dev`, il effacerait le jeu de démonstration — et sur un
 * poste mal configuré, bien pire. `docker-compose.yml` crée donc deux bases.
 *
 * L'adresse est surchargeable par `DATABASE_URL_TEST` : l'intégration continue
 * fournit la sienne, celle du service PostgreSQL de la machine de build.
 */
export const URL_BASE_TEST =
  process.env.DATABASE_URL_TEST ?? "postgresql://vectio:vectio@localhost:5433/vectio_test";
