-- Lot 10b : l'accueil du consultant chez le client, dernier point de la
-- checklist du D+ dans « Ma journée ». Une date plutôt qu'une case : elle dit
-- QUAND on l'a confirmé, et une colonne vide reste « à confirmer ».
ALTER TABLE "missions" ADD COLUMN "accueilClientConfirmeLe" TIMESTAMP(3);
