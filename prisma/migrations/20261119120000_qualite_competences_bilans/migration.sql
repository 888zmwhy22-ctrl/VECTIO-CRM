-- =============================================================================
--  Lot « Qualité ISO 9001 », sous-lot Q3b — compétences (7.2)
-- =============================================================================
--  ADDITIVE :
--    - date d'entrée (collaborateurs et consultants), motif « non concerné »,
--      manager d'un consultant salarié ;
--    - délais de l'entretien de parcours professionnel (loi n° 2025-989) dans
--      les réglages de la qualité — valeurs de la loi par défaut ;
--    - modèle de bilan versionné et sa version 1 (les cinq rubriques validées
--      par Louis le 19/11/2026), bilans, réponses, entretiens de parcours,
--      formations ;
--    - permission `RH_ENTRETIENS` sur COSMIC FOUNDER, Founder et Directeur ;
--    - UNE trace de consultation de bilan par lecteur, personne et jour,
--      garantie par un index unique PARTIEL (comme le variable).
-- =============================================================================

-- AlterTable
ALTER TABLE "candidats" ADD COLUMN     "entreeLe" TIMESTAMP(3),
ADD COLUMN     "managerId" TEXT;

-- AlterTable
ALTER TABLE "parametres_qualite" ADD COLUMN     "alerteEntretienAvantMois" INTEGER NOT NULL DEFAULT 3,
ADD COLUMN     "delaiPremierEntretienMois" INTEGER NOT NULL DEFAULT 12,
ADD COLUMN     "periodiciteEntretienMois" INTEGER NOT NULL DEFAULT 48,
ADD COLUMN     "periodiciteEtatDesLieuxMois" INTEGER NOT NULL DEFAULT 96;

-- AlterTable
ALTER TABLE "utilisateurs" ADD COLUMN     "entreeLe" TIMESTAMP(3),
ADD COLUMN     "rhNonConcerneMotif" TEXT;

-- CreateTable
CREATE TABLE "modeles_bilan" (
    "id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "effetLe" TIMESTAMP(3) NOT NULL,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "publieParId" TEXT,

    CONSTRAINT "modeles_bilan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rubriques_bilan" (
    "id" TEXT NOT NULL,
    "modeleId" TEXT NOT NULL,
    "ordre" INTEGER NOT NULL,
    "titre" TEXT NOT NULL,
    "aide" TEXT,
    "redigeePar" TEXT NOT NULL,
    "obligatoire" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "rubriques_bilan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bilans_annuels" (
    "id" TEXT NOT NULL,
    "utilisateurId" TEXT,
    "candidatId" TEXT,
    "annee" INTEGER NOT NULL,
    "modeleId" TEXT NOT NULL,
    "responsableId" TEXT,
    "statut" TEXT NOT NULL DEFAULT 'BROUILLON',
    "soumisLe" TIMESTAMP(3),
    "valideCollaborateurLe" TIMESTAMP(3),
    "valideCollaborateurParId" TEXT,
    "documentSigneId" TEXT,
    "valideResponsableLe" TIMESTAMP(3),
    "valideResponsableParId" TEXT,
    "rouvertLe" TIMESTAMP(3),
    "rouvertParId" TEXT,
    "motifReouverture" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bilans_annuels_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reponses_bilan" (
    "id" TEXT NOT NULL,
    "bilanId" TEXT NOT NULL,
    "rubriqueId" TEXT NOT NULL,
    "texte" TEXT NOT NULL,
    "auteurId" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reponses_bilan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "entretiens_parcours" (
    "id" TEXT NOT NULL,
    "utilisateurId" TEXT,
    "candidatId" TEXT,
    "type" TEXT NOT NULL,
    "tenuLe" TIMESTAMP(3) NOT NULL,
    "meneParId" TEXT,
    "compteRenduRemisLe" TIMESTAMP(3),
    "documentId" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    "archiveLe" TIMESTAMP(3),
    "archiveParId" TEXT,

    CONSTRAINT "entretiens_parcours_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "formations" (
    "id" TEXT NOT NULL,
    "utilisateurId" TEXT,
    "candidatId" TEXT,
    "intitule" TEXT NOT NULL,
    "organisme" TEXT,
    "debutLe" TIMESTAMP(3) NOT NULL,
    "finLe" TIMESTAMP(3),
    "dureeHeures" INTEGER,
    "obligatoire" BOOLEAN NOT NULL DEFAULT false,
    "saisieParId" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    "archiveLe" TIMESTAMP(3),
    "archiveParId" TEXT,

    CONSTRAINT "formations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "modeles_bilan_version_key" ON "modeles_bilan"("version");

-- CreateIndex
CREATE UNIQUE INDEX "rubriques_bilan_modeleId_ordre_key" ON "rubriques_bilan"("modeleId", "ordre");

-- CreateIndex
CREATE INDEX "bilans_annuels_responsableId_idx" ON "bilans_annuels"("responsableId");

-- CreateIndex
CREATE UNIQUE INDEX "bilans_annuels_utilisateurId_annee_key" ON "bilans_annuels"("utilisateurId", "annee");

-- CreateIndex
CREATE UNIQUE INDEX "bilans_annuels_candidatId_annee_key" ON "bilans_annuels"("candidatId", "annee");

-- CreateIndex
CREATE UNIQUE INDEX "reponses_bilan_bilanId_rubriqueId_key" ON "reponses_bilan"("bilanId", "rubriqueId");

-- CreateIndex
CREATE INDEX "entretiens_parcours_utilisateurId_idx" ON "entretiens_parcours"("utilisateurId");

-- CreateIndex
CREATE INDEX "entretiens_parcours_candidatId_idx" ON "entretiens_parcours"("candidatId");

-- CreateIndex
CREATE INDEX "entretiens_parcours_tenuLe_idx" ON "entretiens_parcours"("tenuLe");

-- CreateIndex
CREATE INDEX "formations_utilisateurId_idx" ON "formations"("utilisateurId");

-- CreateIndex
CREATE INDEX "formations_candidatId_idx" ON "formations"("candidatId");

-- CreateIndex
CREATE INDEX "formations_debutLe_idx" ON "formations"("debutLe");

-- AddForeignKey
ALTER TABLE "candidats" ADD CONSTRAINT "candidats_managerId_fkey" FOREIGN KEY ("managerId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "modeles_bilan" ADD CONSTRAINT "modeles_bilan_publieParId_fkey" FOREIGN KEY ("publieParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rubriques_bilan" ADD CONSTRAINT "rubriques_bilan_modeleId_fkey" FOREIGN KEY ("modeleId") REFERENCES "modeles_bilan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bilans_annuels" ADD CONSTRAINT "bilans_annuels_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "utilisateurs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bilans_annuels" ADD CONSTRAINT "bilans_annuels_candidatId_fkey" FOREIGN KEY ("candidatId") REFERENCES "candidats"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bilans_annuels" ADD CONSTRAINT "bilans_annuels_modeleId_fkey" FOREIGN KEY ("modeleId") REFERENCES "modeles_bilan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bilans_annuels" ADD CONSTRAINT "bilans_annuels_responsableId_fkey" FOREIGN KEY ("responsableId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bilans_annuels" ADD CONSTRAINT "bilans_annuels_valideCollaborateurParId_fkey" FOREIGN KEY ("valideCollaborateurParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bilans_annuels" ADD CONSTRAINT "bilans_annuels_documentSigneId_fkey" FOREIGN KEY ("documentSigneId") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bilans_annuels" ADD CONSTRAINT "bilans_annuels_valideResponsableParId_fkey" FOREIGN KEY ("valideResponsableParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bilans_annuels" ADD CONSTRAINT "bilans_annuels_rouvertParId_fkey" FOREIGN KEY ("rouvertParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reponses_bilan" ADD CONSTRAINT "reponses_bilan_bilanId_fkey" FOREIGN KEY ("bilanId") REFERENCES "bilans_annuels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reponses_bilan" ADD CONSTRAINT "reponses_bilan_rubriqueId_fkey" FOREIGN KEY ("rubriqueId") REFERENCES "rubriques_bilan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reponses_bilan" ADD CONSTRAINT "reponses_bilan_auteurId_fkey" FOREIGN KEY ("auteurId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entretiens_parcours" ADD CONSTRAINT "entretiens_parcours_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "utilisateurs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entretiens_parcours" ADD CONSTRAINT "entretiens_parcours_candidatId_fkey" FOREIGN KEY ("candidatId") REFERENCES "candidats"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entretiens_parcours" ADD CONSTRAINT "entretiens_parcours_meneParId_fkey" FOREIGN KEY ("meneParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entretiens_parcours" ADD CONSTRAINT "entretiens_parcours_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entretiens_parcours" ADD CONSTRAINT "entretiens_parcours_archiveParId_fkey" FOREIGN KEY ("archiveParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formations" ADD CONSTRAINT "formations_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "utilisateurs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formations" ADD CONSTRAINT "formations_candidatId_fkey" FOREIGN KEY ("candidatId") REFERENCES "candidats"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formations" ADD CONSTRAINT "formations_saisieParId_fkey" FOREIGN KEY ("saisieParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formations" ADD CONSTRAINT "formations_archiveParId_fkey" FOREIGN KEY ("archiveParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;


INSERT INTO "modeles_bilan" ("id", "version", "effetLe", "creeLe")
VALUES ('modele_bilan_v1', 1, '2026-01-01 00:00:00', CURRENT_TIMESTAMP)
ON CONFLICT DO NOTHING;

INSERT INTO "rubriques_bilan" ("id", "modeleId", "ordre", "titre", "aide", "redigeePar", "obligatoire") VALUES
  ('rubrique_v1_1', 'modele_bilan_v1', 1, 'Bilan de l''année', 'Ce qui a été accompli, ce qui a moins bien marché, les faits marquants.', 'RESPONSABLE', true),
  ('rubrique_v1_2', 'modele_bilan_v1', 2, 'Objectifs de l''année suivante', NULL, 'RESPONSABLE', true),
  ('rubrique_v1_3', 'modele_bilan_v1', 3, 'Besoins de formation', NULL, 'RESPONSABLE', false),
  ('rubrique_v1_4', 'modele_bilan_v1', 4, 'Souhaits d''évolution', NULL, 'COLLABORATEUR', false),
  ('rubrique_v1_5', 'modele_bilan_v1', 5, 'Commentaire du collaborateur', NULL, 'COLLABORATEUR', false)
ON CONFLICT DO NOTHING;

INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_rh_' || md5(h."id"), h."id", 'RH_ENTRETIENS'
FROM "habilitations" h
WHERE h."code" IN ('COSMIC_FOUNDER', 'FOUNDER', 'DIRECTEUR')
ON CONFLICT ("habilitationId", "permission") DO NOTHING;

CREATE UNIQUE INDEX "journal_une_consultation_bilan_par_jour"
  ON "journal_modifications" ("objetId", "auteurId", "nouvelleValeur")
  WHERE "action" = 'CONSULTATION_BILAN';
