-- =============================================================================
--  Objectifs : cohérence semaine, mois, année
-- =============================================================================
--  Un objectif annuel par personne, indicateur et année ; ses VERSIONS
--  (rythme exact par jour ouvré, en fraction d'entiers, à partir d'un jour) ;
--  le lundi de Pentecôte réglé année par année ; et le drapeau de la
--  conversion des objectifs du lot 10a, que l'ancienne table `objectifs`
--  garde intacts, en lecture seule. Aucune donnée n'est déplacée ici : la
--  conversion est un geste de l'Administration, avec aperçu.
-- =============================================================================

-- AlterTable
ALTER TABLE "parametres_pilotage" ADD COLUMN     "objectifsConvertisLe" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "objectifs_annuels" (
    "id" TEXT NOT NULL,
    "utilisateurId" TEXT NOT NULL,
    "annee" INTEGER NOT NULL,
    "indicateur" TEXT NOT NULL,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "objectifs_annuels_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "objectifs_rythmes" (
    "id" TEXT NOT NULL,
    "objectifId" TEXT NOT NULL,
    "appliqueDepuis" TEXT NOT NULL,
    "rythmeNumerateur" BIGINT,
    "rythmeDenominateur" BIGINT,
    "saisieNumerateur" BIGINT,
    "saisieDenominateur" BIGINT,
    "echelleSaisie" TEXT NOT NULL,
    "prospectsSeulement" BOOLEAN NOT NULL DEFAULT false,
    "origine" TEXT NOT NULL DEFAULT 'SAISIE',
    "fixeParId" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "objectifs_rythmes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "calendrier_annees" (
    "annee" INTEGER NOT NULL,
    "lundiPentecoteFerie" BOOLEAN NOT NULL DEFAULT true,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    "modifieParId" TEXT,

    CONSTRAINT "calendrier_annees_pkey" PRIMARY KEY ("annee")
);

-- CreateIndex
CREATE INDEX "objectifs_annuels_annee_idx" ON "objectifs_annuels"("annee");

-- CreateIndex
CREATE UNIQUE INDEX "objectifs_annuels_utilisateurId_annee_indicateur_key" ON "objectifs_annuels"("utilisateurId", "annee", "indicateur");

-- CreateIndex
CREATE UNIQUE INDEX "objectifs_rythmes_objectifId_appliqueDepuis_key" ON "objectifs_rythmes"("objectifId", "appliqueDepuis");

-- AddForeignKey
ALTER TABLE "objectifs_annuels" ADD CONSTRAINT "objectifs_annuels_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "utilisateurs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "objectifs_rythmes" ADD CONSTRAINT "objectifs_rythmes_objectifId_fkey" FOREIGN KEY ("objectifId") REFERENCES "objectifs_annuels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "objectifs_rythmes" ADD CONSTRAINT "objectifs_rythmes_fixeParId_fkey" FOREIGN KEY ("fixeParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calendrier_annees" ADD CONSTRAINT "calendrier_annees_modifieParId_fkey" FOREIGN KEY ("modifieParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

