-- Lot 10c : le mode appel consigne ce qu'a donné chaque appel, et le lieu
-- d'un rendez-vous pris au téléphone. Deux colonnes vides : aucun effet sur
-- les échanges existants.
ALTER TABLE "activites" ADD COLUMN "issueAppel" TEXT;
ALTER TABLE "activites" ADD COLUMN "lieu" TEXT;

-- Les filtres enregistrés de la base de prospection : des critères, jamais
-- des contacts (chacun les applique avec son périmètre).
CREATE TABLE "filtres_prospection" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "parametres" TEXT NOT NULL,
    "partage" TEXT NOT NULL DEFAULT 'PRIVE',
    "auteurId" TEXT NOT NULL,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "filtres_prospection_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "filtres_prospection_auteurId_idx" ON "filtres_prospection"("auteurId");

ALTER TABLE "filtres_prospection" ADD CONSTRAINT "filtres_prospection_auteurId_fkey" FOREIGN KEY ("auteurId") REFERENCES "utilisateurs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
