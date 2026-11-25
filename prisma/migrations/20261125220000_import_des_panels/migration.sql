-- =============================================================================
--  Correctif « import des panels de prospection » (25/11/2026)
-- =============================================================================
--  ADDITIVE : deux colonnes sur `contacts` (mobile personnel, enrichissement
--  tenté sans résultat), une sur `imports` (compte rendu chiffré), et la
--  table des correspondances « valeur de la colonne BM → collaborateur »,
--  mémorisées d'un import à l'autre. Rien n'est recopié ni effacé.
-- =============================================================================

-- AlterTable
ALTER TABLE "contacts" ADD COLUMN     "enrichiSansResultatLe" TIMESTAMP(3),
ADD COLUMN     "mobilePerso" TEXT;

-- AlterTable
ALTER TABLE "imports" ADD COLUMN     "bilanJson" TEXT;

-- CreateTable
CREATE TABLE "correspondances_responsables_import" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "utilisateurId" TEXT,
    "modifieParId" TEXT,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "correspondances_responsables_import_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "correspondances_responsables_import_code_key" ON "correspondances_responsables_import"("code");

-- CreateIndex
CREATE INDEX "correspondances_responsables_import_utilisateurId_idx" ON "correspondances_responsables_import"("utilisateurId");

-- CreateIndex
CREATE INDEX "correspondances_responsables_import_modifieParId_idx" ON "correspondances_responsables_import"("modifieParId");

-- AddForeignKey
ALTER TABLE "correspondances_responsables_import" ADD CONSTRAINT "correspondances_responsables_import_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "correspondances_responsables_import" ADD CONSTRAINT "correspondances_responsables_import_modifieParId_fkey" FOREIGN KEY ("modifieParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

