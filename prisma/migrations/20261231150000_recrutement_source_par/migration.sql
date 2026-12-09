-- =============================================================================
--  Recrutement : qui a sourcé, d'où vient le candidat (décision de Louis du
--  09/12/2026). Additive : rien n'est retiré ni modifié, sauf le REMPLISSAGE
--  de « Sourcé par » sur les fiches existantes, journalisé ligne par ligne.
-- =============================================================================

-- 1. « Sourcé par » et la cooptation.
ALTER TABLE "candidats" ADD COLUMN "sourceParId" TEXT;
ALTER TABLE "candidats" ADD COLUMN "coopteParUtilisateurId" TEXT;
ALTER TABLE "candidats" ADD COLUMN "coopteParCandidatId" TEXT;
ALTER TABLE "candidats" ADD COLUMN "coopteParNom" TEXT;

CREATE INDEX "candidats_sourceParId_idx" ON "candidats"("sourceParId");
CREATE INDEX "candidats_source_idx" ON "candidats"("source");

ALTER TABLE "candidats" ADD CONSTRAINT "candidats_sourceParId_fkey" FOREIGN KEY ("sourceParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "candidats" ADD CONSTRAINT "candidats_coopteParUtilisateurId_fkey" FOREIGN KEY ("coopteParUtilisateurId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "candidats" ADD CONSTRAINT "candidats_coopteParCandidatId_fkey" FOREIGN KEY ("coopteParCandidatId") REFERENCES "candidats"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 2. Les candidats existants : « Sourcé par » = le porteur d'aujourd'hui,
--    marqué « repris » au journal (origine MIGRATION, sans auteur).
INSERT INTO "journal_modifications"
    ("id", "evenementId", "objet", "objetId", "action", "champ", "ancienneValeur", "nouvelleValeur", "origine", "auteurId", "creeLe")
SELECT 'jrn_srcpar_' || md5(c."id"), 'evt_srcpar_' || md5(c."id"), 'CANDIDAT', c."id", 'MODIFICATION',
       'sourceParId', NULL, c."proprietaireId", 'MIGRATION', NULL, CURRENT_TIMESTAMP
FROM "candidats" c
WHERE c."proprietaireId" IS NOT NULL AND c."sourceParId" IS NULL;

UPDATE "candidats" SET "sourceParId" = "proprietaireId"
WHERE "proprietaireId" IS NOT NULL AND "sourceParId" IS NULL;

-- 3. Les sources, réglables par les Founders. « Job board » reste, ARCHIVÉ :
--    les fiches qui le portent le gardent, à reclasser à la main.
CREATE TABLE "sources_candidat" (
    "code" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "archiveLe" TIMESTAMP(3),
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sources_candidat_pkey" PRIMARY KEY ("code")
);

INSERT INTO "sources_candidat" ("code", "libelle", "ordre", "archiveLe", "modifieLe") VALUES
    ('LINKEDIN', 'LinkedIn', 10, NULL, CURRENT_TIMESTAMP),
    ('MALT', 'Malt', 20, NULL, CURRENT_TIMESTAMP),
    ('COLLECTIVE', 'Collective', 30, NULL, CURRENT_TIMESTAMP),
    ('HELLOWORK', 'HelloWork', 40, NULL, CURRENT_TIMESTAMP),
    ('APEC', 'APEC', 50, NULL, CURRENT_TIMESTAMP),
    ('INDEED', 'Indeed', 60, NULL, CURRENT_TIMESTAMP),
    ('WTTJ', 'Welcome to the Jungle', 70, NULL, CURRENT_TIMESTAMP),
    ('FREE_WORK', 'Free-Work', 80, NULL, CURRENT_TIMESTAMP),
    ('CANDIDATURE', 'Candidature spontanée', 90, NULL, CURRENT_TIMESTAMP),
    ('COOPTATION', 'Cooptation', 100, NULL, CURRENT_TIMESTAMP),
    ('RESEAU', 'Réseau personnel', 110, NULL, CURRENT_TIMESTAMP),
    ('SALON', 'Salon / école', 120, NULL, CURRENT_TIMESTAMP),
    ('VIVIER_INTERNE', 'Vivier interne', 130, NULL, CURRENT_TIMESTAMP),
    ('AUTRE', 'Autre', 140, NULL, CURRENT_TIMESTAMP),
    ('JOBBOARD', 'Job board', 900, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO NOTHING;

-- 4. La permission, aux deux Founders (habilitation verrouillée et Founder).
INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_srcp_' || md5(h."id" || 'GERER_SOURCING'), h."id", 'GERER_SOURCING'
FROM "habilitations" h
WHERE h."verrouillee" = true OR h."code" = 'FOUNDER'
ON CONFLICT ("habilitationId", "permission") DO NOTHING;
