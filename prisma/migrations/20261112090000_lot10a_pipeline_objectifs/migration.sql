-- =============================================================================
--  Lot 10a — P+ et RDV séparés, pipeline des besoins, objectifs, réglages
-- =============================================================================
--  Écrite à la main (piège connu : `prisma migrate dev` devient interactif).
--  La REPRISE des données a été validée par Louis le 11/11/2026, ligne à
--  ligne. Chaque changement de statut ou d'étape repris est consigné au journal
--  avec l'origine MIGRATION et sans auteur — personne ne l'a décidé, et c'est
--  ce qu'il faut pouvoir constater.
-- =============================================================================

-- -----------------------------------------------------------------------------
--  1. Structure
-- -----------------------------------------------------------------------------

ALTER TABLE "activites" ADD COLUMN "etatRendezVous" TEXT,
ADD COLUMN "natureCompte" TEXT,
ADD COLUMN "rendezVousPrisLe" TIMESTAMP(3);

ALTER TABLE "besoins" ADD COLUMN "clotureLe" TIMESTAMP(3),
ADD COLUMN "commentaireCloture" TEXT,
ADD COLUMN "motifCloture" TEXT;

ALTER TABLE "comptes" ADD COLUMN "dejaClientAvantCrm" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "positionnements" ADD COLUMN "rtLe" TIMESTAMP(3);

ALTER TABLE "utilisateurs" ADD COLUMN "seuilAppelsParJour" INTEGER,
ADD COLUMN "seuilBesoinsPause" INTEGER,
ADD COLUMN "seuilRdvTroisSemaines" INTEGER;

CREATE TABLE "objectifs" (
    "id" TEXT NOT NULL,
    "utilisateurId" TEXT NOT NULL,
    "niveau" TEXT NOT NULL,
    "periodicite" TEXT NOT NULL,
    "debutPeriode" TEXT NOT NULL,
    "indicateur" TEXT NOT NULL,
    "prospectsSeulement" BOOLEAN NOT NULL DEFAULT false,
    "cible" INTEGER NOT NULL,
    "fixeParId" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    "archiveLe" TIMESTAMP(3),
    "archiveParId" TEXT,

    CONSTRAINT "objectifs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "parametres_pilotage" (
    "id" TEXT NOT NULL DEFAULT 'GENERAL',
    "seuilBesoinsPause" INTEGER NOT NULL DEFAULT 10,
    "seuilRdvTroisSemaines" INTEGER NOT NULL DEFAULT 6,
    "seuilAppelsParJour" INTEGER NOT NULL DEFAULT 15,
    "jourPointHebdo" INTEGER NOT NULL DEFAULT 1,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    "modifieParId" TEXT,

    CONSTRAINT "parametres_pilotage_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "objectifs_periodicite_debutPeriode_idx" ON "objectifs"("periodicite", "debutPeriode");
CREATE UNIQUE INDEX "objectifs_utilisateurId_niveau_periodicite_debutPeriode_ind_key" ON "objectifs"("utilisateurId", "niveau", "periodicite", "debutPeriode", "indicateur");
CREATE INDEX "activites_rendezVousPrisLe_idx" ON "activites"("rendezVousPrisLe");
CREATE INDEX "activites_etatRendezVous_dateActivite_idx" ON "activites"("etatRendezVous", "dateActivite");

ALTER TABLE "objectifs" ADD CONSTRAINT "objectifs_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "utilisateurs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "objectifs" ADD CONSTRAINT "objectifs_fixeParId_fkey" FOREIGN KEY ("fixeParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "objectifs" ADD CONSTRAINT "objectifs_archiveParId_fkey" FOREIGN KEY ("archiveParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "parametres_pilotage" ADD CONSTRAINT "parametres_pilotage_modifieParId_fkey" FOREIGN KEY ("modifieParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Le réglage général existe dès l'installation : le lire ne doit jamais
-- tomber sur une table vide.
INSERT INTO "parametres_pilotage" ("id", "modifieLe") VALUES ('GENERAL', CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;

-- -----------------------------------------------------------------------------
--  2. Permissions nouvelles
-- -----------------------------------------------------------------------------
--  Données à l'installation, comme celles des lots précédents : une
--  habilitation composée depuis l'écran ne les reçoit pas — c'est à son
--  propriétaire de décider.

-- Fixer les objectifs de ses n-1 : tous ceux qui encadrent.
INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_obj_' || md5(h."id"), h."id", 'FIXER_OBJECTIFS'
FROM "habilitations" h
WHERE h."code" IN ('COSMIC_FOUNDER', 'FOUNDER', 'DIRECTEUR', 'RESPONSABLE', 'MANAGER')
ON CONFLICT ("habilitationId", "permission") DO NOTHING;

-- Régler les seuils de charge et le jour du point hebdo : COSMIC FOUNDER.
INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_regl_' || md5(h."id"), h."id", 'REGLER_PILOTAGE'
FROM "habilitations" h
WHERE h."code" = 'COSMIC_FOUNDER'
ON CONFLICT ("habilitationId", "permission") DO NOTHING;

-- Déclarer un client d'avant le CRM : COSMIC FOUNDER et Founder.
INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_hist_' || md5(h."id"), h."id", 'DECLARER_CLIENT_HISTORIQUE'
FROM "habilitations" h
WHERE h."code" IN ('COSMIC_FOUNDER', 'FOUNDER')
ON CONFLICT ("habilitationId", "permission") DO NOTHING;

-- -----------------------------------------------------------------------------
--  3. Reprise des rendez-vous (décision A)
-- -----------------------------------------------------------------------------
--  P+ (prospect) et RDV (client) deviennent UN rendez-vous :
--    · passé  → RÉALISÉ ; à venir → PRIS ;
--    · étiquette figée : PROSPECT pour un ancien P+, CLIENT pour un ancien RDV ;
--    · date de prise : la plus ancienne entre la saisie et le rendez-vous —
--      la vraie n'a jamais été enregistrée.
--  L'étape stockée devient P_PLUS pour tous : chacun a été un rendez-vous
--  pris. Le RDV se lit désormais sur l'état « réalisé ».

INSERT INTO "journal_modifications"
    ("id", "evenementId", "objet", "objetId", "action", "champ", "ancienneValeur", "nouvelleValeur", "origine", "auteurId", "creeLe")
SELECT 'jrn_mig10a_rdv_' || md5(a."id"), 'evt_mig10a_rdv_' || md5(a."id"), 'ACTIVITE', a."id", 'MODIFICATION',
       'etatRendezVous', NULL,
       CASE WHEN a."dateActivite" > CURRENT_TIMESTAMP THEN 'PRIS' ELSE 'REALISE' END,
       'MIGRATION', NULL, CURRENT_TIMESTAMP
FROM "activites" a
WHERE a."etapeBusiness" IN ('P_PLUS', 'RDV');

INSERT INTO "journal_modifications"
    ("id", "evenementId", "objet", "objetId", "action", "champ", "ancienneValeur", "nouvelleValeur", "origine", "auteurId", "creeLe")
SELECT 'jrn_mig10a_etp_' || md5(a."id"), 'evt_mig10a_rdv_' || md5(a."id"), 'ACTIVITE', a."id", 'MODIFICATION',
       'etapeBusiness', 'RDV', 'P_PLUS', 'MIGRATION', NULL, CURRENT_TIMESTAMP
FROM "activites" a
WHERE a."etapeBusiness" = 'RDV';

UPDATE "activites" SET
    "etatRendezVous" = CASE WHEN "dateActivite" > CURRENT_TIMESTAMP THEN 'PRIS' ELSE 'REALISE' END,
    "rendezVousPrisLe" = LEAST("creeLe", "dateActivite"),
    "natureCompte" = CASE WHEN "etapeBusiness" = 'RDV' THEN 'CLIENT' ELSE 'PROSPECT' END,
    "etapeBusiness" = 'P_PLUS'
WHERE "etapeBusiness" IN ('P_PLUS', 'RDV');

-- -----------------------------------------------------------------------------
--  4. Reprise des positionnements
-- -----------------------------------------------------------------------------
--  Tous ont été créés au RT, CV joint : la date du RT est celle de leur
--  création, et ils comptent aussi comme CV envoyés (décision D).

UPDATE "positionnements" SET "rtLe" = "creeLe" WHERE "rtLe" IS NULL;

-- -----------------------------------------------------------------------------
--  5. Reprise des besoins (décision B)
-- -----------------------------------------------------------------------------
--  Les besoins clos gardent leur clôture, avec un motif de la nouvelle liste ;
--  les autres sont RECALCULÉS d'après leurs positionnements et missions, le
--  statut retenu étant le plus avancé — la même règle que
--  `statutBesoinCalcule` (src/lib/business.ts), écrite en SQL une seule fois.

CREATE TEMPORARY TABLE "reprise_besoins" AS
SELECT b."id", b."statut" AS "ancien",
    CASE
        WHEN b."statut" = 'PERDU' THEN 'PERDU'
        WHEN b."statut" = 'ANNULE' THEN 'ANNULE'
        WHEN EXISTS (SELECT 1 FROM "missions" m
                     WHERE m."besoinId" = b."id" AND m."demarrageReelLe" IS NOT NULL
                       AND m."statut" IN ('EN_COURS', 'TERMINEE')) THEN 'D_PLUS'
        WHEN b."statut" = 'GAGNE' THEN 'R_PLUS'
        WHEN EXISTS (SELECT 1 FROM "positionnements" p
                     LEFT JOIN "missions" m ON m."positionnementId" = p."id"
                     WHERE p."besoinId" = b."id" AND p."archiveLe" IS NULL AND p."etape" = 'R_PLUS'
                       AND (m."id" IS NULL OR m."statut" <> 'ANNULEE_AVANT_DEMARRAGE')) THEN 'R_PLUS'
        WHEN EXISTS (SELECT 1 FROM "positionnements" p
                     WHERE p."besoinId" = b."id" AND p."archiveLe" IS NULL AND p."etape" = 'RT') THEN 'RT'
        WHEN b."statut" = 'PROPOSITION'
          OR EXISTS (SELECT 1 FROM "positionnements" p
                     WHERE p."besoinId" = b."id" AND p."archiveLe" IS NULL) THEN 'SHOOTE'
        ELSE 'OUVERT'
    END AS "nouveau",
    b."motifPerte"
FROM "besoins" b;

INSERT INTO "journal_modifications"
    ("id", "evenementId", "objet", "objetId", "action", "champ", "ancienneValeur", "nouvelleValeur", "origine", "auteurId", "creeLe")
SELECT 'jrn_mig10a_bes_' || md5(r."id"), 'evt_mig10a_bes_' || md5(r."id"), 'BESOIN', r."id", 'MODIFICATION',
       'statut', r."ancien", r."nouveau", 'MIGRATION', NULL, CURRENT_TIMESTAMP
FROM "reprise_besoins" r
WHERE r."ancien" <> r."nouveau";

-- Le motif des besoins clos : « Autre » quand un texte avait été écrit (il
-- devient le commentaire), « Non renseigné (reprise) » sinon.
INSERT INTO "journal_modifications"
    ("id", "evenementId", "objet", "objetId", "action", "champ", "ancienneValeur", "nouvelleValeur", "origine", "auteurId", "creeLe")
SELECT 'jrn_mig10a_mot_' || md5(r."id"), 'evt_mig10a_bes_' || md5(r."id"), 'BESOIN', r."id", 'MODIFICATION',
       'motifCloture', NULL,
       CASE WHEN r."ancien" = 'PERDU' AND COALESCE(TRIM(r."motifPerte"), '') <> '' THEN 'AUTRE' ELSE 'NON_RENSEIGNE' END,
       'MIGRATION', NULL, CURRENT_TIMESTAMP
FROM "reprise_besoins" r
WHERE r."ancien" IN ('PERDU', 'ANNULE');

UPDATE "besoins" b SET
    "statut" = r."nouveau",
    "motifCloture" = CASE
        WHEN r."ancien" = 'PERDU' AND COALESCE(TRIM(r."motifPerte"), '') <> '' THEN 'AUTRE'
        WHEN r."ancien" IN ('PERDU', 'ANNULE') THEN 'NON_RENSEIGNE'
        ELSE NULL END,
    "commentaireCloture" = CASE WHEN r."ancien" IN ('PERDU', 'ANNULE') THEN NULLIF(TRIM(r."motifPerte"), '') ELSE NULL END,
    "clotureLe" = CASE WHEN r."ancien" IN ('PERDU', 'ANNULE') THEN b."modifieLe" ELSE NULL END
FROM "reprise_besoins" r
WHERE r."id" = b."id";

DROP TABLE "reprise_besoins";

ALTER TABLE "besoins" DROP COLUMN "motifPerte";
