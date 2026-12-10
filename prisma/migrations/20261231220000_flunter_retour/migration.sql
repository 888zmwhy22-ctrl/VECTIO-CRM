-- Flunter, retour complet (10/12/2026) : le miroir de l'état Flunter d'un
-- contact, et la correspondance des statuts de lead. Additive seulement.
ALTER TABLE "contacts_flunter" ADD COLUMN "statutFlunter" TEXT;
ALTER TABLE "contacts_flunter" ADD COLUMN "issueFlunter" INTEGER;
ALTER TABLE "contacts_flunter" ADD COLUMN "appelsFlunter" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "contacts_flunter" ADD COLUMN "dernierAppelFlunterLe" TIMESTAMP(3);
ALTER TABLE "contacts_flunter" ADD COLUMN "reluLe" TIMESTAMP(3);

CREATE TABLE "statuts_flunter" (
    "cleFlunter" TEXT NOT NULL,
    "libelleFlunter" TEXT NOT NULL,
    "statutContact" TEXT,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "statuts_flunter_pkey" PRIMARY KEY ("cleFlunter")
);
