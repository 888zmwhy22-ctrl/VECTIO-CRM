-- =============================================================================
--  Lot « Variable » — Primes payées devenues non dues
-- =============================================================================
--  Plus de régularisation négative automatique : la validation signale, une
--  personne décide (reprendre ou non, motif obligatoire). Une reprise se
--  déduit du variable à venir, jamais au-delà, et le reste se reporte.
-- =============================================================================

CREATE TABLE "reprises_variables" (
    "id" TEXT NOT NULL,
    "utilisateurId" TEXT NOT NULL,
    "cle" TEXT NOT NULL,
    "decision" TEXT NOT NULL,
    "montantCentimes" INTEGER NOT NULL,
    "payeCentimes" INTEGER NOT NULL,
    "motif" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "compte" TEXT,
    "consultant" TEXT,
    "decideParId" TEXT,
    "decideLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reprises_variables_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "reprises_variables_utilisateurId_cle_payeCentimes_key" ON "reprises_variables"("utilisateurId", "cle", "payeCentimes");
CREATE INDEX "reprises_variables_utilisateurId_idx" ON "reprises_variables"("utilisateurId");

ALTER TABLE "reprises_variables" ADD CONSTRAINT "reprises_variables_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "utilisateurs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reprises_variables" ADD CONSTRAINT "reprises_variables_decideParId_fkey" FOREIGN KEY ("decideParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Le motif d'une ligne « Reprise », recopié dans le fichier de paie.
ALTER TABLE "lignes_variables_validees" ADD COLUMN "motif" TEXT;
