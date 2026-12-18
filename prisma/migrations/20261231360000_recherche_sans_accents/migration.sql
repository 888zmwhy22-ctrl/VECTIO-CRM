-- =============================================================================
--  Recherche insensible aux accents (18/12/2026, décision de Louis)
-- =============================================================================
--  « Neomi » trouve « Néomi ». Prisma ne sait pas appeler `unaccent` dans une
--  clause : PostgreSQL CALCULE donc lui-même, pour chaque fiche, une colonne
--  en minuscules et sans accents (GENERATED … STORED), que la recherche lit
--  (`contientTexte(mot, SANS_ACCENTS)`, `src/lib/utils.ts`). Aucune extension
--  n'est requise — `translate` est du PostgreSQL de base, et immuable —, donc
--  rien à demander au rôle de l'application chez l'hébergeur. La table de
--  correspondance est la même que `sansAccents` (`src/lib/utils.ts`), un test
--  les confronte. Le code n'écrit JAMAIS ces colonnes : la base les tient à
--  jour à chaque écriture, anonymisation comprise.
--  ADDITIVE : trois colonnes ajoutées, rien de retiré.
-- =============================================================================

ALTER TABLE "comptes" ADD COLUMN "nomSansAccents" TEXT
  GENERATED ALWAYS AS (replace(replace(translate(lower(coalesce("nom", '')), 'àáâãäåāăąçćčďđèéêëēėęěìíîïīįłñńňòóôõöøōőŕřśšşťţùúûüūůűųýÿžźż', 'aaaaaaaaacccddeeeeeeeeiiiiiilnnnoooooooorrsssttuuuuuuuuyyzzz'), 'œ', 'oe'), 'æ', 'ae')) STORED;

ALTER TABLE "comptes" ADD COLUMN "rechercheSansAccents" TEXT
  GENERATED ALWAYS AS (replace(replace(translate(lower(coalesce("nom", '') || ' ' || coalesce("secteur", '') || ' ' || coalesce("ville", '') || ' ' || coalesce("siren", '')), 'àáâãäåāăąçćčďđèéêëēėęěìíîïīįłñńňòóôõöøōőŕřśšşťţùúûüūůűųýÿžźż', 'aaaaaaaaacccddeeeeeeeeiiiiiilnnnoooooooorrsssttuuuuuuuuyyzzz'), 'œ', 'oe'), 'æ', 'ae')) STORED;

ALTER TABLE "contacts" ADD COLUMN "rechercheSansAccents" TEXT
  GENERATED ALWAYS AS (replace(replace(translate(lower(coalesce("prenom", '') || ' ' || coalesce("nom", '') || ' ' || coalesce("email", '') || ' ' || coalesce("intitulePoste", '')), 'àáâãäåāăąçćčďđèéêëēėęěìíîïīįłñńňòóôõöøōőŕřśšşťţùúûüūůűųýÿžźż', 'aaaaaaaaacccddeeeeeeeeiiiiiilnnnoooooooorrsssttuuuuuuuuyyzzz'), 'œ', 'oe'), 'æ', 'ae')) STORED;
