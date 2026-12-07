-- Lot « Flunter » (décisions de Louis du 08/12/2026) : relecture automatique
-- des appels, envoi des listes en campagnes, « ne pas appeler ».
-- Additive : quatre tables techniques, aucune donnée existante ne change.

CREATE TABLE "lectures_flunter" (
    "utilisateurId" TEXT NOT NULL,
    "luLe" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "lectures_flunter_pkey" PRIMARY KEY ("utilisateurId")
);

CREATE TABLE "contacts_flunter" (
    "contactId" TEXT NOT NULL,
    "flunterUuid" TEXT NOT NULL,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "nePasAppelerLe" TIMESTAMP(3),
    CONSTRAINT "contacts_flunter_pkey" PRIMARY KEY ("contactId")
);

CREATE TABLE "campagnes_flunter" (
    "id" TEXT NOT NULL,
    "listeId" TEXT NOT NULL,
    "utilisateurId" TEXT NOT NULL,
    "campagneUuid" TEXT NOT NULL,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dernierEnvoiLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "campagnes_flunter_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "membres_campagnes_flunter" (
    "campagneId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "ajouteLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "retireLe" TIMESTAMP(3),
    CONSTRAINT "membres_campagnes_flunter_pkey" PRIMARY KEY ("campagneId","contactId")
);

CREATE UNIQUE INDEX "campagnes_flunter_listeId_utilisateurId_key" ON "campagnes_flunter"("listeId", "utilisateurId");
CREATE INDEX "membres_campagnes_flunter_contactId_idx" ON "membres_campagnes_flunter"("contactId");

ALTER TABLE "lectures_flunter" ADD CONSTRAINT "lectures_flunter_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "utilisateurs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "contacts_flunter" ADD CONSTRAINT "contacts_flunter_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "contacts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "campagnes_flunter" ADD CONSTRAINT "campagnes_flunter_listeId_fkey" FOREIGN KEY ("listeId") REFERENCES "listes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "campagnes_flunter" ADD CONSTRAINT "campagnes_flunter_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "utilisateurs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "membres_campagnes_flunter" ADD CONSTRAINT "membres_campagnes_flunter_campagneId_fkey" FOREIGN KEY ("campagneId") REFERENCES "campagnes_flunter"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "membres_campagnes_flunter" ADD CONSTRAINT "membres_campagnes_flunter_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "contacts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
