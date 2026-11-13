-- =============================================================================
--  Lot 10f — Point hebdo
-- =============================================================================
--  1. Les points, leurs chiffres figés et leurs faits marquants (références).
--  2. Deux permissions, données aux habilitations livrées :
--     · remplir son point : tout le monde ;
--     · valider ceux de sa ligne : ceux qui encadrent (les mêmes que
--       « fixer les objectifs »).
--     Une habilitation composée depuis l'écran ne les reçoit pas : c'est à
--     son propriétaire de décider.
-- =============================================================================


-- CreateTable
CREATE TABLE "points_hebdo" (
    "id" TEXT NOT NULL,
    "utilisateurId" TEXT NOT NULL,
    "semaine" TEXT NOT NULL,
    "statut" TEXT NOT NULL DEFAULT 'A_REMPLIR',
    "reussites" TEXT,
    "blocages" TEXT,
    "priorites" TEXT,
    "envoyeLe" TIMESTAMP(3),
    "chiffresArretesLe" TIMESTAMP(3),
    "commentaire" TEXT,
    "commenteParId" TEXT,
    "valideLe" TIMESTAMP(3),
    "valideParId" TEXT,
    "valideALaPlaceDeId" TEXT,
    "nonConcerneMotif" TEXT,
    "nonConcernePrecision" TEXT,
    "nonConcerneParId" TEXT,
    "rouvertLe" TIMESTAMP(3),
    "rouvertParId" TEXT,
    "motifReouverture" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "points_hebdo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "points_hebdo_chiffres" (
    "id" TEXT NOT NULL,
    "pointId" TEXT NOT NULL,
    "indicateur" TEXT NOT NULL,
    "valeur" INTEGER NOT NULL,
    "dontProspects" INTEGER,
    "compare" INTEGER,
    "objectifCentiemes" INTEGER,
    "objectifDerive" BOOLEAN NOT NULL DEFAULT false,
    "prospectsSeulement" BOOLEAN NOT NULL DEFAULT false,
    "valeurPrecedente" INTEGER,

    CONSTRAINT "points_hebdo_chiffres_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "points_hebdo_faits" (
    "id" TEXT NOT NULL,
    "pointId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "objet" TEXT NOT NULL,
    "ficheId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "motif" TEXT,

    CONSTRAINT "points_hebdo_faits_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "points_hebdo_semaine_idx" ON "points_hebdo"("semaine");

-- CreateIndex
CREATE UNIQUE INDEX "points_hebdo_utilisateurId_semaine_key" ON "points_hebdo"("utilisateurId", "semaine");

-- CreateIndex
CREATE UNIQUE INDEX "points_hebdo_chiffres_pointId_indicateur_key" ON "points_hebdo_chiffres"("pointId", "indicateur");

-- CreateIndex
CREATE INDEX "points_hebdo_faits_pointId_idx" ON "points_hebdo_faits"("pointId");

-- AddForeignKey
ALTER TABLE "points_hebdo" ADD CONSTRAINT "points_hebdo_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "utilisateurs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "points_hebdo" ADD CONSTRAINT "points_hebdo_commenteParId_fkey" FOREIGN KEY ("commenteParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "points_hebdo" ADD CONSTRAINT "points_hebdo_valideParId_fkey" FOREIGN KEY ("valideParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "points_hebdo" ADD CONSTRAINT "points_hebdo_valideALaPlaceDeId_fkey" FOREIGN KEY ("valideALaPlaceDeId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "points_hebdo" ADD CONSTRAINT "points_hebdo_nonConcerneParId_fkey" FOREIGN KEY ("nonConcerneParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "points_hebdo" ADD CONSTRAINT "points_hebdo_rouvertParId_fkey" FOREIGN KEY ("rouvertParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "points_hebdo_chiffres" ADD CONSTRAINT "points_hebdo_chiffres_pointId_fkey" FOREIGN KEY ("pointId") REFERENCES "points_hebdo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "points_hebdo_faits" ADD CONSTRAINT "points_hebdo_faits_pointId_fkey" FOREIGN KEY ("pointId") REFERENCES "points_hebdo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Remplir son point hebdo : toutes les habilitations livrées.
INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_phr_' || md5(h."id"), h."id", 'POINT_HEBDO_REMPLIR'
FROM "habilitations" h
WHERE h."code" IN ('COSMIC_FOUNDER', 'FOUNDER', 'DIRECTEUR', 'RESPONSABLE', 'MANAGER', 'RECRUTEUR', 'ALTERNANT')
ON CONFLICT ("habilitationId", "permission") DO NOTHING;

-- Valider les points de sa ligne : ceux qui encadrent.
INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_phv_' || md5(h."id"), h."id", 'POINT_HEBDO_VALIDER'
FROM "habilitations" h
WHERE h."code" IN ('COSMIC_FOUNDER', 'FOUNDER', 'DIRECTEUR', 'RESPONSABLE', 'MANAGER')
ON CONFLICT ("habilitationId", "permission") DO NOTHING;
