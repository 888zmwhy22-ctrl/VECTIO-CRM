-- =============================================================================
--  Lot « Variable » · étape 2 — Barèmes versionnés et lettres d'objectifs
-- =============================================================================
--  Un barème est la VERSION des règles d'un poste à partir d'une date d'effet.
--  Ses composantes et ses paliers sont des colonnes, jamais du JSON (règle 2).
--  AUCUN BARÈME N'EST CRÉÉ ICI : en base réelle, les montants se saisissent à
--  l'écran ; seul le jeu de démonstration en pose.
-- =============================================================================

-- CreateTable
CREATE TABLE "baremes" (
    "id" TEXT NOT NULL,
    "posteId" TEXT NOT NULL,
    "dateEffet" TEXT NOT NULL,
    "modifieParId" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "baremes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "baremes_composantes" (
    "id" TEXT NOT NULL,
    "baremeId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "montantCentimes" INTEGER,
    "tauxCentiemes" INTEGER,
    "seuilCentimes" INTEGER,
    "joursAcquisition" INTEGER,
    "delaiMois" INTEGER,
    "seuilJours" INTEGER,

    CONSTRAINT "baremes_composantes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "baremes_paliers" (
    "id" TEXT NOT NULL,
    "composanteId" TEXT NOT NULL,
    "seuil" INTEGER NOT NULL,
    "montantCentimes" INTEGER,
    "tauxCentiemes" INTEGER,

    CONSTRAINT "baremes_paliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lettres_objectifs" (
    "id" TEXT NOT NULL,
    "utilisateurId" TEXT NOT NULL,
    "annee" INTEGER NOT NULL,
    "signeeLe" TEXT,
    "saisieParId" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lettres_objectifs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "baremes_posteId_dateEffet_key" ON "baremes"("posteId", "dateEffet");
CREATE UNIQUE INDEX "baremes_composantes_baremeId_type_key" ON "baremes_composantes"("baremeId", "type");
CREATE UNIQUE INDEX "baremes_paliers_composanteId_seuil_key" ON "baremes_paliers"("composanteId", "seuil");
CREATE UNIQUE INDEX "lettres_objectifs_utilisateurId_annee_key" ON "lettres_objectifs"("utilisateurId", "annee");

-- AddForeignKey
ALTER TABLE "baremes" ADD CONSTRAINT "baremes_posteId_fkey" FOREIGN KEY ("posteId") REFERENCES "postes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "baremes" ADD CONSTRAINT "baremes_modifieParId_fkey" FOREIGN KEY ("modifieParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "baremes_composantes" ADD CONSTRAINT "baremes_composantes_baremeId_fkey" FOREIGN KEY ("baremeId") REFERENCES "baremes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "baremes_paliers" ADD CONSTRAINT "baremes_paliers_composanteId_fkey" FOREIGN KEY ("composanteId") REFERENCES "baremes_composantes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "lettres_objectifs" ADD CONSTRAINT "lettres_objectifs_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "utilisateurs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "lettres_objectifs" ADD CONSTRAINT "lettres_objectifs_saisieParId_fkey" FOREIGN KEY ("saisieParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
