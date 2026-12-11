-- 11/12/2026 : la liste « Déjà rencontré », où un P+ range le contact.
-- ADDITIVE : une colonne facultative, un index. Aucune donnée touchée.
ALTER TABLE "listes" ADD COLUMN "role" TEXT;

-- Au plus UNE liste d'un rôle donné par personne (une seule « Déjà rencontré »
-- chacun). Partiel : les listes ordinaires (rôle vide) n'y entrent pas.
CREATE UNIQUE INDEX "listes_role_par_personne" ON "listes" ("creeParId", "role")
  WHERE "role" IS NOT NULL;
