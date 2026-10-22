-- CreateTable
CREATE TABLE "connexions_microsoft" (
    "id" TEXT NOT NULL,
    "utilisateurId" TEXT NOT NULL,
    "jetonChiffre" TEXT NOT NULL,
    "portees" TEXT NOT NULL,
    "compteMicrosoft" TEXT NOT NULL,
    "connecteLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoqueeLe" TIMESTAMP(3),
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "connexions_microsoft_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "connexions_microsoft_utilisateurId_key" ON "connexions_microsoft"("utilisateurId");

-- AddForeignKey
ALTER TABLE "connexions_microsoft" ADD CONSTRAINT "connexions_microsoft_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "utilisateurs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
