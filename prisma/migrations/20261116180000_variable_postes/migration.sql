-- =============================================================================
--  Lot « Variable » · étape 1 — Postes, poste de chacun, porteur au D+
-- =============================================================================
--  Un POSTE dit comment une personne est payée, à côté de l'habilitation qui
--  dit ce qu'elle peut faire. Le poste de chacun est DATÉ et s'empile.
--  Le porteur d'une mission est figé au D+ : c'est à lui que reviennent les
--  primes de ce démarrage, même si la mission change de mains ensuite.
-- =============================================================================

-- CreateTable
CREATE TABLE "postes" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "archiveLe" TIMESTAMP(3),
    "archiveParId" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "postes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "postes_utilisateurs" (
    "id" TEXT NOT NULL,
    "utilisateurId" TEXT NOT NULL,
    "posteId" TEXT,
    "du" TEXT NOT NULL,
    "fixeParId" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "postes_utilisateurs_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "missions" ADD COLUMN "porteurAuDPlusId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "postes_code_key" ON "postes"("code");
CREATE INDEX "postes_archiveLe_idx" ON "postes"("archiveLe");
CREATE UNIQUE INDEX "postes_utilisateurs_utilisateurId_du_key" ON "postes_utilisateurs"("utilisateurId", "du");
CREATE INDEX "postes_utilisateurs_posteId_idx" ON "postes_utilisateurs"("posteId");
CREATE INDEX "missions_porteurAuDPlusId_idx" ON "missions"("porteurAuDPlusId");

-- AddForeignKey
ALTER TABLE "missions" ADD CONSTRAINT "missions_porteurAuDPlusId_fkey" FOREIGN KEY ("porteurAuDPlusId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "postes" ADD CONSTRAINT "postes_archiveParId_fkey" FOREIGN KEY ("archiveParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "postes_utilisateurs" ADD CONSTRAINT "postes_utilisateurs_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "utilisateurs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "postes_utilisateurs" ADD CONSTRAINT "postes_utilisateurs_posteId_fkey" FOREIGN KEY ("posteId") REFERENCES "postes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "postes_utilisateurs" ADD CONSTRAINT "postes_utilisateurs_fixeParId_fkey" FOREIGN KEY ("fixeParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Les cinq postes de départ, dans les deux bases (copie de POSTES_INITIAUX,
-- `src/lib/postes.ts`). Renommables ensuite ; AUCUN barème n'est créé ici :
-- les montants se saisissent à l'écran.
INSERT INTO "postes" ("id", "code", "libelle", "ordre", "modifieLe") VALUES
  ('poste_alternant', 'ALTERNANT', 'Alternant', 10, CURRENT_TIMESTAMP),
  ('poste_business_manager', 'BUSINESS_MANAGER', 'Business Manager', 20, CURRENT_TIMESTAMP),
  ('poste_business_unit_manager', 'BUSINESS_UNIT_MANAGER', 'Business Unit Manager', 30, CURRENT_TIMESTAMP),
  ('poste_senior_business_unit_manager', 'SENIOR_BUSINESS_UNIT_MANAGER', 'Senior Business Unit Manager', 40, CURRENT_TIMESTAMP),
  ('poste_directeur', 'DIRECTEUR', 'Directeur', 50, CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO NOTHING;

-- Reprise : le porteur au D+ des missions déjà démarrées est leur porteur
-- actuel. Vérifié le 16/11/2026 sur la démo et la base réelle : aucune
-- mission démarrée n'a un porteur différent de celui de son besoin.
UPDATE "missions" SET "porteurAuDPlusId" = "proprietaireId"
WHERE "demarrageReelLe" IS NOT NULL AND "porteurAuDPlusId" IS NULL;

-- Gérer les postes et les barèmes : le COSMIC FOUNDER seul par défaut.
INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_gv_' || md5(h."id"), h."id", 'GERER_VARIABLES'
FROM "habilitations" h
WHERE h."code" = 'COSMIC_FOUNDER'
ON CONFLICT ("habilitationId", "permission") DO NOTHING;
