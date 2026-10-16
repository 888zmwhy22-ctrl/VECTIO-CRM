-- AlterTable
ALTER TABLE "activites" ADD COLUMN     "etapeBusiness" TEXT;

-- CreateIndex
CREATE INDEX "activites_etapeBusiness_dateActivite_idx" ON "activites"("etapeBusiness", "dateActivite");
