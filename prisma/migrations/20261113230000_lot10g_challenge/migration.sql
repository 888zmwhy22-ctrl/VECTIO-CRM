-- =============================================================================
--  Lot 10g — Challenge
-- =============================================================================
--  1. Les challenges, leur barème, leurs équipes et participants, et le
--     classement figé à la clôture.
--  2. Une permission : « Créer et gérer les challenges », donnée au seul
--     COSMIC FOUNDER (activable ensuite pour un FOUNDER depuis l'écran des
--     habilitations — ce n'est pas à cette migration de le décider pour lui).
-- =============================================================================


-- CreateTable
CREATE TABLE "challenges" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "creeParId" TEXT,
    "entite" TEXT NOT NULL,
    "visibilite" TEXT NOT NULL DEFAULT 'PRIVE',
    "mode" TEXT NOT NULL DEFAULT 'INDIVIDUEL',
    "calculEquipe" TEXT,
    "periodeType" TEXT NOT NULL,
    "periodeDebut" TEXT NOT NULL,
    "periodeFin" TEXT,
    "recompense" TEXT,
    "clotureLe" TIMESTAMP(3),
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    "archiveLe" TIMESTAMP(3),
    "archiveParId" TEXT,

    CONSTRAINT "challenges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "challenge_indicateurs" (
    "id" TEXT NOT NULL,
    "challengeId" TEXT NOT NULL,
    "indicateur" TEXT NOT NULL,
    "points" INTEGER NOT NULL DEFAULT 1,
    "prospectsSeulement" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "challenge_indicateurs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "challenge_equipes" (
    "id" TEXT NOT NULL,
    "challengeId" TEXT NOT NULL,
    "nom" TEXT NOT NULL,

    CONSTRAINT "challenge_equipes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "challenge_equipe_membres" (
    "id" TEXT NOT NULL,
    "challengeId" TEXT NOT NULL,
    "equipeId" TEXT NOT NULL,
    "utilisateurId" TEXT NOT NULL,

    CONSTRAINT "challenge_equipe_membres_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "challenge_participants" (
    "id" TEXT NOT NULL,
    "challengeId" TEXT NOT NULL,
    "utilisateurId" TEXT NOT NULL,

    CONSTRAINT "challenge_participants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "challenge_classements_figes" (
    "id" TEXT NOT NULL,
    "challengeId" TEXT NOT NULL,
    "rang" INTEGER NOT NULL,
    "cibleType" TEXT NOT NULL,
    "cibleId" TEXT NOT NULL,
    "cibleNom" TEXT NOT NULL,
    "points" INTEGER,
    "valeurCentimes" INTEGER,

    CONSTRAINT "challenge_classements_figes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "challenge_classements_figes_details" (
    "id" TEXT NOT NULL,
    "classementId" TEXT NOT NULL,
    "indicateur" TEXT NOT NULL,
    "valeur" INTEGER NOT NULL,

    CONSTRAINT "challenge_classements_figes_details_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "challenges_visibilite_archiveLe_idx" ON "challenges"("visibilite", "archiveLe");

-- CreateIndex
CREATE UNIQUE INDEX "challenge_indicateurs_challengeId_indicateur_key" ON "challenge_indicateurs"("challengeId", "indicateur");

-- CreateIndex
CREATE UNIQUE INDEX "challenge_equipes_challengeId_nom_key" ON "challenge_equipes"("challengeId", "nom");

-- CreateIndex
CREATE UNIQUE INDEX "challenge_equipe_membres_challengeId_utilisateurId_key" ON "challenge_equipe_membres"("challengeId", "utilisateurId");

-- CreateIndex
CREATE INDEX "challenge_equipe_membres_equipeId_idx" ON "challenge_equipe_membres"("equipeId");

-- CreateIndex
CREATE UNIQUE INDEX "challenge_participants_challengeId_utilisateurId_key" ON "challenge_participants"("challengeId", "utilisateurId");

-- CreateIndex
CREATE UNIQUE INDEX "challenge_classements_figes_challengeId_rang_cibleId_key" ON "challenge_classements_figes"("challengeId", "rang", "cibleId");

-- CreateIndex
CREATE INDEX "challenge_classements_figes_challengeId_idx" ON "challenge_classements_figes"("challengeId");

-- CreateIndex
CREATE UNIQUE INDEX "challenge_classements_figes_details_classementId_indicateu_key" ON "challenge_classements_figes_details"("classementId", "indicateur");

-- AddForeignKey
ALTER TABLE "challenges" ADD CONSTRAINT "challenges_creeParId_fkey" FOREIGN KEY ("creeParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "challenges" ADD CONSTRAINT "challenges_archiveParId_fkey" FOREIGN KEY ("archiveParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "challenge_indicateurs" ADD CONSTRAINT "challenge_indicateurs_challengeId_fkey" FOREIGN KEY ("challengeId") REFERENCES "challenges"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "challenge_equipes" ADD CONSTRAINT "challenge_equipes_challengeId_fkey" FOREIGN KEY ("challengeId") REFERENCES "challenges"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "challenge_equipe_membres" ADD CONSTRAINT "challenge_equipe_membres_challengeId_fkey" FOREIGN KEY ("challengeId") REFERENCES "challenges"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "challenge_equipe_membres" ADD CONSTRAINT "challenge_equipe_membres_equipeId_fkey" FOREIGN KEY ("equipeId") REFERENCES "challenge_equipes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "challenge_equipe_membres" ADD CONSTRAINT "challenge_equipe_membres_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "utilisateurs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "challenge_participants" ADD CONSTRAINT "challenge_participants_challengeId_fkey" FOREIGN KEY ("challengeId") REFERENCES "challenges"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "challenge_participants" ADD CONSTRAINT "challenge_participants_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "utilisateurs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "challenge_classements_figes" ADD CONSTRAINT "challenge_classements_figes_challengeId_fkey" FOREIGN KEY ("challengeId") REFERENCES "challenges"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "challenge_classements_figes_details" ADD CONSTRAINT "challenge_classements_figes_details_classementId_fkey" FOREIGN KEY ("classementId") REFERENCES "challenge_classements_figes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Créer et gérer les challenges : seul le COSMIC FOUNDER par défaut
-- (activable ensuite pour un FOUNDER depuis l'écran des habilitations).
INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_gc_' || md5(h."id"), h."id", 'GERER_CHALLENGES'
FROM "habilitations" h
WHERE h."code" = 'COSMIC_FOUNDER'
ON CONFLICT ("habilitationId", "permission") DO NOTHING;
