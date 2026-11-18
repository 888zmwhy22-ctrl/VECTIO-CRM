-- =============================================================================
--  Lot 3b — Problèmes signalés et nouveautés de chaque version (18/11/2026)
-- =============================================================================
--  ADDITIVE :
--    - deux tables, `signalements` et `nouveautes` ;
--    - la dernière version dont chacun a fermé la bannière « Nouveautés » ;
--    - les deux permissions nouvelles, sur l'habilitation COSMIC FOUNDER, qui
--      porte toutes les permissions du catalogue.
-- =============================================================================

ALTER TABLE "utilisateurs" ADD COLUMN "nouveautesVues" TEXT;

CREATE TABLE "signalements" (
    "id" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "chemin" TEXT NOT NULL,
    "version" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "auteurId" TEXT,
    "traiteLe" TIMESTAMP(3),
    "traiteParId" TEXT,

    CONSTRAINT "signalements_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "signalements_creeLe_idx" ON "signalements"("creeLe");
CREATE INDEX "signalements_traiteLe_idx" ON "signalements"("traiteLe");

ALTER TABLE "signalements" ADD CONSTRAINT "signalements_auteurId_fkey"
  FOREIGN KEY ("auteurId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "signalements" ADD CONSTRAINT "signalements_traiteParId_fkey"
  FOREIGN KEY ("traiteParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "nouveautes" (
    "id" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "ligne1" TEXT NOT NULL,
    "ligne2" TEXT,
    "ligne3" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    "publieeParId" TEXT,

    CONSTRAINT "nouveautes_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "nouveautes_version_key" ON "nouveautes"("version");

ALTER TABLE "nouveautes" ADD CONSTRAINT "nouveautes_publieeParId_fkey"
  FOREIGN KEY ("publieeParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_cs_' || md5(h."id"), h."id", 'CONSULTER_SIGNALEMENTS'
FROM "habilitations" h
WHERE h."code" = 'COSMIC_FOUNDER'
ON CONFLICT ("habilitationId", "permission") DO NOTHING;

INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_pn_' || md5(h."id"), h."id", 'PUBLIER_NOUVEAUTES'
FROM "habilitations" h
WHERE h."code" = 'COSMIC_FOUNDER'
ON CONFLICT ("habilitationId", "permission") DO NOTHING;
