-- Objectifs personnels à toutes les échelles (18/12/2026) : d'où vient la
-- part perso d'un mois — « DIVISION » (tapée au trimestre ou à l'année) ou
-- « SAISIE ». Vide = choisie avant ce lot, donc pour ce mois : protégée.
-- Additive : une colonne facultative, rien n'est réécrit.
ALTER TABLE "objectifs_mensuels" ADD COLUMN "originePartPerso" TEXT;
