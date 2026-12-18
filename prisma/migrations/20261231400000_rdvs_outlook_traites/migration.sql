-- 18/12/2026 — Lot « Outlook : RDV inconnus actionnables ».
-- Une table technique, ADDITIVE : les rendez-vous Outlook avec un
-- interlocuteur inconnu que quelqu'un a écartés (« Ignorer »). Aucune identité
-- n'y est gardée ; la clé unique rend « Ignorer » idempotent par la base.

CREATE TABLE "rdvs_outlook_traites" (
    "id" TEXT NOT NULL,
    "sourceExterne" TEXT NOT NULL DEFAULT 'OUTLOOK_RDV',
    "sourceExterneId" TEXT NOT NULL,
    "utilisateurId" TEXT NOT NULL,
    "issue" TEXT NOT NULL,
    "traiteLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rdvs_outlook_traites_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "rdvs_outlook_traites_utilisateurId_idx" ON "rdvs_outlook_traites"("utilisateurId");

CREATE UNIQUE INDEX "rdvs_outlook_traites_sourceExterneId_key" ON "rdvs_outlook_traites"("sourceExterneId");

ALTER TABLE "rdvs_outlook_traites" ADD CONSTRAINT "rdvs_outlook_traites_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "utilisateurs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
