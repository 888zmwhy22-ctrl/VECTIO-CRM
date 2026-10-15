-- AlterTable
ALTER TABLE "utilisateurs" ADD COLUMN     "agenceId" TEXT,
ADD COLUMN     "responsableId" TEXT;

-- CreateTable
CREATE TABLE "agences" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "entite" TEXT NOT NULL DEFAULT 'mistral',
    "responsableId" TEXT,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "agences_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "agences_actif_idx" ON "agences"("actif");

-- CreateIndex
CREATE UNIQUE INDEX "agences_nom_entite_key" ON "agences"("nom", "entite");

-- CreateIndex
CREATE INDEX "utilisateurs_responsableId_idx" ON "utilisateurs"("responsableId");

-- CreateIndex
CREATE INDEX "utilisateurs_agenceId_idx" ON "utilisateurs"("agenceId");

-- AddForeignKey
ALTER TABLE "agences" ADD CONSTRAINT "agences_responsableId_fkey" FOREIGN KEY ("responsableId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "utilisateurs" ADD CONSTRAINT "utilisateurs_responsableId_fkey" FOREIGN KEY ("responsableId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "utilisateurs" ADD CONSTRAINT "utilisateurs_agenceId_fkey" FOREIGN KEY ("agenceId") REFERENCES "agences"("id") ON DELETE SET NULL ON UPDATE CASCADE;

