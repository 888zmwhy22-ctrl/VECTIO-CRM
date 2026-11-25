-- =============================================================================
--  Lot « Intelligence de compte » (IC1) — migration ADDITIVE
-- =============================================================================
--  Rien n'est retiré ni renommé (audit I9) : des colonnes facultatives ou à
--  valeur par défaut, deux tables neuves, et les directions attendues par
--  défaut. Ne pas appliquer à la base RÉELLE sans l'accord de Louis.
-- =============================================================================

-- AlterTable
ALTER TABLE "comptes" ADD COLUMN     "exceptionMarchesPublics" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "marchesPublics" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "contacts" ADD COLUMN     "familleDirection" TEXT,
ADD COLUMN     "relationDeclaree" TEXT,
ADD COLUMN     "roleInfluence" TEXT;

-- AlterTable
ALTER TABLE "parametres_pilotage" ADD COLUMN     "poidsBesoins" INTEGER NOT NULL DEFAULT 15,
ADD COLUMN     "poidsCouverture" INTEGER NOT NULL DEFAULT 15,
ADD COLUMN     "poidsDsi" INTEGER NOT NULL DEFAULT 10,
ADD COLUMN     "poidsNosGens" INTEGER NOT NULL DEFAULT 15,
ADD COLUMN     "poidsRelation" INTEGER NOT NULL DEFAULT 20,
ADD COLUMN     "poidsSignaux" INTEGER NOT NULL DEFAULT 25;

-- CreateTable
CREATE TABLE "experiences_candidats" (
    "id" TEXT NOT NULL,
    "candidatId" TEXT NOT NULL,
    "entreprise" TEXT NOT NULL,
    "entiteCitee" TEXT,
    "direction" TEXT,
    "familleDirection" TEXT,
    "debut" TEXT,
    "fin" TEXT,
    "role" TEXT,
    "compteId" TEXT,
    "interlocuteurNom" TEXT,
    "interlocuteurFonction" TEXT,
    "interlocuteurContactId" TEXT,
    "accordReference" TEXT NOT NULL DEFAULT 'A_DEMANDER',
    "accordReferenceLe" TIMESTAMP(3),
    "accordReferenceMoyen" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    "archiveLe" TIMESTAMP(3),
    "archiveParId" TEXT,

    CONSTRAINT "experiences_candidats_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "directions_attendues" (
    "famille" TEXT NOT NULL,
    "ordre" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "directions_attendues_pkey" PRIMARY KEY ("famille")
);

-- CreateIndex
CREATE INDEX "experiences_candidats_candidatId_idx" ON "experiences_candidats"("candidatId");

-- CreateIndex
CREATE INDEX "experiences_candidats_compteId_idx" ON "experiences_candidats"("compteId");

-- CreateIndex
CREATE INDEX "experiences_candidats_interlocuteurContactId_idx" ON "experiences_candidats"("interlocuteurContactId");

-- CreateIndex
CREATE INDEX "experiences_candidats_archiveLe_idx" ON "experiences_candidats"("archiveLe");

-- AddForeignKey
ALTER TABLE "experiences_candidats" ADD CONSTRAINT "experiences_candidats_candidatId_fkey" FOREIGN KEY ("candidatId") REFERENCES "candidats"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "experiences_candidats" ADD CONSTRAINT "experiences_candidats_compteId_fkey" FOREIGN KEY ("compteId") REFERENCES "comptes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "experiences_candidats" ADD CONSTRAINT "experiences_candidats_interlocuteurContactId_fkey" FOREIGN KEY ("interlocuteurContactId") REFERENCES "contacts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "experiences_candidats" ADD CONSTRAINT "experiences_candidats_archiveParId_fkey" FOREIGN KEY ("archiveParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Les directions attendues par défaut sur la carte d'un compte : celles où se
-- décide le recours à la prestation. Réglables ensuite (Réglages du pilotage).
INSERT INTO "directions_attendues" ("famille", "ordre") VALUES
  ('DIRECTION_GENERALE', 1),
  ('DSI', 2),
  ('DATA_DIGITAL', 3),
  ('ACHATS', 4),
  ('METIER', 5)
ON CONFLICT ("famille") DO NOTHING;
