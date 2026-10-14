-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_activites" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "type" TEXT NOT NULL,
    "sens" TEXT,
    "sujet" TEXT NOT NULL,
    "compteRendu" TEXT,
    "dateActivite" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "contactId" TEXT,
    "compteId" TEXT,
    "besoinId" TEXT,
    "auteurId" TEXT,
    "creeLe" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" DATETIME NOT NULL,
    "archiveLe" DATETIME,
    "archiveParId" TEXT,
    CONSTRAINT "activites_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "contacts" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "activites_compteId_fkey" FOREIGN KEY ("compteId") REFERENCES "comptes" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "activites_besoinId_fkey" FOREIGN KEY ("besoinId") REFERENCES "besoins" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "activites_auteurId_fkey" FOREIGN KEY ("auteurId") REFERENCES "utilisateurs" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "activites_archiveParId_fkey" FOREIGN KEY ("archiveParId") REFERENCES "utilisateurs" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_activites" ("auteurId", "besoinId", "compteId", "compteRendu", "contactId", "creeLe", "dateActivite", "id", "modifieLe", "sens", "sujet", "type") SELECT "auteurId", "besoinId", "compteId", "compteRendu", "contactId", "creeLe", "dateActivite", "id", "modifieLe", "sens", "sujet", "type" FROM "activites";
DROP TABLE "activites";
ALTER TABLE "new_activites" RENAME TO "activites";
CREATE INDEX "activites_dateActivite_idx" ON "activites"("dateActivite");
CREATE INDEX "activites_contactId_idx" ON "activites"("contactId");
CREATE INDEX "activites_compteId_idx" ON "activites"("compteId");
CREATE INDEX "activites_besoinId_idx" ON "activites"("besoinId");
CREATE INDEX "activites_archiveLe_idx" ON "activites"("archiveLe");
CREATE TABLE "new_besoins" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "titre" TEXT NOT NULL,
    "description" TEXT,
    "compteId" TEXT NOT NULL,
    "contactId" TEXT,
    "seniorite" TEXT,
    "competences" TEXT,
    "tjmMin" INTEGER,
    "tjmMax" INTEGER,
    "nbPostes" INTEGER NOT NULL DEFAULT 1,
    "dateDebut" DATETIME,
    "dureeMois" INTEGER,
    "lieu" TEXT,
    "teletravail" TEXT,
    "statut" TEXT NOT NULL DEFAULT 'OUVERT',
    "priorite" TEXT NOT NULL DEFAULT 'NORMALE',
    "motifPerte" TEXT,
    "proprietaireId" TEXT,
    "notes" TEXT,
    "creeLe" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" DATETIME NOT NULL,
    "archiveLe" DATETIME,
    "archiveParId" TEXT,
    CONSTRAINT "besoins_compteId_fkey" FOREIGN KEY ("compteId") REFERENCES "comptes" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "besoins_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "contacts" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "besoins_proprietaireId_fkey" FOREIGN KEY ("proprietaireId") REFERENCES "utilisateurs" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "besoins_archiveParId_fkey" FOREIGN KEY ("archiveParId") REFERENCES "utilisateurs" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_besoins" ("competences", "compteId", "contactId", "creeLe", "dateDebut", "description", "dureeMois", "id", "lieu", "modifieLe", "motifPerte", "nbPostes", "notes", "priorite", "proprietaireId", "seniorite", "statut", "teletravail", "titre", "tjmMax", "tjmMin") SELECT "competences", "compteId", "contactId", "creeLe", "dateDebut", "description", "dureeMois", "id", "lieu", "modifieLe", "motifPerte", "nbPostes", "notes", "priorite", "proprietaireId", "seniorite", "statut", "teletravail", "titre", "tjmMax", "tjmMin" FROM "besoins";
DROP TABLE "besoins";
ALTER TABLE "new_besoins" RENAME TO "besoins";
CREATE INDEX "besoins_statut_idx" ON "besoins"("statut");
CREATE INDEX "besoins_compteId_idx" ON "besoins"("compteId");
CREATE INDEX "besoins_proprietaireId_idx" ON "besoins"("proprietaireId");
CREATE INDEX "besoins_archiveLe_idx" ON "besoins"("archiveLe");
CREATE TABLE "new_comptes" (
    "id" TEXT NOT NULL PRIMARY KEY,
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
    "creeLe" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" DATETIME NOT NULL,
    "archiveLe" DATETIME,
    "archiveParId" TEXT,
    CONSTRAINT "comptes_compteParentId_fkey" FOREIGN KEY ("compteParentId") REFERENCES "comptes" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "comptes_proprietaireId_fkey" FOREIGN KEY ("proprietaireId") REFERENCES "utilisateurs" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "comptes_archiveParId_fkey" FOREIGN KEY ("archiveParId") REFERENCES "utilisateurs" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_comptes" ("adresse", "chiffreAffaires", "codePostal", "compteParentId", "creeLe", "effectif", "id", "linkedinId", "linkedinUrl", "modifieLe", "nom", "notes", "pays", "proprietaireId", "secteur", "siren", "siteWeb", "statut", "typeCompte", "ville") SELECT "adresse", "chiffreAffaires", "codePostal", "compteParentId", "creeLe", "effectif", "id", "linkedinId", "linkedinUrl", "modifieLe", "nom", "notes", "pays", "proprietaireId", "secteur", "siren", "siteWeb", "statut", "typeCompte", "ville" FROM "comptes";
DROP TABLE "comptes";
ALTER TABLE "new_comptes" RENAME TO "comptes";
CREATE INDEX "comptes_statut_idx" ON "comptes"("statut");
CREATE INDEX "comptes_nom_idx" ON "comptes"("nom");
CREATE INDEX "comptes_siren_idx" ON "comptes"("siren");
CREATE INDEX "comptes_proprietaireId_idx" ON "comptes"("proprietaireId");
CREATE INDEX "comptes_archiveLe_idx" ON "comptes"("archiveLe");
CREATE TABLE "new_contacts" (
    "id" TEXT NOT NULL PRIMARY KEY,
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
    "dateCollecte" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "optOut" BOOLEAN NOT NULL DEFAULT false,
    "optOutLe" DATETIME,
    "creeLe" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" DATETIME NOT NULL,
    "archiveLe" DATETIME,
    "archiveParId" TEXT,
    "importBatchId" TEXT,
    CONSTRAINT "contacts_compteId_fkey" FOREIGN KEY ("compteId") REFERENCES "comptes" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "contacts_managerId_fkey" FOREIGN KEY ("managerId") REFERENCES "contacts" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "contacts_proprietaireId_fkey" FOREIGN KEY ("proprietaireId") REFERENCES "utilisateurs" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "contacts_archiveParId_fkey" FOREIGN KEY ("archiveParId") REFERENCES "utilisateurs" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "contacts_importBatchId_fkey" FOREIGN KEY ("importBatchId") REFERENCES "imports" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_contacts" ("compteId", "creeLe", "dateCollecte", "departement", "email", "emailPerso", "id", "importBatchId", "intitulePoste", "linkedinUrl", "localisation", "managerId", "mobile", "modifieLe", "nom", "notes", "optOut", "optOutLe", "prenom", "proprietaireId", "scoreIcp", "seniorite", "source", "statut", "telephone") SELECT "compteId", "creeLe", "dateCollecte", "departement", "email", "emailPerso", "id", "importBatchId", "intitulePoste", "linkedinUrl", "localisation", "managerId", "mobile", "modifieLe", "nom", "notes", "optOut", "optOutLe", "prenom", "proprietaireId", "scoreIcp", "seniorite", "source", "statut", "telephone" FROM "contacts";
DROP TABLE "contacts";
ALTER TABLE "new_contacts" RENAME TO "contacts";
CREATE INDEX "contacts_statut_idx" ON "contacts"("statut");
CREATE INDEX "contacts_nom_idx" ON "contacts"("nom");
CREATE INDEX "contacts_compteId_idx" ON "contacts"("compteId");
CREATE INDEX "contacts_proprietaireId_idx" ON "contacts"("proprietaireId");
CREATE INDEX "contacts_optOut_idx" ON "contacts"("optOut");
CREATE INDEX "contacts_archiveLe_idx" ON "contacts"("archiveLe");
CREATE UNIQUE INDEX "contacts_email_key" ON "contacts"("email");
CREATE TABLE "new_taches" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "titre" TEXT NOT NULL,
    "description" TEXT,
    "echeanceLe" DATETIME NOT NULL,
    "statut" TEXT NOT NULL DEFAULT 'A_FAIRE',
    "priorite" TEXT NOT NULL DEFAULT 'NORMALE',
    "termineeLe" DATETIME,
    "contactId" TEXT,
    "compteId" TEXT,
    "besoinId" TEXT,
    "assigneAId" TEXT,
    "creeLe" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" DATETIME NOT NULL,
    "archiveLe" DATETIME,
    "archiveParId" TEXT,
    CONSTRAINT "taches_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "contacts" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "taches_compteId_fkey" FOREIGN KEY ("compteId") REFERENCES "comptes" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "taches_besoinId_fkey" FOREIGN KEY ("besoinId") REFERENCES "besoins" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "taches_assigneAId_fkey" FOREIGN KEY ("assigneAId") REFERENCES "utilisateurs" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "taches_archiveParId_fkey" FOREIGN KEY ("archiveParId") REFERENCES "utilisateurs" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_taches" ("assigneAId", "besoinId", "compteId", "contactId", "creeLe", "description", "echeanceLe", "id", "modifieLe", "priorite", "statut", "termineeLe", "titre") SELECT "assigneAId", "besoinId", "compteId", "contactId", "creeLe", "description", "echeanceLe", "id", "modifieLe", "priorite", "statut", "termineeLe", "titre" FROM "taches";
DROP TABLE "taches";
ALTER TABLE "new_taches" RENAME TO "taches";
CREATE INDEX "taches_statut_echeanceLe_idx" ON "taches"("statut", "echeanceLe");
CREATE INDEX "taches_contactId_idx" ON "taches"("contactId");
CREATE INDEX "taches_compteId_idx" ON "taches"("compteId");
CREATE INDEX "taches_besoinId_idx" ON "taches"("besoinId");
CREATE INDEX "taches_archiveLe_idx" ON "taches"("archiveLe");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
