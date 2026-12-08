-- Lot I (décisions de Louis du 08/12/2026). Additive : rien n'est retiré.
--  1. Une animation a un titre, et de nouveaux événements (valeurs de texte,
--     aucune colonne pour eux).
--  2. Un positionnement dit QUAND il est arrivé à son étape et QUI l'y a mis :
--     la fiche besoin l'affiche par candidat. Reprise : la date de l'étape
--     d'après les horodatages déjà posés ; l'auteur seulement pour un CV
--     envoyé (le créateur du positionnement) — les autres restent inconnus,
--     plutôt qu'inventés.
--  3. La recherche de profils par Claude est gardée, une par besoin et par
--     état du besoin (empreinte de ses compétences, description, séniorité).
--  4. Le dossier de compétences rédigé par Claude est gardé, un par CV et par
--     besoin (ou sans besoin).

ALTER TABLE "animations" ADD COLUMN "titre" TEXT;

ALTER TABLE "positionnements" ADD COLUMN "etapeLe" TIMESTAMP(3);
ALTER TABLE "positionnements" ADD COLUMN "etapeParId" TEXT;
ALTER TABLE "positionnements" ADD CONSTRAINT "positionnements_etapeParId_fkey" FOREIGN KEY ("etapeParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
UPDATE "positionnements" SET "etapeLe" = COALESCE(
  CASE "etape"
    WHEN 'REFUSE' THEN "refuseLe"
    WHEN 'R_PLUS' THEN "rPlusLe"
    WHEN 'RT' THEN "rtLe"
    ELSE NULL
  END,
  "creeLe"
);
UPDATE "positionnements" SET "etapeParId" = "proprietaireId" WHERE "etape" = 'SHOOTE';

CREATE TABLE "recherches_profils_ia" (
    "id" TEXT NOT NULL,
    "besoinId" TEXT NOT NULL,
    "empreinte" TEXT NOT NULL,
    "faiteParId" TEXT,
    "coutMicrodollars" INTEGER,
    "faiteLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "recherches_profils_ia_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "recherches_profils_ia_besoinId_empreinte_key" ON "recherches_profils_ia"("besoinId", "empreinte");
ALTER TABLE "recherches_profils_ia" ADD CONSTRAINT "recherches_profils_ia_besoinId_fkey" FOREIGN KEY ("besoinId") REFERENCES "besoins"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "recherches_profils_ia" ADD CONSTRAINT "recherches_profils_ia_faiteParId_fkey" FOREIGN KEY ("faiteParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "recherches_profils_ia_lignes" (
    "id" TEXT NOT NULL,
    "rechercheId" TEXT NOT NULL,
    "candidatId" TEXT NOT NULL,
    "rang" INTEGER NOT NULL,
    "raison" TEXT,
    "manque" TEXT,
    CONSTRAINT "recherches_profils_ia_lignes_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "recherches_profils_ia_lignes_rechercheId_candidatId_key" ON "recherches_profils_ia_lignes"("rechercheId", "candidatId");
CREATE INDEX "recherches_profils_ia_lignes_candidatId_idx" ON "recherches_profils_ia_lignes"("candidatId");
ALTER TABLE "recherches_profils_ia_lignes" ADD CONSTRAINT "recherches_profils_ia_lignes_rechercheId_fkey" FOREIGN KEY ("rechercheId") REFERENCES "recherches_profils_ia"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "recherches_profils_ia_lignes" ADD CONSTRAINT "recherches_profils_ia_lignes_candidatId_fkey" FOREIGN KEY ("candidatId") REFERENCES "candidats"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "dossiers_competences_ia" (
    "id" TEXT NOT NULL,
    "candidatId" TEXT NOT NULL,
    "besoinId" TEXT,
    "cvDocumentId" TEXT NOT NULL,
    "contenu" TEXT NOT NULL,
    "creeParId" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "dossiers_competences_ia_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "dossiers_competences_ia_candidatId_idx" ON "dossiers_competences_ia"("candidatId");
-- Une rédaction par CV et par besoin, ou par CV sans besoin : deux index
-- PARTIELS, puisqu'un NULL ne se compare à rien dans un index unique.
CREATE UNIQUE INDEX "dossiers_competences_ia_avec_besoin_key" ON "dossiers_competences_ia"("cvDocumentId", "besoinId") WHERE "besoinId" IS NOT NULL;
CREATE UNIQUE INDEX "dossiers_competences_ia_sans_besoin_key" ON "dossiers_competences_ia"("cvDocumentId") WHERE "besoinId" IS NULL;
ALTER TABLE "dossiers_competences_ia" ADD CONSTRAINT "dossiers_competences_ia_candidatId_fkey" FOREIGN KEY ("candidatId") REFERENCES "candidats"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "dossiers_competences_ia" ADD CONSTRAINT "dossiers_competences_ia_besoinId_fkey" FOREIGN KEY ("besoinId") REFERENCES "besoins"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "dossiers_competences_ia" ADD CONSTRAINT "dossiers_competences_ia_cvDocumentId_fkey" FOREIGN KEY ("cvDocumentId") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "dossiers_competences_ia" ADD CONSTRAINT "dossiers_competences_ia_creeParId_fkey" FOREIGN KEY ("creeParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
