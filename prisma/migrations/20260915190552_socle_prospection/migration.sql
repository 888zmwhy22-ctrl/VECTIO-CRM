-- CreateTable
CREATE TABLE "utilisateurs" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "prenom" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'COMMERCIAL',
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "creeLe" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "comptes" (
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
    CONSTRAINT "comptes_compteParentId_fkey" FOREIGN KEY ("compteParentId") REFERENCES "comptes" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "comptes_proprietaireId_fkey" FOREIGN KEY ("proprietaireId") REFERENCES "utilisateurs" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "contacts" (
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
    "importBatchId" TEXT,
    CONSTRAINT "contacts_compteId_fkey" FOREIGN KEY ("compteId") REFERENCES "comptes" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "contacts_managerId_fkey" FOREIGN KEY ("managerId") REFERENCES "contacts" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "contacts_proprietaireId_fkey" FOREIGN KEY ("proprietaireId") REFERENCES "utilisateurs" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "contacts_importBatchId_fkey" FOREIGN KEY ("importBatchId") REFERENCES "imports" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "listes" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "nom" TEXT NOT NULL,
    "description" TEXT,
    "couleur" TEXT NOT NULL DEFAULT '#1E5EFF',
    "creeParId" TEXT,
    "creeLe" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" DATETIME NOT NULL,
    CONSTRAINT "listes_creeParId_fkey" FOREIGN KEY ("creeParId") REFERENCES "utilisateurs" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "contacts_listes" (
    "contactId" TEXT NOT NULL,
    "listeId" TEXT NOT NULL,
    "ajouteLe" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("contactId", "listeId"),
    CONSTRAINT "contacts_listes_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "contacts" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "contacts_listes_listeId_fkey" FOREIGN KEY ("listeId") REFERENCES "listes" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "tags" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "nom" TEXT NOT NULL,
    "couleur" TEXT NOT NULL DEFAULT '#1E5EFF',
    "creeLe" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "tags_contacts" (
    "tagId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,

    PRIMARY KEY ("tagId", "contactId"),
    CONSTRAINT "tags_contacts_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES "tags" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "tags_contacts_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "contacts" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "tags_comptes" (
    "tagId" TEXT NOT NULL,
    "compteId" TEXT NOT NULL,

    PRIMARY KEY ("tagId", "compteId"),
    CONSTRAINT "tags_comptes_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES "tags" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "tags_comptes_compteId_fkey" FOREIGN KEY ("compteId") REFERENCES "comptes" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "imports" (
    "id" TEXT NOT NULL PRIMARY KEY,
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
    "creeLe" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "imports_realiseParId_fkey" FOREIGN KEY ("realiseParId") REFERENCES "utilisateurs" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "utilisateurs_email_key" ON "utilisateurs"("email");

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
CREATE UNIQUE INDEX "contacts_email_key" ON "contacts"("email");

-- CreateIndex
CREATE UNIQUE INDEX "tags_nom_key" ON "tags"("nom");

-- CreateIndex
CREATE INDEX "imports_creeLe_idx" ON "imports"("creeLe");
