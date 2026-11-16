-- =============================================================================
--  Lot « Variable » · étape 6 — Validation mensuelle pour la paie
-- =============================================================================
--  Un mois validé est figé et ne se rouvre jamais ; une correction passe par
--  une régularisation le mois suivant. Valider demande VALIDER_VARIABLES,
--  donnée au seul COSMIC FOUNDER par défaut.
-- =============================================================================

CREATE TABLE "validations_variables" (
    "id" TEXT NOT NULL,
    "mois" TEXT NOT NULL,
    "valideLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "valideParId" TEXT,
    "totalCentimes" INTEGER NOT NULL,

    CONSTRAINT "validations_variables_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "lignes_variables_validees" (
    "id" TEXT NOT NULL,
    "validationId" TEXT NOT NULL,
    "utilisateurId" TEXT NOT NULL,
    "cle" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "compte" TEXT,
    "consultant" TEXT,
    "posteId" TEXT,
    "baremeId" TEXT,
    "montantCentimes" INTEGER NOT NULL,
    "regularisation" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "lignes_variables_validees_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "validations_variables_mois_key" ON "validations_variables"("mois");
CREATE UNIQUE INDEX "lignes_variables_validees_validationId_utilisateurId_cle_key" ON "lignes_variables_validees"("validationId", "utilisateurId", "cle");
CREATE INDEX "lignes_variables_validees_utilisateurId_cle_idx" ON "lignes_variables_validees"("utilisateurId", "cle");
CREATE INDEX "lignes_variables_validees_baremeId_idx" ON "lignes_variables_validees"("baremeId");

ALTER TABLE "validations_variables" ADD CONSTRAINT "validations_variables_valideParId_fkey" FOREIGN KEY ("valideParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "lignes_variables_validees" ADD CONSTRAINT "lignes_variables_validees_validationId_fkey" FOREIGN KEY ("validationId") REFERENCES "validations_variables"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "lignes_variables_validees" ADD CONSTRAINT "lignes_variables_validees_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "utilisateurs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_vv_' || md5(h."id"), h."id", 'VALIDER_VARIABLES'
FROM "habilitations" h
WHERE h."code" = 'COSMIC_FOUNDER'
ON CONFLICT ("habilitationId", "permission") DO NOTHING;
