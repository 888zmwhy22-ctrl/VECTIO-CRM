-- Départ d'un utilisateur : l'anonymisation d'une fiche désactivée (RGPD).
-- Trois colonnes, toutes vides par défaut : aucune fiche existante n'est
-- touchée.
ALTER TABLE "utilisateurs" ADD COLUMN "anonymiseLe" TIMESTAMP(3);
ALTER TABLE "utilisateurs" ADD COLUMN "anonymiseParId" TEXT;
ALTER TABLE "utilisateurs" ADD COLUMN "numeroAnonyme" INTEGER;

CREATE UNIQUE INDEX "utilisateurs_numeroAnonyme_key" ON "utilisateurs"("numeroAnonyme");

ALTER TABLE "utilisateurs" ADD CONSTRAINT "utilisateurs_anonymiseParId_fkey"
  FOREIGN KEY ("anonymiseParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
