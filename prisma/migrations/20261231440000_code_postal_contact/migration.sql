-- Lot « Territoires », partie A (21/12/2026) : le code postal de la personne.
-- Additive : une colonne facultative, rien de recopié ni de deviné.
ALTER TABLE "contacts" ADD COLUMN "codePostal" TEXT;

-- Le filtre par département lit les deux premiers chiffres.
CREATE INDEX "contacts_codePostal_idx" ON "contacts"("codePostal");
