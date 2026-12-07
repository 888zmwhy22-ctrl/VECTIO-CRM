-- Lot S5 bis (« Simplification ») : le point hebdo part tout seul à son
-- échéance ; cette colonne le dit au n+1 (« envoyé automatiquement, non relu »).
-- Additive : aucune ligne existante ne change de sens (faux par défaut).
ALTER TABLE "points_hebdo" ADD COLUMN "envoiAutomatique" BOOLEAN NOT NULL DEFAULT false;
