-- =============================================================================
--  Socle VECTIO CRM sur PostgreSQL — migration initiale (lot 3)
-- =============================================================================
--  Cette migration remplace les cinq migrations SQLite du socle (prospection,
--  besoins/activités/tâches, archivage, journal, entité porteuse).
--
--  POURQUOI AVOIR REPARTI DE ZÉRO : trois de ces migrations s'appuyaient sur
--  `PRAGMA defer_foreign_keys` et sur le motif « recréer la table puis recopier
--  les lignes », seule façon pour SQLite d'ajouter une colonne à une table
--  contrainte. Ces instructions n'existent pas en PostgreSQL : rejouées, elles
--  auraient échoué. Aucune information n'est perdue — elles ne décrivaient que
--  de la structure, aucune transformation de données — et aucune base en
--  service n'existait à la date de cette bascule.
--
--  La structure ci-dessous est exactement celle de `prisma/schema.prisma` :
--  elle a été produite par `prisma migrate diff`, et non écrite à la main.
-- =============================================================================

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "utilisateurs" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "prenom" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'COMMERCIAL',
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "entraOid" TEXT,
    "derniereConnexionLe" TIMESTAMP(3),
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "utilisateurs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "comptes" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "siteWeb" TEXT,
    "linkedinUrl" TEXT,
    "siren" TEXT,
    "linkedinId" TEXT,
    "statut" TEXT NOT NULL DEFAULT 'PROSPECT',
    "typeCompte" TEXT NOT NULL DEFAULT 'CLIENT_FINAL',
    "secteur" TEXT,
    "effectif" TEXT,
    "chiffreAffaires" TEXT,
    "adresse" TEXT,
    "codePostal" TEXT,
    "ville" TEXT,
    "pays" TEXT DEFAULT 'France',
    "compteParentId" TEXT,
    "proprietaireId" TEXT,
    "notes" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    "archiveLe" TIMESTAMP(3),
    "archiveParId" TEXT,

    CONSTRAINT "comptes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contacts" (
    "id" TEXT NOT NULL,
    "prenom" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "email" TEXT,
    "emailPerso" TEXT,
    "telephone" TEXT,
    "mobile" TEXT,
    "linkedinUrl" TEXT,
    "intitulePoste" TEXT,
    "departement" TEXT,
    "seniorite" TEXT,
    "localisation" TEXT,
    "compteId" TEXT,
    "managerId" TEXT,
    "statut" TEXT NOT NULL DEFAULT 'A_CONTACTER',
    "scoreIcp" INTEGER,
    "proprietaireId" TEXT,
    "notes" TEXT,
    "source" TEXT NOT NULL DEFAULT 'SAISIE_MANUELLE',
    "dateCollecte" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "optOut" BOOLEAN NOT NULL DEFAULT false,
    "optOutLe" TIMESTAMP(3),
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    "archiveLe" TIMESTAMP(3),
    "archiveParId" TEXT,
    "importBatchId" TEXT,

    CONSTRAINT "contacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "listes" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "description" TEXT,
    "couleur" TEXT NOT NULL DEFAULT '#1E5EFF',
    "creeParId" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "listes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contacts_listes" (
    "contactId" TEXT NOT NULL,
    "listeId" TEXT NOT NULL,
    "ajouteLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contacts_listes_pkey" PRIMARY KEY ("contactId","listeId")
);

-- CreateTable
CREATE TABLE "tags" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "couleur" TEXT NOT NULL DEFAULT '#1E5EFF',
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tags_contacts" (
    "tagId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,

    CONSTRAINT "tags_contacts_pkey" PRIMARY KEY ("tagId","contactId")
);

-- CreateTable
CREATE TABLE "tags_comptes" (
    "tagId" TEXT NOT NULL,
    "compteId" TEXT NOT NULL,

    CONSTRAINT "tags_comptes_pkey" PRIMARY KEY ("tagId","compteId")
);

-- CreateTable
CREATE TABLE "besoins" (
    "id" TEXT NOT NULL,
    "titre" TEXT NOT NULL,
    "description" TEXT,
    "compteId" TEXT NOT NULL,
    "contactId" TEXT,
    "seniorite" TEXT,
    "competences" TEXT,
    "tjmMin" INTEGER,
    "tjmMax" INTEGER,
    "nbPostes" INTEGER NOT NULL DEFAULT 1,
    "dateDebut" TIMESTAMP(3),
    "dureeMois" INTEGER,
    "lieu" TEXT,
    "teletravail" TEXT,
    "entite" TEXT NOT NULL DEFAULT 'mistral',
    "statut" TEXT NOT NULL DEFAULT 'OUVERT',
    "priorite" TEXT NOT NULL DEFAULT 'NORMALE',
    "motifPerte" TEXT,
    "proprietaireId" TEXT,
    "notes" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    "archiveLe" TIMESTAMP(3),
    "archiveParId" TEXT,

    CONSTRAINT "besoins_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "activites" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "sens" TEXT,
    "sujet" TEXT NOT NULL,
    "compteRendu" TEXT,
    "dateActivite" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "contactId" TEXT,
    "compteId" TEXT,
    "besoinId" TEXT,
    "auteurId" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    "archiveLe" TIMESTAMP(3),
    "archiveParId" TEXT,

    CONSTRAINT "activites_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "taches" (
    "id" TEXT NOT NULL,
    "titre" TEXT NOT NULL,
    "description" TEXT,
    "echeanceLe" TIMESTAMP(3) NOT NULL,
    "statut" TEXT NOT NULL DEFAULT 'A_FAIRE',
    "priorite" TEXT NOT NULL DEFAULT 'NORMALE',
    "termineeLe" TIMESTAMP(3),
    "contactId" TEXT,
    "compteId" TEXT,
    "besoinId" TEXT,
    "assigneAId" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    "archiveLe" TIMESTAMP(3),
    "archiveParId" TEXT,

    CONSTRAINT "taches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "journal_modifications" (
    "id" TEXT NOT NULL,
    "evenementId" TEXT NOT NULL,
    "objet" TEXT NOT NULL,
    "objetId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "champ" TEXT,
    "ancienneValeur" TEXT,
    "nouvelleValeur" TEXT,
    "origine" TEXT NOT NULL DEFAULT 'INTERFACE',
    "auteurId" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "journal_modifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "imports" (
    "id" TEXT NOT NULL,
    "nomFichier" TEXT NOT NULL,
    "tailleOctets" INTEGER NOT NULL,
    "lignesTotal" INTEGER NOT NULL DEFAULT 0,
    "contactsCrees" INTEGER NOT NULL DEFAULT 0,
    "contactsMaj" INTEGER NOT NULL DEFAULT 0,
    "comptesCrees" INTEGER NOT NULL DEFAULT 0,
    "lignesIgnorees" INTEGER NOT NULL DEFAULT 0,
    "mappingJson" TEXT,
    "erreursJson" TEXT,
    "statut" TEXT NOT NULL DEFAULT 'EN_COURS',
    "realiseParId" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "imports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "utilisateurs_email_key" ON "utilisateurs"("email");

-- CreateIndex
CREATE UNIQUE INDEX "utilisateurs_entraOid_key" ON "utilisateurs"("entraOid");

-- CreateIndex
CREATE INDEX "utilisateurs_actif_idx" ON "utilisateurs"("actif");

-- CreateIndex
CREATE INDEX "comptes_statut_idx" ON "comptes"("statut");

-- CreateIndex
CREATE INDEX "comptes_nom_idx" ON "comptes"("nom");

-- CreateIndex
CREATE INDEX "comptes_siren_idx" ON "comptes"("siren");

-- CreateIndex
CREATE INDEX "comptes_proprietaireId_idx" ON "comptes"("proprietaireId");

-- CreateIndex
CREATE INDEX "comptes_archiveLe_idx" ON "comptes"("archiveLe");

-- CreateIndex
CREATE INDEX "contacts_statut_idx" ON "contacts"("statut");

-- CreateIndex
CREATE INDEX "contacts_nom_idx" ON "contacts"("nom");

-- CreateIndex
CREATE INDEX "contacts_compteId_idx" ON "contacts"("compteId");

-- CreateIndex
CREATE INDEX "contacts_proprietaireId_idx" ON "contacts"("proprietaireId");

-- CreateIndex
CREATE INDEX "contacts_optOut_idx" ON "contacts"("optOut");

-- CreateIndex
CREATE INDEX "contacts_archiveLe_idx" ON "contacts"("archiveLe");

-- CreateIndex
CREATE UNIQUE INDEX "contacts_email_key" ON "contacts"("email");

-- CreateIndex
CREATE UNIQUE INDEX "tags_nom_key" ON "tags"("nom");

-- CreateIndex
CREATE INDEX "besoins_statut_idx" ON "besoins"("statut");

-- CreateIndex
CREATE INDEX "besoins_compteId_idx" ON "besoins"("compteId");

-- CreateIndex
CREATE INDEX "besoins_proprietaireId_idx" ON "besoins"("proprietaireId");

-- CreateIndex
CREATE INDEX "besoins_archiveLe_idx" ON "besoins"("archiveLe");

-- CreateIndex
CREATE INDEX "besoins_entite_idx" ON "besoins"("entite");

-- CreateIndex
CREATE INDEX "activites_dateActivite_idx" ON "activites"("dateActivite");

-- CreateIndex
CREATE INDEX "activites_contactId_idx" ON "activites"("contactId");

-- CreateIndex
CREATE INDEX "activites_compteId_idx" ON "activites"("compteId");

-- CreateIndex
CREATE INDEX "activites_besoinId_idx" ON "activites"("besoinId");

-- CreateIndex
CREATE INDEX "activites_archiveLe_idx" ON "activites"("archiveLe");

-- CreateIndex
CREATE INDEX "taches_statut_echeanceLe_idx" ON "taches"("statut", "echeanceLe");

-- CreateIndex
CREATE INDEX "taches_contactId_idx" ON "taches"("contactId");

-- CreateIndex
CREATE INDEX "taches_compteId_idx" ON "taches"("compteId");

-- CreateIndex
CREATE INDEX "taches_besoinId_idx" ON "taches"("besoinId");

-- CreateIndex
CREATE INDEX "taches_archiveLe_idx" ON "taches"("archiveLe");

-- CreateIndex
CREATE INDEX "journal_modifications_objet_objetId_creeLe_idx" ON "journal_modifications"("objet", "objetId", "creeLe");

-- CreateIndex
CREATE INDEX "journal_modifications_evenementId_idx" ON "journal_modifications"("evenementId");

-- CreateIndex
CREATE INDEX "journal_modifications_auteurId_idx" ON "journal_modifications"("auteurId");

-- CreateIndex
CREATE INDEX "imports_creeLe_idx" ON "imports"("creeLe");

-- AddForeignKey
ALTER TABLE "comptes" ADD CONSTRAINT "comptes_compteParentId_fkey" FOREIGN KEY ("compteParentId") REFERENCES "comptes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comptes" ADD CONSTRAINT "comptes_proprietaireId_fkey" FOREIGN KEY ("proprietaireId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comptes" ADD CONSTRAINT "comptes_archiveParId_fkey" FOREIGN KEY ("archiveParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_compteId_fkey" FOREIGN KEY ("compteId") REFERENCES "comptes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_managerId_fkey" FOREIGN KEY ("managerId") REFERENCES "contacts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_proprietaireId_fkey" FOREIGN KEY ("proprietaireId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_archiveParId_fkey" FOREIGN KEY ("archiveParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_importBatchId_fkey" FOREIGN KEY ("importBatchId") REFERENCES "imports"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "listes" ADD CONSTRAINT "listes_creeParId_fkey" FOREIGN KEY ("creeParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contacts_listes" ADD CONSTRAINT "contacts_listes_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "contacts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contacts_listes" ADD CONSTRAINT "contacts_listes_listeId_fkey" FOREIGN KEY ("listeId") REFERENCES "listes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tags_contacts" ADD CONSTRAINT "tags_contacts_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES "tags"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tags_contacts" ADD CONSTRAINT "tags_contacts_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "contacts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tags_comptes" ADD CONSTRAINT "tags_comptes_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES "tags"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tags_comptes" ADD CONSTRAINT "tags_comptes_compteId_fkey" FOREIGN KEY ("compteId") REFERENCES "comptes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "besoins" ADD CONSTRAINT "besoins_compteId_fkey" FOREIGN KEY ("compteId") REFERENCES "comptes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "besoins" ADD CONSTRAINT "besoins_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "contacts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "besoins" ADD CONSTRAINT "besoins_proprietaireId_fkey" FOREIGN KEY ("proprietaireId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "besoins" ADD CONSTRAINT "besoins_archiveParId_fkey" FOREIGN KEY ("archiveParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activites" ADD CONSTRAINT "activites_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "contacts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activites" ADD CONSTRAINT "activites_compteId_fkey" FOREIGN KEY ("compteId") REFERENCES "comptes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activites" ADD CONSTRAINT "activites_besoinId_fkey" FOREIGN KEY ("besoinId") REFERENCES "besoins"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activites" ADD CONSTRAINT "activites_auteurId_fkey" FOREIGN KEY ("auteurId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activites" ADD CONSTRAINT "activites_archiveParId_fkey" FOREIGN KEY ("archiveParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "taches" ADD CONSTRAINT "taches_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "contacts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "taches" ADD CONSTRAINT "taches_compteId_fkey" FOREIGN KEY ("compteId") REFERENCES "comptes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "taches" ADD CONSTRAINT "taches_besoinId_fkey" FOREIGN KEY ("besoinId") REFERENCES "besoins"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "taches" ADD CONSTRAINT "taches_assigneAId_fkey" FOREIGN KEY ("assigneAId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "taches" ADD CONSTRAINT "taches_archiveParId_fkey" FOREIGN KEY ("archiveParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_modifications" ADD CONSTRAINT "journal_modifications_auteurId_fkey" FOREIGN KEY ("auteurId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "imports" ADD CONSTRAINT "imports_realiseParId_fkey" FOREIGN KEY ("realiseParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

