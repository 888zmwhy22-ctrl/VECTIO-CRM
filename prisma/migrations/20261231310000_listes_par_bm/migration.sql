-- Lot « Listes par BM » (16/12/2026, décisions de Louis). ADDITIVE : trois
-- colonnes nullables, deux clés étrangères, deux index. Rien n'est supprimé.

-- Le BM qui prospecte la liste, distinct de qui l'a créée.
ALTER TABLE "listes" ADD COLUMN "proprietaireId" TEXT;
-- « Terminer la liste » : une liste terminée n'est plus active.
ALTER TABLE "listes" ADD COLUMN "termineeLe" TIMESTAMP(3);
ALTER TABLE "listes" ADD COLUMN "termineeParId" TEXT;
-- Le nom de la répartition qui a fait naître la liste.
ALTER TABLE "listes" ADD COLUMN "repartition" TEXT;

ALTER TABLE "listes" ADD CONSTRAINT "listes_proprietaireId_fkey" FOREIGN KEY ("proprietaireId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "listes" ADD CONSTRAINT "listes_termineeParId_fkey" FOREIGN KEY ("termineeParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "listes_proprietaireId_idx" ON "listes"("proprietaireId");

-- Au plus une liste ACTIVE par répartition et par BM : relancer la
-- répartition COMPLÈTE la liste active du BM. Une liste terminée ne se
-- rouvre jamais par une répartition : une nouvelle naît à côté.
CREATE UNIQUE INDEX "listes_repartition_proprietaire_unique" ON "listes"("repartition", "proprietaireId") WHERE "repartition" IS NOT NULL AND "termineeLe" IS NULL;

-- Reprise : le BM d'une liste existante est celui qui l'a créée.
UPDATE "listes" SET "proprietaireId" = "creeParId" WHERE "proprietaireId" IS NULL;
