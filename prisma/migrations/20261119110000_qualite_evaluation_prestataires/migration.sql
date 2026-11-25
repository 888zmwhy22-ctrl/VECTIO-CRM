-- =============================================================================
--  Lot « Qualité ISO 9001 », sous-lot Q3a — évaluation des prestataires (8.4)
-- =============================================================================
--  ADDITIVE : grilles d'évaluation versionnées et leurs critères, évaluations
--  et leurs notes. La grille n° 1 est celle proposée au plan du lot (validé
--  par Louis le 19/11/2026) : cinq critères, que l'écran
--  Administration › Qualité permet de remplacer par une nouvelle version.
-- =============================================================================

-- CreateTable
CREATE TABLE "grilles_evaluation" (
    "id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "effetLe" TIMESTAMP(3) NOT NULL,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "creeParId" TEXT,

    CONSTRAINT "grilles_evaluation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "criteres_evaluation" (
    "id" TEXT NOT NULL,
    "grilleId" TEXT NOT NULL,
    "ordre" INTEGER NOT NULL,
    "libelle" TEXT NOT NULL,
    "aide" TEXT,

    CONSTRAINT "criteres_evaluation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "evaluations_prestataires" (
    "id" TEXT NOT NULL,
    "candidatId" TEXT NOT NULL,
    "missionId" TEXT,
    "grilleId" TEXT NOT NULL,
    "motif" TEXT NOT NULL,
    "evalueeLe" TIMESTAMP(3) NOT NULL,
    "evaluateurId" TEXT,
    "conclusion" TEXT NOT NULL,
    "commentaire" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    "archiveLe" TIMESTAMP(3),
    "archiveParId" TEXT,

    CONSTRAINT "evaluations_prestataires_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notes_evaluation" (
    "id" TEXT NOT NULL,
    "evaluationId" TEXT NOT NULL,
    "critereId" TEXT NOT NULL,
    "note" INTEGER NOT NULL,

    CONSTRAINT "notes_evaluation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "grilles_evaluation_version_key" ON "grilles_evaluation"("version");

-- CreateIndex
CREATE UNIQUE INDEX "criteres_evaluation_grilleId_ordre_key" ON "criteres_evaluation"("grilleId", "ordre");

-- CreateIndex
CREATE INDEX "evaluations_prestataires_candidatId_idx" ON "evaluations_prestataires"("candidatId");

-- CreateIndex
CREATE INDEX "evaluations_prestataires_missionId_idx" ON "evaluations_prestataires"("missionId");

-- CreateIndex
CREATE INDEX "evaluations_prestataires_evalueeLe_idx" ON "evaluations_prestataires"("evalueeLe");

-- CreateIndex
CREATE INDEX "evaluations_prestataires_archiveLe_idx" ON "evaluations_prestataires"("archiveLe");

-- CreateIndex
CREATE UNIQUE INDEX "notes_evaluation_evaluationId_critereId_key" ON "notes_evaluation"("evaluationId", "critereId");

-- AddForeignKey
ALTER TABLE "grilles_evaluation" ADD CONSTRAINT "grilles_evaluation_creeParId_fkey" FOREIGN KEY ("creeParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "criteres_evaluation" ADD CONSTRAINT "criteres_evaluation_grilleId_fkey" FOREIGN KEY ("grilleId") REFERENCES "grilles_evaluation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluations_prestataires" ADD CONSTRAINT "evaluations_prestataires_candidatId_fkey" FOREIGN KEY ("candidatId") REFERENCES "candidats"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluations_prestataires" ADD CONSTRAINT "evaluations_prestataires_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "missions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluations_prestataires" ADD CONSTRAINT "evaluations_prestataires_grilleId_fkey" FOREIGN KEY ("grilleId") REFERENCES "grilles_evaluation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluations_prestataires" ADD CONSTRAINT "evaluations_prestataires_evaluateurId_fkey" FOREIGN KEY ("evaluateurId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluations_prestataires" ADD CONSTRAINT "evaluations_prestataires_archiveParId_fkey" FOREIGN KEY ("archiveParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notes_evaluation" ADD CONSTRAINT "notes_evaluation_evaluationId_fkey" FOREIGN KEY ("evaluationId") REFERENCES "evaluations_prestataires"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notes_evaluation" ADD CONSTRAINT "notes_evaluation_critereId_fkey" FOREIGN KEY ("critereId") REFERENCES "criteres_evaluation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


INSERT INTO "grilles_evaluation" ("id", "version", "effetLe", "creeLe")
VALUES ('grille_evaluation_v1', 1, '2026-01-01 00:00:00', CURRENT_TIMESTAMP)
ON CONFLICT DO NOTHING;

INSERT INTO "criteres_evaluation" ("id", "grilleId", "ordre", "libelle", "aide") VALUES
  ('critere_v1_1', 'grille_evaluation_v1', 1, 'Qualité du travail', 'Ce qui a été livré répond-il à ce qui était attendu ?'),
  ('critere_v1_2', 'grille_evaluation_v1', 2, 'Respect des délais', NULL),
  ('critere_v1_3', 'grille_evaluation_v1', 3, 'Communication', 'Avec le client comme avec VECTIO.'),
  ('critere_v1_4', 'grille_evaluation_v1', 4, 'Respect des règles du client', 'Sécurité, confidentialité, horaires, usages.'),
  ('critere_v1_5', 'grille_evaluation_v1', 5, 'Suivi administratif', 'CRA et factures à l''heure et justes.')
ON CONFLICT DO NOTHING;
