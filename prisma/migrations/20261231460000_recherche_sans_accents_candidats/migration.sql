-- =============================================================================
--  Recherche des candidats insensible aux accents (22/12/2026)
-- =============================================================================
--  « metrologie » trouve « Métrologie ». Même mécanisme, à la lettre, que
--  `20261231360000_recherche_sans_accents` : une colonne GÉNÉRÉE (STORED),
--  minuscules, accents retirés par `translate` (PostgreSQL de base, aucune
--  extension), la même table de correspondance que `sansAccents`
--  (`src/lib/utils.ts`), confrontée par un test. Le code ne l'écrit jamais ;
--  l'anonymisation, qui vide l'identité, la vide du même coup.
--  ADDITIVE : une colonne ajoutée, rien de retiré.
-- =============================================================================

ALTER TABLE "candidats" ADD COLUMN "rechercheSansAccents" TEXT
  GENERATED ALWAYS AS (replace(replace(translate(lower(coalesce("prenom", '') || ' ' || coalesce("nom", '') || ' ' || coalesce("email", '') || ' ' || coalesce("titre", '') || ' ' || coalesce("competences", '') || ' ' || coalesce("nationalite", '')), 'àáâãäåāăąçćčďđèéêëēėęěìíîïīįłñńňòóôõöøōőŕřśšşťţùúûüūůűųýÿžźż', 'aaaaaaaaacccddeeeeeeeeiiiiiilnnnoooooooorrsssttuuuuuuuuyyzzz'), 'œ', 'oe'), 'æ', 'ae')) STORED;
