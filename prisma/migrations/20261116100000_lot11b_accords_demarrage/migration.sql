-- =============================================================================
--  Lot 11b — Accords de démarrage
-- =============================================================================
--  Un démarrage (R+ → RH+ → D+) peut être fait par le BM qui porte la mission,
--  même quand le candidat est suivi par un autre. Si ce candidat est déjà
--  engagé ailleurs (RT actif sur un autre besoin, autre mission à démarrer ou
--  en cours), le D+ attend un ACCORD de qui le suit ou de sa ligne
--  hiérarchique. Une demande et sa décision sont une seule ligne, journalisée ;
--  rien ne se supprime.
-- =============================================================================

-- CreateTable
CREATE TABLE "accords_demarrage" (
    "id" TEXT NOT NULL,
    "missionId" TEXT NOT NULL,
    "statut" TEXT NOT NULL DEFAULT 'EN_ATTENTE',
    "conflits" TEXT NOT NULL,
    "motif" TEXT,
    "demandeParId" TEXT,
    "decideParId" TEXT,
    "decideLe" TIMESTAMP(3),
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "accords_demarrage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "accords_demarrage_missionId_statut_idx" ON "accords_demarrage"("missionId", "statut");

-- CreateIndex
CREATE INDEX "accords_demarrage_statut_idx" ON "accords_demarrage"("statut");

-- UNE SEULE DEMANDE EN ATTENTE PAR MISSION : une garantie de la base, pas une
-- promesse du code — deux clics simultanés sur « Demander l'accord » ne
-- créent pas deux demandes. Index PARTIEL : Prisma ne sait pas le décrire,
-- il vit donc seulement ici.
CREATE UNIQUE INDEX "accords_demarrage_une_attente_par_mission" ON "accords_demarrage"("missionId") WHERE "statut" = 'EN_ATTENTE';

-- AddForeignKey
ALTER TABLE "accords_demarrage" ADD CONSTRAINT "accords_demarrage_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "missions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accords_demarrage" ADD CONSTRAINT "accords_demarrage_demandeParId_fkey" FOREIGN KEY ("demandeParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accords_demarrage" ADD CONSTRAINT "accords_demarrage_decideParId_fkey" FOREIGN KEY ("decideParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
