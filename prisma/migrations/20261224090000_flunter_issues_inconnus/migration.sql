-- Lot « Flunter » (décisions de Louis du 08/12/2026) : la correspondance des
-- issues d'appel Flunter, et les appels vers des contacts inconnus du CRM.
-- Additive : deux tables nouvelles, aucune donnée existante ne change.

CREATE TABLE "issues_flunter" (
    "valeurFlunter" INTEGER NOT NULL,
    "libelleFlunter" TEXT NOT NULL,
    "issueAppel" TEXT,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "issues_flunter_pkey" PRIMARY KEY ("valeurFlunter")
);

CREATE TABLE "appels_flunter_inconnus" (
    "id" TEXT NOT NULL,
    "appelUuid" TEXT NOT NULL,
    "utilisateurId" TEXT NOT NULL,
    "le" TIMESTAMP(3) NOT NULL,
    "dureeSecondes" INTEGER NOT NULL DEFAULT 0,
    "issueAppel" TEXT,
    "flunterContactUuid" TEXT,
    "prenom" TEXT,
    "nom" TEXT,
    "email" TEXT,
    "telephone" TEXT,
    "entreprise" TEXT,
    "poste" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "traiteLe" TIMESTAMP(3),
    "contactId" TEXT,
    CONSTRAINT "appels_flunter_inconnus_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "appels_flunter_inconnus_appelUuid_key" ON "appels_flunter_inconnus"("appelUuid");
CREATE INDEX "appels_flunter_inconnus_utilisateurId_traiteLe_idx" ON "appels_flunter_inconnus"("utilisateurId", "traiteLe");

ALTER TABLE "appels_flunter_inconnus" ADD CONSTRAINT "appels_flunter_inconnus_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "utilisateurs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "appels_flunter_inconnus" ADD CONSTRAINT "appels_flunter_inconnus_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "contacts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
