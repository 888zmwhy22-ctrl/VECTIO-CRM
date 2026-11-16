-- =============================================================================
--  Lot « Variable » · étape 5 — Trace des consultations du variable
-- =============================================================================
--  Consulter le variable d'une autre personne laisse une ligne au journal
--  général : une par lecteur, personne regardée et jour. La garantie vient de
--  la BASE — un index unique PARTIEL, que Prisma ne sait pas décrire et qui
--  ne vit donc qu'ici.
-- =============================================================================

CREATE UNIQUE INDEX "journal_une_consultation_variable_par_jour"
  ON "journal_modifications" ("objetId", "auteurId", "nouvelleValeur")
  WHERE "action" = 'CONSULTATION_VARIABLE';
