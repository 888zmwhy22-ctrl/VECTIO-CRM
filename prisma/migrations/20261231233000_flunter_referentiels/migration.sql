-- 10/12/2026 — Le cache des libellés Flunter : résultats d'appel (outcomes)
-- et statuts de lead, lus dans GET /v1/organization/preferences. Une copie
-- TECHNIQUE (règle 26) : ni archivée, ni journalisée, réécrite à chaque
-- relecture. Additive.
CREATE TABLE "referentiels_flunter" (
    "genre" TEXT NOT NULL,
    "cle" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "luLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "referentiels_flunter_pkey" PRIMARY KEY ("genre", "cle")
);
