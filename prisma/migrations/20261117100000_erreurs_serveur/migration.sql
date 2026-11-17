-- =============================================================================
--  Journal des erreurs serveur — audit avant mise en ligne du 16/11/2026 (I13)
-- =============================================================================
--  ADDITIVE : une table nouvelle, deux index, et une permission de plus sur
--  l'habilitation COSMIC FOUNDER — qui porte, par définition, toutes les
--  permissions du catalogue. Rien n'est lu ni modifié ailleurs.
-- =============================================================================

CREATE TABLE "erreurs_serveur" (
    "id" TEXT NOT NULL,
    "identifiant" TEXT NOT NULL,
    "survenueLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "route" TEXT NOT NULL,
    "chemin" TEXT NOT NULL,
    "methode" TEXT NOT NULL,
    "typeRoute" TEXT NOT NULL,
    "utilisateurId" TEXT,
    "typeErreur" TEXT NOT NULL,
    "code" TEXT,
    "message" TEXT NOT NULL,
    "pile" TEXT,

    CONSTRAINT "erreurs_serveur_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "erreurs_serveur_survenueLe_idx" ON "erreurs_serveur"("survenueLe");
CREATE INDEX "erreurs_serveur_identifiant_idx" ON "erreurs_serveur"("identifiant");

INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_ce_' || md5(h."id"), h."id", 'CONSULTER_ERREURS'
FROM "habilitations" h
WHERE h."code" = 'COSMIC_FOUNDER'
ON CONFLICT ("habilitationId", "permission") DO NOTHING;
