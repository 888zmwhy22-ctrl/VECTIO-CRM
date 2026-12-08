-- Lot G (décision de Louis du 08/12/2026) : les animations de R+, D+ et
-- d'ouverture de compte. Une table de plus, et la permission
-- `GERER_ANIMATIONS` posée sur le COSMIC FOUNDER (habilitation verrouillée) et
-- le Founder livré. Additive : rien n'est retiré ni modifié.
CREATE TABLE "animations" (
    "id" TEXT NOT NULL,
    "evenement" TEXT NOT NULL,
    "nomFichier" TEXT NOT NULL,
    "typeMime" TEXT NOT NULL,
    "tailleOctets" INTEGER NOT NULL,
    "contenu" BYTEA NOT NULL,
    "deposeParId" TEXT,
    "retireLe" TIMESTAMP(3),
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "animations_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "animations_evenement_idx" ON "animations"("evenement");

ALTER TABLE "animations" ADD CONSTRAINT "animations_deposeParId_fkey" FOREIGN KEY ("deposeParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_lg_' || md5(h."id" || 'GERER_ANIMATIONS'), h."id", 'GERER_ANIMATIONS'
FROM "habilitations" h
WHERE h."verrouillee" = true OR h."code" = 'FOUNDER'
ON CONFLICT ("habilitationId", "permission") DO NOTHING;
