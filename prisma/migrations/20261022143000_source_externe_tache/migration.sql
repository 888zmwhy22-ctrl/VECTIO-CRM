-- D'où vient une tâche que personne n'a saisie, et l'identifiant du signal qui
-- l'a produite. L'unicité rend l'import du radar idempotent : un outil de
-- veille exporte des fenêtres qui se recouvrent, et réimporter la semaine
-- suivante ne doit pas remplir « À faire » de doublons.
--
-- La contrainte s'ajoute sans risque sur l'existant : toutes les tâches déjà
-- en base ont `sourceExterneId` à NULL, et PostgreSQL accepte autant de NULL
-- que l'on veut dans un index unique.

-- AlterTable
ALTER TABLE "taches" ADD COLUMN     "sourceExterne" TEXT,
ADD COLUMN     "sourceExterneId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "taches_sourceExterneId_key" ON "taches"("sourceExterneId");
