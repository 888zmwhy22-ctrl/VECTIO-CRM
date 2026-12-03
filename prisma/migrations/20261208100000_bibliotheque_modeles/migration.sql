-- Lot 11a — La bibliothèque de modèles : chaque modèle reçoit sa fiche ISO
-- (code, intitulé, processus, nature) et chaque version son indice de
-- révision. Les quatre modèles déjà déposés deviennent des modèles de la
-- bibliothèque sans rien redéposer : intitulé, processus et nature sont
-- posés ici ; leur CODE reste vide, Louis le choisit.

ALTER TABLE "modeles_documents" ADD COLUMN "code" TEXT;
ALTER TABLE "modeles_documents" ADD COLUMN "intitule" TEXT;
ALTER TABLE "modeles_documents" ADD COLUMN "processusCode" TEXT;
ALTER TABLE "modeles_documents" ADD COLUMN "natureCode" TEXT;
ALTER TABLE "modeles_documents" ADD COLUMN "retireLe" TIMESTAMP(3);
CREATE UNIQUE INDEX "modeles_documents_code_entite_key" ON "modeles_documents"("code", "entite");

ALTER TABLE "modeles_documents_versions" ADD COLUMN "indiceIso" TEXT;

UPDATE "modeles_documents" SET "intitule" = 'Proposition technique et financière (PTF)', "processusCode" = 'COM', "natureCode" = 'FOR' WHERE "type" = 'PTC';
UPDATE "modeles_documents" SET "intitule" = 'Ordre de mission', "processusCode" = 'GRH', "natureCode" = 'FOR' WHERE "type" = 'ORDRE_MISSION';
UPDATE "modeles_documents" SET "intitule" = 'Suivi de mission', "processusCode" = 'COM', "natureCode" = 'FOR' WHERE "type" = 'SUIVI_MISSION';
UPDATE "modeles_documents" SET "intitule" = 'Dossier de compétences', "processusCode" = 'COM', "natureCode" = 'FOR' WHERE "type" = 'DOSSIER_COMPETENCES';
