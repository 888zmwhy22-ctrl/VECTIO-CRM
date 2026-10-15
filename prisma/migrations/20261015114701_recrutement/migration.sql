-- =============================================================================
--  Recrutement (lot 4) : candidats, leviers, entretiens, positionnements,
--  documents, et rattachement des échanges et tâches aux candidats.
-- =============================================================================
--  Processus de docs/VISION.md, section 3 bis :
--    Sourcing / Préqual → EC1 → EC2 (→ EC3) → Propal → RH+, puis RT / R+.
--  Les règles de passage ne sont pas en base : elles vivent dans
--  src/lib/services/recrutement.ts, qui dit ce qui manque.
--
--  Aucune table ni colonne n'est supprimée. Seule modification de l'existant :
--  les compteurs de la table « imports » deviennent communs aux contacts et
--  aux candidats. Ils sont RENOMMÉS (RENAME COLUMN), pas recréés : le bilan
--  des imports déjà faits est conservé.
-- =============================================================================

-- AlterTable
ALTER TABLE "activites" ADD COLUMN     "candidatId" TEXT;

-- AlterTable
ALTER TABLE "taches" ADD COLUMN     "candidatId" TEXT;

-- CreateTable
CREATE TABLE "candidats" (
    "id" TEXT NOT NULL,
    "prenom" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "email" TEXT,
    "telephone" TEXT,
    "linkedinUrl" TEXT,
    "titre" TEXT,
    "competences" TEXT,
    "seniorite" TEXT,
    "anneesExperience" INTEGER,
    "disponibleLe" TIMESTAMP(3),
    "autorisationTravail" TEXT,
    "titreSejourJusquau" TIMESTAMP(3),
    "typeContrat" TEXT,
    "pretentionSalaire" INTEGER,
    "pretentionTjm" INTEGER,
    "levierCommentaire" TEXT,
    "localisation" TEXT,
    "mobilite" TEXT,
    "mobiliteDetail" TEXT,
    "teletravail" TEXT,
    "etape" TEXT NOT NULL DEFAULT 'SOURCING',
    "statut" TEXT NOT NULL DEFAULT 'EN_PROCESS',
    "source" TEXT NOT NULL DEFAULT 'SAISIE_MANUELLE',
    "propositionContrat" TEXT,
    "propositionMontant" INTEGER,
    "propositionLe" TIMESTAMP(3),
    "rhPlusLe" TIMESTAMP(3),
    "proprietaireId" TEXT,
    "notes" TEXT,
    "dateCollecte" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "optOut" BOOLEAN NOT NULL DEFAULT false,
    "optOutLe" TIMESTAMP(3),
    "dernierContactLe" TIMESTAMP(3),
    "consentementLe" TIMESTAMP(3),
    "consentementMoyen" TEXT,
    "conservationJusquau" TIMESTAMP(3),
    "conservationMotif" TEXT,
    "anonymiseLe" TIMESTAMP(3),
    "anonymiseParId" TEXT,
    "consultantDepuisLe" TIMESTAMP(3),
    "cleTelephone" TEXT,
    "cleLinkedin" TEXT,
    "cleNom" TEXT NOT NULL,
    "importBatchId" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    "archiveLe" TIMESTAMP(3),
    "archiveParId" TEXT,

    CONSTRAINT "candidats_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leviers_candidats" (
    "candidatId" TEXT NOT NULL,
    "levier" TEXT NOT NULL,

    CONSTRAINT "leviers_candidats_pkey" PRIMARY KEY ("candidatId","levier")
);

-- CreateTable
CREATE TABLE "entretiens" (
    "id" TEXT NOT NULL,
    "candidatId" TEXT NOT NULL,
    "niveau" INTEGER NOT NULL,
    "dateEntretien" TIMESTAMP(3) NOT NULL,
    "intervieweurId" TEXT,
    "compteRendu" TEXT NOT NULL,
    "avis" TEXT NOT NULL,
    "motifNoGo" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    "archiveLe" TIMESTAMP(3),
    "archiveParId" TEXT,

    CONSTRAINT "entretiens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "positionnements" (
    "id" TEXT NOT NULL,
    "besoinId" TEXT NOT NULL,
    "candidatId" TEXT NOT NULL,
    "etape" TEXT NOT NULL DEFAULT 'RT',
    "tjmVendu" INTEGER,
    "demarragePrevuLe" TIMESTAMP(3),
    "motifRefus" TEXT,
    "commentaireRefus" TEXT,
    "rPlusLe" TIMESTAMP(3),
    "refuseLe" TIMESTAMP(3),
    "proprietaireId" TEXT,
    "notes" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    "archiveLe" TIMESTAMP(3),
    "archiveParId" TEXT,

    CONSTRAINT "positionnements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "documents" (
    "id" TEXT NOT NULL,
    "candidatId" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'CV',
    "nomFichier" TEXT NOT NULL,
    "typeMime" TEXT NOT NULL,
    "tailleOctets" INTEGER NOT NULL,
    "cleStockage" TEXT NOT NULL,
    "deposeParId" TEXT,
    "fichierEffaceLe" TIMESTAMP(3),
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    "archiveLe" TIMESTAMP(3),
    "archiveParId" TEXT,

    CONSTRAINT "documents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "candidats_cleNom_idx" ON "candidats"("cleNom");

-- CreateIndex
CREATE INDEX "candidats_etape_statut_idx" ON "candidats"("etape", "statut");

-- CreateIndex
CREATE INDEX "candidats_proprietaireId_idx" ON "candidats"("proprietaireId");

-- CreateIndex
CREATE INDEX "candidats_dernierContactLe_idx" ON "candidats"("dernierContactLe");

-- CreateIndex
CREATE INDEX "candidats_titreSejourJusquau_idx" ON "candidats"("titreSejourJusquau");

-- CreateIndex
CREATE INDEX "candidats_archiveLe_idx" ON "candidats"("archiveLe");

-- CreateIndex
CREATE UNIQUE INDEX "candidats_email_key" ON "candidats"("email");

-- CreateIndex
CREATE UNIQUE INDEX "candidats_cleTelephone_key" ON "candidats"("cleTelephone");

-- CreateIndex
CREATE UNIQUE INDEX "candidats_cleLinkedin_key" ON "candidats"("cleLinkedin");

-- CreateIndex
CREATE INDEX "entretiens_candidatId_niveau_idx" ON "entretiens"("candidatId", "niveau");

-- CreateIndex
CREATE INDEX "entretiens_archiveLe_idx" ON "entretiens"("archiveLe");

-- CreateIndex
CREATE INDEX "positionnements_etape_idx" ON "positionnements"("etape");

-- CreateIndex
CREATE INDEX "positionnements_candidatId_idx" ON "positionnements"("candidatId");

-- CreateIndex
CREATE INDEX "positionnements_proprietaireId_idx" ON "positionnements"("proprietaireId");

-- CreateIndex
CREATE INDEX "positionnements_archiveLe_idx" ON "positionnements"("archiveLe");

-- CreateIndex
CREATE UNIQUE INDEX "positionnements_besoinId_candidatId_key" ON "positionnements"("besoinId", "candidatId");

-- CreateIndex
CREATE INDEX "documents_candidatId_type_idx" ON "documents"("candidatId", "type");

-- CreateIndex
CREATE INDEX "documents_archiveLe_idx" ON "documents"("archiveLe");

-- CreateIndex
CREATE INDEX "activites_candidatId_idx" ON "activites"("candidatId");

-- CreateIndex
CREATE INDEX "taches_candidatId_idx" ON "taches"("candidatId");

-- AddForeignKey
ALTER TABLE "candidats" ADD CONSTRAINT "candidats_proprietaireId_fkey" FOREIGN KEY ("proprietaireId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "candidats" ADD CONSTRAINT "candidats_anonymiseParId_fkey" FOREIGN KEY ("anonymiseParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "candidats" ADD CONSTRAINT "candidats_importBatchId_fkey" FOREIGN KEY ("importBatchId") REFERENCES "imports"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "candidats" ADD CONSTRAINT "candidats_archiveParId_fkey" FOREIGN KEY ("archiveParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leviers_candidats" ADD CONSTRAINT "leviers_candidats_candidatId_fkey" FOREIGN KEY ("candidatId") REFERENCES "candidats"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entretiens" ADD CONSTRAINT "entretiens_candidatId_fkey" FOREIGN KEY ("candidatId") REFERENCES "candidats"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entretiens" ADD CONSTRAINT "entretiens_intervieweurId_fkey" FOREIGN KEY ("intervieweurId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entretiens" ADD CONSTRAINT "entretiens_archiveParId_fkey" FOREIGN KEY ("archiveParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "positionnements" ADD CONSTRAINT "positionnements_besoinId_fkey" FOREIGN KEY ("besoinId") REFERENCES "besoins"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "positionnements" ADD CONSTRAINT "positionnements_candidatId_fkey" FOREIGN KEY ("candidatId") REFERENCES "candidats"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "positionnements" ADD CONSTRAINT "positionnements_proprietaireId_fkey" FOREIGN KEY ("proprietaireId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "positionnements" ADD CONSTRAINT "positionnements_archiveParId_fkey" FOREIGN KEY ("archiveParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_candidatId_fkey" FOREIGN KEY ("candidatId") REFERENCES "candidats"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_deposeParId_fkey" FOREIGN KEY ("deposeParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_archiveParId_fkey" FOREIGN KEY ("archiveParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activites" ADD CONSTRAINT "activites_candidatId_fkey" FOREIGN KEY ("candidatId") REFERENCES "candidats"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "taches" ADD CONSTRAINT "taches_candidatId_fkey" FOREIGN KEY ("candidatId") REFERENCES "candidats"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Import : un lot alimente des contacts ou des candidats.
ALTER TABLE "imports" ADD COLUMN "objet" TEXT NOT NULL DEFAULT 'CONTACT';
ALTER TABLE "imports" RENAME COLUMN "contactsCrees" TO "fichesCreees";
ALTER TABLE "imports" RENAME COLUMN "contactsMaj" TO "fichesCompletees";
