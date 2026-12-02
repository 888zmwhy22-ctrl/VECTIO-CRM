-- Lot « Moulinette TJM » (03/12/2026) : quatre réglages de plus dans les
-- paramètres financiers. Additive (audit I9) : les versions existantes
-- prennent les valeurs par défaut, qui ne changent aucun coût déjà calculé
-- (transport mensuel nul).

-- Transport payé au MOIS (le pass Navigo) : ramené à la journée, il
-- s'arrondirait à chaque jour et la moulinette inverse ne retomberait plus
-- sur le salaire de départ.
ALTER TABLE "parametres_financiers" ADD COLUMN "transportCentimesParMois" INTEGER NOT NULL DEFAULT 0;

-- Nombre de mois de salaire par an, en centièmes (12 → 1200, 13 → 1300).
ALTER TABLE "parametres_financiers" ADD COLUMN "moisDeSalaireCentiemes" INTEGER NOT NULL DEFAULT 1200;

-- Objectifs de marge par défaut de la moulinette, en centièmes de % du PRIX
-- DE VENTE (décision de Louis : 40 % salarié, 25 % freelance).
ALTER TABLE "parametres_financiers" ADD COLUMN "objectifMargeSalarieCentiemes" INTEGER NOT NULL DEFAULT 4000;
ALTER TABLE "parametres_financiers" ADD COLUMN "objectifMargeFreelanceCentiemes" INTEGER NOT NULL DEFAULT 2500;
