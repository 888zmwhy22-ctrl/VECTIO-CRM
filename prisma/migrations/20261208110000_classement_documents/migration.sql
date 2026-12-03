-- Lot 11a : le classement des documents (ISO 9001, 7.5).

-- 1. La référence d'un candidat (« C-0142 »), qui nomme son dossier de
--    rangement à la place de son nom (décision D4). Même écriture que la
--    référence d'un besoin (lot 10d) : numérotée dans l'ordre de création,
--    puis la séquence reprend après le dernier numéro.
CREATE SEQUENCE "candidats_numero_seq";
ALTER TABLE "candidats" ADD COLUMN "numero" INTEGER;
UPDATE "candidats" AS c
SET "numero" = o.rang
FROM (SELECT "id", ROW_NUMBER() OVER (ORDER BY "creeLe", "id") AS rang FROM "candidats") AS o
WHERE c."id" = o."id";
SELECT setval('"candidats_numero_seq"', COALESCE((SELECT MAX("numero") FROM "candidats"), 0) + 1, false);
ALTER TABLE "candidats" ALTER COLUMN "numero" SET DEFAULT nextval('"candidats_numero_seq"');
ALTER TABLE "candidats" ALTER COLUMN "numero" SET NOT NULL;
ALTER SEQUENCE "candidats_numero_seq" OWNED BY "candidats"."numero";
CREATE UNIQUE INDEX "candidats_numero_key" ON "candidats"("numero");

-- 2. Ce qu'un document reçoit à son dépôt : sa société, son processus, le
--    chemin où il a été rangé (il le garde : changer la règle ne déplace
--    rien), son statut et sa date de signature. Les documents d'avant ce lot
--    restent vides : pas de reprise des anciens dossiers (plan, étape 3).
ALTER TABLE "documents" ADD COLUMN "entite" TEXT;
ALTER TABLE "documents" ADD COLUMN "processusCode" TEXT;
ALTER TABLE "documents" ADD COLUMN "cheminClassement" TEXT;
ALTER TABLE "documents" ADD COLUMN "statut" TEXT;
ALTER TABLE "documents" ADD COLUMN "signeLe" TIMESTAMP(3);
CREATE INDEX "documents_entite_processusCode_idx" ON "documents"("entite", "processusCode");
CREATE INDEX "documents_creeLe_idx" ON "documents"("creeLe");
