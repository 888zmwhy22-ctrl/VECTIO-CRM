-- AlterTable
ALTER TABLE "taches" ADD COLUMN     "alerteJours" INTEGER,
ADD COLUMN     "missionId" TEXT;

-- CreateIndex
CREATE INDEX "taches_missionId_idx" ON "taches"("missionId");

-- CreateIndex
CREATE UNIQUE INDEX "taches_missionId_alerteJours_key" ON "taches"("missionId", "alerteJours");

-- AddForeignKey
ALTER TABLE "taches" ADD CONSTRAINT "taches_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "missions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

