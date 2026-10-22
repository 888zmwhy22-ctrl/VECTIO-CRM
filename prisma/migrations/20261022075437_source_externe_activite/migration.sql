-- D'où vient un échange qui n'a pas été saisi à la main, et son identifiant
-- chez l'émetteur. L'unicité rend la remontée Outlook idempotente : relancer
-- deux fois ne double pas l'historique.
--
-- La contrainte s'ajoute sans risque sur l'existant : toutes les lignes déjà
-- en base ont `sourceExterneId` à NULL, et PostgreSQL accepte autant de NULL
-- que l'on veut dans un index unique.

-- AlterTable
ALTER TABLE "activites" ADD COLUMN     "sourceExterne" TEXT,
ADD COLUMN     "sourceExterneId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "activites_sourceExterneId_key" ON "activites"("sourceExterneId");
