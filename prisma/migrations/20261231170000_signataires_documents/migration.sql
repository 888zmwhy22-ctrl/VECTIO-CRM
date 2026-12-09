-- Documents générés (décisions de Louis du 09/12/2026) : qui signe, et ce
-- que Claude rédige. Additive : une colonne de délégation de signature, une
-- bascule de Claude (éteinte), une table des passages rédigés par besoin.
-- AlterTable
ALTER TABLE "parametres_pilotage" ADD COLUMN     "claudeDocumentsActif" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "utilisateurs" ADD COLUMN     "delegationSignatureAId" TEXT;

-- CreateTable
CREATE TABLE "redactions_documents_ia" (
    "id" TEXT NOT NULL,
    "besoinId" TEXT NOT NULL,
    "contexte" TEXT NOT NULL,
    "objectifs" TEXT NOT NULL,
    "methodologie" TEXT,
    "objetMission" TEXT NOT NULL,
    "telQueRedige" BOOLEAN NOT NULL DEFAULT true,
    "creeParId" TEXT,
    "modifieParId" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "redactions_documents_ia_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "redactions_documents_ia_besoinId_key" ON "redactions_documents_ia"("besoinId");

-- AddForeignKey
ALTER TABLE "utilisateurs" ADD CONSTRAINT "utilisateurs_delegationSignatureAId_fkey" FOREIGN KEY ("delegationSignatureAId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "redactions_documents_ia" ADD CONSTRAINT "redactions_documents_ia_besoinId_fkey" FOREIGN KEY ("besoinId") REFERENCES "besoins"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "redactions_documents_ia" ADD CONSTRAINT "redactions_documents_ia_creeParId_fkey" FOREIGN KEY ("creeParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "redactions_documents_ia" ADD CONSTRAINT "redactions_documents_ia_modifieParId_fkey" FOREIGN KEY ("modifieParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Les nouvelles pièces et les supports d'entretien, avec leur processus.
-- Aucune durée de conservation : Louis les saisit (décision D5).
INSERT INTO "types_documentaires" ("id", "code", "libelle", "nature", "processusCode", "ordre", "modifieLe") VALUES
  ('typ_fiscale', 'ATTESTATION_FISCALE', 'Attestation de régularité fiscale', 'PIECE', 'COM', 27, CURRENT_TIMESTAMP),
  ('typ_entretien_annuel', 'ENTRETIEN_ANNUEL', 'Support d''entretien annuel', 'PIECE', 'GRH', 28, CURRENT_TIMESTAMP),
  ('typ_entretien_pro', 'ENTRETIEN_PROFESSIONNEL', 'Support d''entretien professionnel', 'PIECE', 'GRH', 29, CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO NOTHING;
