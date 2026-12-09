-- =============================================================================
--  Indicateurs qualité ISO 9001 — MGT-TAB-001 (décisions de Louis du
--  09/12/2026). ADDITIVE : des colonnes et des tables, des listes de départ,
--  les réglages pré-remplis depuis le fichier et une permission aux deux
--  Founders. Rien n'est retiré ni réécrit. Les besoins existants gardent
--  l'origine « NON_RENSEIGNE ».
-- =============================================================================
-- AlterTable
ALTER TABLE "besoins" ADD COLUMN     "aoReponse" TEXT,
ADD COLUMN     "aoReponseLe" TIMESTAMP(3),
ADD COLUMN     "aoResultat" TEXT,
ADD COLUMN     "aoResultatLe" TIMESTAMP(3),
ADD COLUMN     "appelOffres" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "origine" TEXT NOT NULL DEFAULT 'NON_RENSEIGNE',
ADD COLUMN     "plateformeCode" TEXT;

-- AlterTable
ALTER TABLE "parametres_qualite" ADD COLUMN     "alerteVisiteMedicaleJours" INTEGER NOT NULL DEFAULT 30,
ADD COLUMN     "delaiSaisieIndicateursJours" INTEGER NOT NULL DEFAULT 10;

-- CreateTable
CREATE TABLE "listes_besoin" (
    "liste" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "archiveLe" TIMESTAMP(3),
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "listes_besoin_pkey" PRIMARY KEY ("liste","code")
);

-- CreateTable
CREATE TABLE "visites_medicales" (
    "id" TEXT NOT NULL,
    "utilisateurId" TEXT,
    "candidatId" TEXT,
    "faiteLe" TIMESTAMP(3) NOT NULL,
    "prochaineLe" TIMESTAMP(3) NOT NULL,
    "saisieParId" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "visites_medicales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "enquetes_internes" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "societe" TEXT NOT NULL,
    "realiseeLe" TIMESTAMP(3) NOT NULL,
    "noteCentiemes" INTEGER NOT NULL,
    "repondants" INTEGER NOT NULL,
    "lienSharePoint" TEXT,
    "saisieParId" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "enquetes_internes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reunions_qualite" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "tenueLe" TIMESTAMP(3) NOT NULL,
    "compteRendu" TEXT,
    "lienSharePoint" TEXT,
    "creeParId" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reunions_qualite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "participants_reunions_qualite" (
    "reunionId" TEXT NOT NULL,
    "utilisateurId" TEXT NOT NULL,

    CONSTRAINT "participants_reunions_qualite_pkey" PRIMARY KEY ("reunionId","utilisateurId")
);

-- CreateTable
CREATE TABLE "decisions_qualite" (
    "id" TEXT NOT NULL,
    "reunionId" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "responsableId" TEXT,
    "echeanceLe" TIMESTAMP(3) NOT NULL,
    "statut" TEXT NOT NULL DEFAULT 'A_FAIRE',
    "realiseeLe" TIMESTAMP(3),
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "decisions_qualite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audits_internes" (
    "id" TEXT NOT NULL,
    "intitule" TEXT NOT NULL,
    "processus" TEXT,
    "prevuLe" TIMESTAMP(3) NOT NULL,
    "realiseLe" TIMESTAMP(3),
    "constats" TEXT,
    "lienSharePoint" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "audits_internes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mises_a_jour_risques" (
    "id" TEXT NOT NULL,
    "faiteLe" TIMESTAMP(3) NOT NULL,
    "prochaineLe" TIMESTAMP(3) NOT NULL,
    "lienSharePoint" TEXT,
    "saisieParId" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mises_a_jour_risques_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reglages_indicateurs_qualite" (
    "code" TEXT NOT NULL,
    "cibleCentiemes" INTEGER,
    "frequence" TEXT NOT NULL,
    "piloteId" TEXT,
    "commentaire" TEXT,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    "modifieParId" TEXT,

    CONSTRAINT "reglages_indicateurs_qualite_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "saisies_indicateurs_qualite" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "societe" TEXT NOT NULL,
    "mois" TEXT NOT NULL,
    "valeurCentiemes" BIGINT NOT NULL,
    "saisieParId" TEXT,
    "saisieLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "saisies_indicateurs_qualite_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "visites_medicales_utilisateurId_idx" ON "visites_medicales"("utilisateurId");

-- CreateIndex
CREATE INDEX "visites_medicales_candidatId_idx" ON "visites_medicales"("candidatId");

-- CreateIndex
CREATE INDEX "enquetes_internes_type_realiseeLe_idx" ON "enquetes_internes"("type", "realiseeLe");

-- CreateIndex
CREATE INDEX "reunions_qualite_type_tenueLe_idx" ON "reunions_qualite"("type", "tenueLe");

-- CreateIndex
CREATE INDEX "participants_reunions_qualite_utilisateurId_idx" ON "participants_reunions_qualite"("utilisateurId");

-- CreateIndex
CREATE INDEX "decisions_qualite_reunionId_idx" ON "decisions_qualite"("reunionId");

-- CreateIndex
CREATE INDEX "decisions_qualite_echeanceLe_idx" ON "decisions_qualite"("echeanceLe");

-- CreateIndex
CREATE INDEX "audits_internes_prevuLe_idx" ON "audits_internes"("prevuLe");

-- CreateIndex
CREATE INDEX "mises_a_jour_risques_faiteLe_idx" ON "mises_a_jour_risques"("faiteLe");

-- CreateIndex
CREATE INDEX "saisies_indicateurs_qualite_mois_idx" ON "saisies_indicateurs_qualite"("mois");

-- CreateIndex
CREATE UNIQUE INDEX "saisies_indicateurs_qualite_code_societe_mois_key" ON "saisies_indicateurs_qualite"("code", "societe", "mois");

-- CreateIndex
CREATE INDEX "besoins_origine_idx" ON "besoins"("origine");

-- AddForeignKey
ALTER TABLE "visites_medicales" ADD CONSTRAINT "visites_medicales_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "utilisateurs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visites_medicales" ADD CONSTRAINT "visites_medicales_candidatId_fkey" FOREIGN KEY ("candidatId") REFERENCES "candidats"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visites_medicales" ADD CONSTRAINT "visites_medicales_saisieParId_fkey" FOREIGN KEY ("saisieParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enquetes_internes" ADD CONSTRAINT "enquetes_internes_societe_fkey" FOREIGN KEY ("societe") REFERENCES "societes"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enquetes_internes" ADD CONSTRAINT "enquetes_internes_saisieParId_fkey" FOREIGN KEY ("saisieParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reunions_qualite" ADD CONSTRAINT "reunions_qualite_creeParId_fkey" FOREIGN KEY ("creeParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "participants_reunions_qualite" ADD CONSTRAINT "participants_reunions_qualite_reunionId_fkey" FOREIGN KEY ("reunionId") REFERENCES "reunions_qualite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "participants_reunions_qualite" ADD CONSTRAINT "participants_reunions_qualite_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "utilisateurs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "decisions_qualite" ADD CONSTRAINT "decisions_qualite_reunionId_fkey" FOREIGN KEY ("reunionId") REFERENCES "reunions_qualite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "decisions_qualite" ADD CONSTRAINT "decisions_qualite_responsableId_fkey" FOREIGN KEY ("responsableId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mises_a_jour_risques" ADD CONSTRAINT "mises_a_jour_risques_saisieParId_fkey" FOREIGN KEY ("saisieParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reglages_indicateurs_qualite" ADD CONSTRAINT "reglages_indicateurs_qualite_piloteId_fkey" FOREIGN KEY ("piloteId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reglages_indicateurs_qualite" ADD CONSTRAINT "reglages_indicateurs_qualite_modifieParId_fkey" FOREIGN KEY ("modifieParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saisies_indicateurs_qualite" ADD CONSTRAINT "saisies_indicateurs_qualite_societe_fkey" FOREIGN KEY ("societe") REFERENCES "societes"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saisies_indicateurs_qualite" ADD CONSTRAINT "saisies_indicateurs_qualite_saisieParId_fkey" FOREIGN KEY ("saisieParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- -----------------------------------------------------------------------------
--  Les listes d'un besoin, réglables par les Founders.
-- -----------------------------------------------------------------------------
INSERT INTO "listes_besoin" ("liste", "code", "libelle", "ordre", "modifieLe") VALUES
    ('ORIGINE', 'PLATEFORME', 'Plateforme de référencement', 10, CURRENT_TIMESTAMP),
    ('ORIGINE', 'AO_PUBLIC', 'Appel d''offres public', 20, CURRENT_TIMESTAMP),
    ('ORIGINE', 'PROSPECTION_TELEPHONIQUE', 'Prospection téléphonique', 30, CURRENT_TIMESTAMP),
    ('ORIGINE', 'LINKEDIN', 'LinkedIn', 40, CURRENT_TIMESTAMP),
    ('ORIGINE', 'RESEAU', 'Réseau', 50, CURRENT_TIMESTAMP),
    ('ORIGINE', 'CLIENT_EXISTANT', 'Client existant', 60, CURRENT_TIMESTAMP),
    ('ORIGINE', 'RECOMMANDATION', 'Recommandation', 70, CURRENT_TIMESTAMP),
    ('ORIGINE', 'AUTRE', 'Autre', 80, CURRENT_TIMESTAMP),
    ('PLATEFORME', 'LITTLE_BIG_CONNECTION', 'Little Big Connection', 10, CURRENT_TIMESTAMP),
    ('PLATEFORME', 'FREELANCE_REPUBLIK', 'Freelance Republik', 20, CURRENT_TIMESTAMP),
    ('PLATEFORME', 'AUTRE_PLATEFORME', 'Autre plateforme', 90, CURRENT_TIMESTAMP)
ON CONFLICT ("liste", "code") DO NOTHING;

-- -----------------------------------------------------------------------------
--  Les réglages des 41 indicateurs, tels que MGT-TAB-001 les fixe (cible en
--  CENTIÈMES de l'unité). Le pilote reste à choisir : une personne du CRM.
-- -----------------------------------------------------------------------------
INSERT INTO "reglages_indicateurs_qualite" ("code", "cibleCentiemes", "frequence", "modifieLe") VALUES
    ('COM_AO_TRANSFORMATION', 2500, 'MENSUELLE', CURRENT_TIMESTAMP),
    ('COM_RDV', 800, 'MENSUELLE', CURRENT_TIMESTAMP),
    ('COM_PROPOSITIONS', 400, 'MENSUELLE', CURRENT_TIMESTAMP),
    ('COM_AO_RECUS', 600, 'MENSUELLE', CURRENT_TIMESTAMP),
    ('COM_NOUVEAUX_CLIENTS', 100, 'MENSUELLE', CURRENT_TIMESTAMP),
    ('COM_BESOINS', 400, 'MENSUELLE', CURRENT_TIMESTAMP),
    ('COM_PROFILS_RETENUS', 4000, 'MENSUELLE', CURRENT_TIMESTAMP),
    ('COM_CLOSING', 1000, 'TRIMESTRIELLE', CURRENT_TIMESTAMP),
    ('COM_AO_REPONSE', 9000, 'MENSUELLE', CURRENT_TIMESTAMP),
    ('COM_SATISFACTION', 8000, 'ANNUELLE', CURRENT_TIMESTAMP),
    ('GRH_TURNOVER', 1000, 'TRIMESTRIELLE', CURRENT_TIMESTAMP),
    ('GRH_STAFFING', 9000, 'MENSUELLE', CURRENT_TIMESTAMP),
    ('GRH_DELAI_RECRUTEMENT', 1500, 'TRIMESTRIELLE', CURRENT_TIMESTAMP),
    ('GRH_FORMATION', 800, 'ANNUELLE', CURRENT_TIMESTAMP),
    ('GRH_ABSENTEISME', 500, 'MENSUELLE', CURRENT_TIMESTAMP),
    ('GRH_DOSSIERS_COMPLETS', 10000, 'TRIMESTRIELLE', CURRENT_TIMESTAMP),
    ('GRH_VISITES_MEDICALES', 10000, 'TRIMESTRIELLE', CURRENT_TIMESTAMP),
    ('GRH_ENTRETIENS_ANNUELS', 10000, 'ANNUELLE', CURRENT_TIMESTAMP),
    ('GRH_ENTRETIENS_PRO', 10000, 'BISANNUELLE', CURRENT_TIMESTAMP),
    ('GRH_SATISFACTION', 450, 'ANNUELLE', CURRENT_TIMESTAMP),
    ('GRH_CANDIDATS_RENCONTRES', 1000, 'MENSUELLE', CURRENT_TIMESTAMP),
    ('GRH_PERIODES_ESSAI', 0, 'MENSUELLE', CURRENT_TIMESTAMP),
    ('FIN_CA_REALISE', NULL, 'MENSUELLE', CURRENT_TIMESTAMP),
    ('FIN_MARGE_BRUTE', 3500, 'MENSUELLE', CURRENT_TIMESTAMP),
    ('FIN_DSO', 4500, 'MENSUELLE', CURRENT_TIMESTAMP),
    ('FIN_TRESORERIE', 300, 'MENSUELLE', CURRENT_TIMESTAMP),
    ('FIN_JOURS_FACTURES', 8000, 'MENSUELLE', CURRENT_TIMESTAMP),
    ('FIN_CHARGES_STRUCTURE', 4000, 'TRIMESTRIELLE', CURRENT_TIMESTAMP),
    ('FIN_FACTURES_ECHUES', 500, 'MENSUELLE', CURRENT_TIMESTAMP),
    ('FIN_ECART_CA', 1000, 'MENSUELLE_BILAN_TRIMESTRIEL', CURRENT_TIMESTAMP),
    ('FIN_DEPENDANCE_CLIENT', 3000, 'TRIMESTRIELLE', CURRENT_TIMESTAMP),
    ('MGT_OBJECTIFS', 9000, 'TRIMESTRIELLE', CURRENT_TIMESTAMP),
    ('MGT_NON_CONFORMITES', 0, 'TRIMESTRIELLE', CURRENT_TIMESTAMP),
    ('MGT_PLANS_ACTION', 9000, 'TRIMESTRIELLE', CURRENT_TIMESTAMP),
    ('MGT_PERCEPTION_SMQ', 800, 'SEMESTRIELLE', CURRENT_TIMESTAMP),
    ('MGT_REUNIONS', 400, 'TRIMESTRIELLE', CURRENT_TIMESTAMP),
    ('MGT_AMELIORATIONS', 300, 'ANNUELLE', CURRENT_TIMESTAMP),
    ('MGT_AUDITS', 10000, 'ANNUELLE', CURRENT_TIMESTAMP),
    ('MGT_RISQUES', 10000, 'SEMESTRIELLE', CURRENT_TIMESTAMP),
    ('MGT_REMONTEE', 9500, 'MENSUELLE', CURRENT_TIMESTAMP),
    ('MGT_REVUE_DIRECTION', 9000, 'ANNUELLE', CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO NOTHING;

-- -----------------------------------------------------------------------------
--  La permission de régler les listes d'un besoin, aux deux Founders.
-- -----------------------------------------------------------------------------
INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_orib_' || md5(h."id" || 'GERER_ORIGINES_BESOIN'), h."id", 'GERER_ORIGINES_BESOIN'
FROM "habilitations" h
WHERE h."verrouillee" = true OR h."code" = 'FOUNDER'
ON CONFLICT ("habilitationId", "permission") DO NOTHING;
