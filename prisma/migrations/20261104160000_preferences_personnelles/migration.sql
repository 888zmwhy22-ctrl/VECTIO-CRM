-- Lot 9a — les réglages personnels de « Mon profil ».
--
-- Deux colonnes, et aucune n'ouvre de droit : la page où l'on arrive en
-- ouvrant le CRM, et l'envie de voir l'interface cesser de bouger. Chacun ne
-- règle que les siennes.
--
-- `accueilPrefere` est VIDE par défaut, et c'est l'état juste : vide, on suit
-- la page d'accueil de son habilitation. Y recopier l'accueil de chacun à la
-- migration aurait figé un réglage que personne n'a demandé, et l'aurait
-- rendu insensible au changement d'habilitation.
ALTER TABLE "utilisateurs"
  ADD COLUMN "accueilPrefere" TEXT,
  ADD COLUMN "animationsReduites" BOOLEAN NOT NULL DEFAULT false;
