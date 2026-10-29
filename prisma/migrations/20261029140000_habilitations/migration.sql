-- =============================================================================
--  Lot 8 — Les droits deviennent des données
-- =============================================================================
--  Le rôle disparaît ; l'habilitation prend sa place. Cette migration fait
--  trois choses, dans cet ordre, et la troisième est la seule qui compte
--  vraiment : PERSONNE NE DOIT PERDRE SON ACCÈS.
--
--    1. les deux tables (habilitations, permissions_habilitation) ;
--    2. les sept habilitations livrées avec le produit, et leurs permissions ;
--    3. le transfert de chaque utilisateur, d'après son ancien rôle.
--
--  ÉCRITE À LA MAIN, parce que `prisma migrate dev` devient interactif dès
--  qu'il veut confirmer une contrainte d'unicité, et qu'il ne sait pas
--  déplacer des données.
--
--  LE CAS SUPPORT EST TRAITÉ À PART. Ce rôle lisait tout le groupe, voyait les
--  salaires, déclenchait les synchronisations et n'écrivait rien : aucune des
--  sept nouvelles habilitations ne lui ressemble. Le convertir au plus proche
--  lui donnerait des droits d'écriture qu'il n'a jamais eus ; le convertir au
--  plus restreint lui retirerait en silence ce qu'il voyait. On le DÉSACTIVE
--  donc, sans habilitation, et on le journalise : un humain décidera.
-- =============================================================================

-- -----------------------------------------------------------------------------
--  1. Les tables
-- -----------------------------------------------------------------------------

CREATE TABLE "habilitations" (
    "id"           TEXT NOT NULL,
    "nom"          TEXT NOT NULL,
    "description"  TEXT,
    "code"         TEXT,
    "portee"       TEXT NOT NULL DEFAULT 'SOI',
    "accueil"      TEXT NOT NULL DEFAULT 'jour',
    "vuePilotage"  TEXT NOT NULL DEFAULT 'affaires',
    "verrouillee"  BOOLEAN NOT NULL DEFAULT false,
    "archiveLe"    TIMESTAMP(3),
    "archiveParId" TEXT,
    "creeLe"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe"    TIMESTAMP(3) NOT NULL,

    CONSTRAINT "habilitations_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "habilitations_nom_key" ON "habilitations"("nom");
CREATE UNIQUE INDEX "habilitations_code_key" ON "habilitations"("code");

CREATE TABLE "permissions_habilitation" (
    "id"             TEXT NOT NULL,
    "habilitationId" TEXT NOT NULL,
    "permission"     TEXT NOT NULL,

    CONSTRAINT "permissions_habilitation_pkey" PRIMARY KEY ("id")
);

-- La contrainte dit la règle : une permission accordée une fois l'est pour de
-- bon. Sans elle, une case cochée deux fois ne se décocherait qu'à moitié.
CREATE UNIQUE INDEX "permissions_habilitation_habilitationId_permission_key"
    ON "permissions_habilitation"("habilitationId", "permission");

ALTER TABLE "permissions_habilitation"
    ADD CONSTRAINT "permissions_habilitation_habilitationId_fkey"
    FOREIGN KEY ("habilitationId") REFERENCES "habilitations"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "habilitations"
    ADD CONSTRAINT "habilitations_archiveParId_fkey"
    FOREIGN KEY ("archiveParId") REFERENCES "utilisateurs"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

-- -----------------------------------------------------------------------------
--  2. Les sept habilitations livrées
-- -----------------------------------------------------------------------------
--  L'ordre des lignes est celui de l'écran : du plus étendu au plus restreint.
--  Seule COSMIC FOUNDER est verrouillée — c'est elle qui garantit qu'il reste
--  toujours quelqu'un pour rouvrir la porte.

INSERT INTO "habilitations"
    ("id", "nom", "description", "code", "portee", "accueil", "vuePilotage", "verrouillee", "modifieLe")
VALUES
    ('hab_cosmic_founder', 'COSMIC FOUNDER',
     'Toutes les permissions, sans exception. Verrouillée : ni modifiable, ni archivable.',
     'COSMIC_FOUNDER', 'GROUPE', 'pilotage', 'direction', true, CURRENT_TIMESTAMP),
    ('hab_founder', 'Founder',
     'Toutes les données métier du groupe, salaires compris. Ni gestion des utilisateurs, ni réglages techniques.',
     'FOUNDER', 'GROUPE', 'pilotage', 'direction', false, CURRENT_TIMESTAMP),
    ('hab_directeur', 'Directeur',
     'Pilote le groupe : toutes les affaires, les deux entités, les coûts et l''organigramme.',
     'DIRECTEUR', 'GROUPE', 'pilotage', 'direction', false, CURRENT_TIMESTAMP),
    ('hab_responsable', 'Responsable',
     'Son équipe et celles qui en dépendent : les affaires, les coûts de son périmètre, la répartition des comptes.',
     'RESPONSABLE', 'EQUIPE', 'pilotage', 'equipe', false, CURRENT_TIMESTAMP),
    ('hab_manager', 'Manager',
     'Ingénieur d''affaires : son portefeuille et celui des personnes qu''il encadre.',
     'MANAGER', 'EQUIPE', 'jour', 'affaires', false, CURRENT_TIMESTAMP),
    ('hab_recruteur', 'Recruteur',
     'Le vivier, les entretiens et le suivi des candidats. Ne négocie pas les tarifs.',
     'RECRUTEUR', 'EQUIPE', 'pipeline', 'affaires', false, CURRENT_TIMESTAMP),
    ('hab_alternant', 'Alternant',
     'Consulte et saisit son activité sur son propre portefeuille. Aucun tarif, aucun coût.',
     'ALTERNANT', 'SOI', 'jour', 'affaires', false, CURRENT_TIMESTAMP);

-- Les permissions, habilitation par habilitation. Écrites en toutes lettres
-- plutôt que calculées : cette liste EST la grille validée, et on doit pouvoir
-- la relire ligne à ligne sans dérouler un programme.
INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT
    'perm_' || md5("habilitationId" || ':' || "permission"),
    "habilitationId",
    "permission"
FROM (VALUES
    -- COSMIC FOUNDER : tout le catalogue.
    ('hab_cosmic_founder', 'PROSPECTION_VOIR'),
    ('hab_cosmic_founder', 'PROSPECTION_MODIFIER'),
    ('hab_cosmic_founder', 'PROSPECTION_IMPORTER'),
    ('hab_cosmic_founder', 'GERER_RGPD'),
    ('hab_cosmic_founder', 'RECRUTEMENT_VOIR'),
    ('hab_cosmic_founder', 'RECRUTEMENT_MODIFIER'),
    ('hab_cosmic_founder', 'RECRUTEMENT_IMPORTER'),
    ('hab_cosmic_founder', 'PLACEMENT_VOIR'),
    ('hab_cosmic_founder', 'PLACEMENT_MODIFIER'),
    ('hab_cosmic_founder', 'PLACEMENT_SAISIR_TJM_VENDU'),
    ('hab_cosmic_founder', 'FINANCE_VOIR_COUTS'),
    ('hab_cosmic_founder', 'FINANCE_MODIFIER_COUTS'),
    ('hab_cosmic_founder', 'FINANCE_EXPLORER'),
    ('hab_cosmic_founder', 'FINANCE_RAPPROCHER'),
    ('hab_cosmic_founder', 'FINANCE_SYNCHRONISER'),
    ('hab_cosmic_founder', 'SAISIR_SON_ACTIVITE'),
    ('hab_cosmic_founder', 'REPARTIR_SES_COMPTES'),
    ('hab_cosmic_founder', 'EXPORTER'),
    ('hab_cosmic_founder', 'JOURNAL_COMPLET'),
    ('hab_cosmic_founder', 'GERER_UTILISATEURS'),
    ('hab_cosmic_founder', 'GERER_HABILITATIONS'),
    ('hab_cosmic_founder', 'GERER_ORGANIGRAMME'),
    ('hab_cosmic_founder', 'GERER_REGLAGES'),
    ('hab_cosmic_founder', 'VOIR_COMME'),

    -- Founder : le métier en entier, sans l'administration.
    ('hab_founder', 'PROSPECTION_VOIR'),
    ('hab_founder', 'PROSPECTION_MODIFIER'),
    ('hab_founder', 'PROSPECTION_IMPORTER'),
    ('hab_founder', 'RECRUTEMENT_VOIR'),
    ('hab_founder', 'RECRUTEMENT_MODIFIER'),
    ('hab_founder', 'RECRUTEMENT_IMPORTER'),
    ('hab_founder', 'PLACEMENT_VOIR'),
    ('hab_founder', 'PLACEMENT_MODIFIER'),
    ('hab_founder', 'PLACEMENT_SAISIR_TJM_VENDU'),
    ('hab_founder', 'FINANCE_VOIR_COUTS'),
    ('hab_founder', 'FINANCE_MODIFIER_COUTS'),
    ('hab_founder', 'FINANCE_EXPLORER'),
    ('hab_founder', 'FINANCE_RAPPROCHER'),
    ('hab_founder', 'SAISIR_SON_ACTIVITE'),
    ('hab_founder', 'REPARTIR_SES_COMPTES'),
    ('hab_founder', 'EXPORTER'),
    ('hab_founder', 'JOURNAL_COMPLET'),

    -- Directeur : reprend EXACTEMENT les droits de l'ancien rôle DIRECTION —
    -- tout le métier, l'organigramme, les coûts, la synchronisation ; pas la
    -- distribution des droits, qui permettrait de s'octroyer le reste.
    ('hab_directeur', 'PROSPECTION_VOIR'),
    ('hab_directeur', 'PROSPECTION_MODIFIER'),
    ('hab_directeur', 'PROSPECTION_IMPORTER'),
    ('hab_directeur', 'RECRUTEMENT_VOIR'),
    ('hab_directeur', 'RECRUTEMENT_MODIFIER'),
    ('hab_directeur', 'RECRUTEMENT_IMPORTER'),
    ('hab_directeur', 'PLACEMENT_VOIR'),
    ('hab_directeur', 'PLACEMENT_MODIFIER'),
    ('hab_directeur', 'PLACEMENT_SAISIR_TJM_VENDU'),
    ('hab_directeur', 'FINANCE_VOIR_COUTS'),
    ('hab_directeur', 'FINANCE_MODIFIER_COUTS'),
    ('hab_directeur', 'FINANCE_EXPLORER'),
    ('hab_directeur', 'FINANCE_RAPPROCHER'),
    ('hab_directeur', 'FINANCE_SYNCHRONISER'),
    ('hab_directeur', 'SAISIR_SON_ACTIVITE'),
    ('hab_directeur', 'REPARTIR_SES_COMPTES'),
    ('hab_directeur', 'EXPORTER'),
    ('hab_directeur', 'JOURNAL_COMPLET'),
    ('hab_directeur', 'GERER_ORGANIGRAMME'),

    -- Responsable : l'ancien MANAGER. Périmètre d'équipe, réattribution, et
    -- depuis le lot 8 la lecture des coûts de SON périmètre.
    ('hab_responsable', 'PROSPECTION_VOIR'),
    ('hab_responsable', 'PROSPECTION_MODIFIER'),
    ('hab_responsable', 'PROSPECTION_IMPORTER'),
    ('hab_responsable', 'RECRUTEMENT_VOIR'),
    ('hab_responsable', 'RECRUTEMENT_MODIFIER'),
    ('hab_responsable', 'RECRUTEMENT_IMPORTER'),
    ('hab_responsable', 'PLACEMENT_VOIR'),
    ('hab_responsable', 'PLACEMENT_MODIFIER'),
    ('hab_responsable', 'PLACEMENT_SAISIR_TJM_VENDU'),
    ('hab_responsable', 'FINANCE_VOIR_COUTS'),
    ('hab_responsable', 'SAISIR_SON_ACTIVITE'),
    ('hab_responsable', 'REPARTIR_SES_COMPTES'),
    ('hab_responsable', 'EXPORTER'),

    -- Manager : l'ancien COMMERCIAL.
    ('hab_manager', 'PROSPECTION_VOIR'),
    ('hab_manager', 'PROSPECTION_MODIFIER'),
    ('hab_manager', 'PROSPECTION_IMPORTER'),
    ('hab_manager', 'RECRUTEMENT_VOIR'),
    ('hab_manager', 'RECRUTEMENT_MODIFIER'),
    ('hab_manager', 'RECRUTEMENT_IMPORTER'),
    ('hab_manager', 'PLACEMENT_VOIR'),
    ('hab_manager', 'PLACEMENT_MODIFIER'),
    ('hab_manager', 'PLACEMENT_SAISIR_TJM_VENDU'),
    ('hab_manager', 'FINANCE_VOIR_COUTS'),
    ('hab_manager', 'SAISIR_SON_ACTIVITE'),

    -- Recruteur : le vivier et les entretiens. Pas de tarif.
    ('hab_recruteur', 'PROSPECTION_VOIR'),
    ('hab_recruteur', 'RECRUTEMENT_VOIR'),
    ('hab_recruteur', 'RECRUTEMENT_MODIFIER'),
    ('hab_recruteur', 'RECRUTEMENT_IMPORTER'),
    ('hab_recruteur', 'PLACEMENT_VOIR'),
    ('hab_recruteur', 'PLACEMENT_MODIFIER'),
    ('hab_recruteur', 'SAISIR_SON_ACTIVITE'),

    -- Alternant : consulte, et consigne ce qu'il fait.
    ('hab_alternant', 'PROSPECTION_VOIR'),
    ('hab_alternant', 'PROSPECTION_MODIFIER'),
    ('hab_alternant', 'RECRUTEMENT_VOIR'),
    ('hab_alternant', 'RECRUTEMENT_MODIFIER'),
    ('hab_alternant', 'PLACEMENT_VOIR'),
    ('hab_alternant', 'SAISIR_SON_ACTIVITE')
) AS grille("habilitationId", "permission");

-- -----------------------------------------------------------------------------
--  3. Les utilisateurs
-- -----------------------------------------------------------------------------

ALTER TABLE "utilisateurs" ADD COLUMN "habilitationId" TEXT;
ALTER TABLE "utilisateurs" ADD COLUMN "intitulePoste" TEXT;

ALTER TABLE "utilisateurs"
    ADD CONSTRAINT "utilisateurs_habilitationId_fkey"
    FOREIGN KEY ("habilitationId") REFERENCES "habilitations"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

-- Le transfert. Chaque ancien rôle vers son équivalent, SUPPORT excepté.
UPDATE "utilisateurs" SET "habilitationId" = 'hab_cosmic_founder' WHERE "role" = 'ADMIN';
UPDATE "utilisateurs" SET "habilitationId" = 'hab_directeur'      WHERE "role" = 'DIRECTION';
UPDATE "utilisateurs" SET "habilitationId" = 'hab_responsable'    WHERE "role" = 'MANAGER';
UPDATE "utilisateurs" SET "habilitationId" = 'hab_manager'        WHERE "role" = 'COMMERCIAL';
UPDATE "utilisateurs" SET "habilitationId" = 'hab_recruteur'      WHERE "role" = 'RECRUTEUR';

-- SUPPORT : désactivé, sans habilitation, et consigné. La ligne de journal
-- porte l'origine MIGRATION et aucun auteur, parce que personne n'a pris
-- cette décision — c'est précisément ce qu'il faut pouvoir constater.
INSERT INTO "journal_modifications"
    ("id", "evenementId", "objet", "objetId", "action", "champ",
     "ancienneValeur", "nouvelleValeur", "origine", "auteurId", "creeLe")
SELECT
    'jrn_mig8_' || md5("id" || ':actif'),
    'evt_mig8_' || md5("id"),
    'UTILISATEUR',
    "id",
    'MODIFICATION',
    'actif',
    'Oui',
    'Non',
    'MIGRATION',
    NULL,
    CURRENT_TIMESTAMP
FROM "utilisateurs"
WHERE "role" = 'SUPPORT' AND "actif" = true;

UPDATE "utilisateurs"
SET "actif" = false, "habilitationId" = NULL
WHERE "role" = 'SUPPORT';

-- Un rôle inconnu — base modifiée à la main, rôle retiré en cours de route —
-- subit le même sort qu'un SUPPORT : aucun accès, et un humain décide. Ouvrir
-- par défaut serait la pire des réponses à une valeur qu'on ne comprend pas.
UPDATE "utilisateurs"
SET "actif" = false, "habilitationId" = NULL
WHERE "habilitationId" IS NULL
  AND "role" NOT IN ('ADMIN', 'DIRECTION', 'MANAGER', 'COMMERCIAL', 'RECRUTEUR', 'SUPPORT');

ALTER TABLE "utilisateurs" DROP COLUMN "role";
