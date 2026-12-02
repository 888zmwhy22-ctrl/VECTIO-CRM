-- Lot « Documents de mission » (02/12/2026) : modèles Word versionnés par
-- société, documents générés rattachés à leur besoin et à leur version de
-- modèle, cases de frais de la mission, téléphone professionnel. Additive.
-- AlterTable
ALTER TABLE "documents" ADD COLUMN     "besoinId" TEXT,
ADD COLUMN     "modeleVersionId" TEXT;

-- AlterTable
ALTER TABLE "missions" ADD COLUMN     "fraisForfaitSite" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "fraisTicketRestaurant" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "fraisTransportsEnCommun" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "utilisateurs" ADD COLUMN     "telephone" TEXT;

-- CreateTable
CREATE TABLE "modeles_documents" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "entite" TEXT NOT NULL,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "modeles_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "modeles_documents_versions" (
    "id" TEXT NOT NULL,
    "modeleId" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "nomFichier" TEXT NOT NULL,
    "tailleOctets" INTEGER NOT NULL,
    "contenu" BYTEA NOT NULL,
    "commentaire" TEXT,
    "alertes" TEXT,
    "deposeParId" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "modeles_documents_versions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "modeles_documents_type_entite_key" ON "modeles_documents"("type", "entite");

-- CreateIndex
CREATE UNIQUE INDEX "modeles_documents_versions_modeleId_numero_key" ON "modeles_documents_versions"("modeleId", "numero");

-- CreateIndex
CREATE INDEX "documents_besoinId_idx" ON "documents"("besoinId");

-- CreateIndex
CREATE INDEX "documents_modeleVersionId_idx" ON "documents"("modeleVersionId");

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_besoinId_fkey" FOREIGN KEY ("besoinId") REFERENCES "besoins"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_modeleVersionId_fkey" FOREIGN KEY ("modeleVersionId") REFERENCES "modeles_documents_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "modeles_documents" ADD CONSTRAINT "modeles_documents_entite_fkey" FOREIGN KEY ("entite") REFERENCES "societes"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "modeles_documents_versions" ADD CONSTRAINT "modeles_documents_versions_modeleId_fkey" FOREIGN KEY ("modeleId") REFERENCES "modeles_documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "modeles_documents_versions" ADD CONSTRAINT "modeles_documents_versions_deposeParId_fkey" FOREIGN KEY ("deposeParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Les modèles se règlent par les Founders (décision de Louis) : la
-- permission va aux habilitations qui règlent déjà les paramètres financiers.
INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_gmd_' || md5(p."habilitationId"), p."habilitationId", 'GERER_MODELES_DOCUMENTS'
FROM "permissions_habilitation" p
WHERE p."permission" = 'GERER_PARAMETRES_FINANCIERS'
ON CONFLICT ("habilitationId", "permission") DO NOTHING;
