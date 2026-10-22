-- Les trois tables du lot 6, étape 7.
--
-- `reunions_teams` et `propositions_ia` portent le travail d'une analyse de
-- transcription : le résumé et ce qu'elle propose d'écrire. La transcription
-- elle-même n'est PAS stockée — Microsoft la conserve déjà, et en faire une
-- seconde copie ajouterait une durée de conservation à justifier pour les
-- paroles de personnes extérieures au groupe.
--
-- `appels_ia` est la PREUVE qu'aucune donnée ne part vers un service d'IA
-- sans autorisation : chaque appel y laisse une ligne, réussi ou non, sans
-- aucun contenu — ce qui est parti, pas ce qu'il y avait dedans.

-- CreateTable
CREATE TABLE "reunions_teams" (
    "id" TEXT NOT NULL,
    "graphEvenementId" TEXT NOT NULL,
    "graphTranscriptionId" TEXT,
    "sujet" TEXT NOT NULL,
    "debutLe" TIMESTAMP(3) NOT NULL,
    "organisateurId" TEXT NOT NULL,
    "compteId" TEXT,
    "contactId" TEXT,
    "consentementLe" TIMESTAMP(3) NOT NULL,
    "consentementMoyen" TEXT NOT NULL,
    "resume" TEXT,
    "statut" TEXT NOT NULL DEFAULT 'A_TRAITER',
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reunions_teams_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "propositions_ia" (
    "id" TEXT NOT NULL,
    "reunionId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "donneesJson" TEXT NOT NULL,
    "confiance" INTEGER,
    "statut" TEXT NOT NULL DEFAULT 'EN_ATTENTE',
    "decideParId" TEXT,
    "decideLe" TIMESTAMP(3),
    "objetCree" TEXT,
    "objetCreeId" TEXT,
    "motifRejet" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "propositions_ia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appels_ia" (
    "id" TEXT NOT NULL,
    "sujet" TEXT NOT NULL,
    "objet" TEXT,
    "objetId" TEXT,
    "demandeParId" TEXT,
    "fournisseur" TEXT NOT NULL,
    "modele" TEXT NOT NULL,
    "jetonsEntree" INTEGER,
    "jetonsSortie" INTEGER,
    "dureeMs" INTEGER,
    "succes" BOOLEAN NOT NULL,
    "message" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "appels_ia_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "reunions_teams_graphEvenementId_key" ON "reunions_teams"("graphEvenementId");

-- CreateIndex
CREATE INDEX "reunions_teams_organisateurId_debutLe_idx" ON "reunions_teams"("organisateurId", "debutLe");

-- CreateIndex
CREATE INDEX "reunions_teams_statut_idx" ON "reunions_teams"("statut");

-- CreateIndex
CREATE INDEX "propositions_ia_reunionId_statut_idx" ON "propositions_ia"("reunionId", "statut");

-- CreateIndex
CREATE INDEX "appels_ia_creeLe_idx" ON "appels_ia"("creeLe");

-- CreateIndex
CREATE INDEX "appels_ia_objet_objetId_idx" ON "appels_ia"("objet", "objetId");

-- AddForeignKey
ALTER TABLE "reunions_teams" ADD CONSTRAINT "reunions_teams_organisateurId_fkey" FOREIGN KEY ("organisateurId") REFERENCES "utilisateurs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reunions_teams" ADD CONSTRAINT "reunions_teams_compteId_fkey" FOREIGN KEY ("compteId") REFERENCES "comptes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reunions_teams" ADD CONSTRAINT "reunions_teams_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "contacts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "propositions_ia" ADD CONSTRAINT "propositions_ia_reunionId_fkey" FOREIGN KEY ("reunionId") REFERENCES "reunions_teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "propositions_ia" ADD CONSTRAINT "propositions_ia_decideParId_fkey" FOREIGN KEY ("decideParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appels_ia" ADD CONSTRAINT "appels_ia_demandeParId_fkey" FOREIGN KEY ("demandeParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

