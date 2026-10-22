-- Les vues d'explorateur mises de côté (lot 7, étape 7).
--
-- On stocke la CHAÎNE DE REQUÊTE, pas des colonnes : une vue enregistrée est
-- un lien, ce qui la rend partageable sans rien de plus et évite d'ajouter une
-- colonne ici chaque fois que l'explorateur gagne un filtre. La page revalide
-- ce texte par son schéma Zod, comme une URL tapée à la main.
--
-- Le nom est unique pour tout le groupe : les vues sont partagées, et deux
-- vues du même nom seraient indiscernables dans le menu.

-- CreateTable
CREATE TABLE "vues_financieres" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "requete" TEXT NOT NULL,
    "creeParId" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vues_financieres_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "vues_financieres_nom_key" ON "vues_financieres"("nom");

-- AddForeignKey
ALTER TABLE "vues_financieres" ADD CONSTRAINT "vues_financieres_creeParId_fkey" FOREIGN KEY ("creeParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
