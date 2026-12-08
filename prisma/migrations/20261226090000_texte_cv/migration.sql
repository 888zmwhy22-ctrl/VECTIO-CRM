-- Lot « Recherche de profils par l'IA » : le texte lu dans un CV.
-- Une colonne ajoutée, rien d'effacé (audit I9).
ALTER TABLE "documents" ADD COLUMN "texteCv" TEXT;
