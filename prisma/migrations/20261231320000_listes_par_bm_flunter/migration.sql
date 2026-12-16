-- Lot « Listes par BM », lots 2 et 3 (16/12/2026) — ADDITIF SEULEMENT.
-- Campagne Flunter au BM de la liste, correspondance des utilisateurs Flunter,
-- appels à auteur à confirmer, provenance (campagne, liste, BM) d'un appel.

-- AlterTable
ALTER TABLE "campagnes_flunter" ADD COLUMN     "proprietaireAligneLe" TIMESTAMP(3),
ADD COLUMN     "remplaceeLe" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "correspondances_flunter" (
    "flunterUuid" TEXT NOT NULL,
    "email" TEXT,
    "nom" TEXT,
    "utilisateurId" TEXT,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "correspondances_flunter_pkey" PRIMARY KEY ("flunterUuid")
);

-- CreateTable
CREATE TABLE "appels_flunter_sans_auteur" (
    "id" TEXT NOT NULL,
    "appelUuid" TEXT NOT NULL,
    "le" TIMESTAMP(3) NOT NULL,
    "dureeSecondes" INTEGER NOT NULL DEFAULT 0,
    "issueFlunter" INTEGER,
    "flunterUserUuid" TEXT,
    "flunterUserEmail" TEXT,
    "flunterUserNom" TEXT,
    "campagneUuid" TEXT,
    "contactId" TEXT,
    "oppositionPoseeLe" TIMESTAMP(3),
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "traiteLe" TIMESTAMP(3),
    "traiteParId" TEXT,
    "auteurId" TEXT,
    "ignore" BOOLEAN NOT NULL DEFAULT false,
    "activiteId" TEXT,

    CONSTRAINT "appels_flunter_sans_auteur_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "provenances_appels_flunter" (
    "activiteId" TEXT NOT NULL,
    "campagneUuid" TEXT,
    "listeId" TEXT,
    "listeNom" TEXT,
    "bmId" TEXT,

    CONSTRAINT "provenances_appels_flunter_pkey" PRIMARY KEY ("activiteId")
);

-- CreateIndex
CREATE INDEX "correspondances_flunter_utilisateurId_idx" ON "correspondances_flunter"("utilisateurId");

-- CreateIndex
CREATE UNIQUE INDEX "appels_flunter_sans_auteur_appelUuid_key" ON "appels_flunter_sans_auteur"("appelUuid");

-- CreateIndex
CREATE INDEX "appels_flunter_sans_auteur_traiteLe_idx" ON "appels_flunter_sans_auteur"("traiteLe");

-- CreateIndex
CREATE INDEX "provenances_appels_flunter_bmId_idx" ON "provenances_appels_flunter"("bmId");

-- AddForeignKey
ALTER TABLE "correspondances_flunter" ADD CONSTRAINT "correspondances_flunter_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "utilisateurs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appels_flunter_sans_auteur" ADD CONSTRAINT "appels_flunter_sans_auteur_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "contacts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appels_flunter_sans_auteur" ADD CONSTRAINT "appels_flunter_sans_auteur_traiteParId_fkey" FOREIGN KEY ("traiteParId") REFERENCES "utilisateurs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appels_flunter_sans_auteur" ADD CONSTRAINT "appels_flunter_sans_auteur_auteurId_fkey" FOREIGN KEY ("auteurId") REFERENCES "utilisateurs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "provenances_appels_flunter" ADD CONSTRAINT "provenances_appels_flunter_activiteId_fkey" FOREIGN KEY ("activiteId") REFERENCES "activites"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "provenances_appels_flunter" ADD CONSTRAINT "provenances_appels_flunter_bmId_fkey" FOREIGN KEY ("bmId") REFERENCES "utilisateurs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


