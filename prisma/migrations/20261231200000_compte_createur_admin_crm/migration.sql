-- Compte créateur protégé, nom d'affichage et habilitation « Admin CRM »
-- (décisions de Louis du 09/12/2026, docs/PASSATION.md, sections 5.3 et 5.4).
-- Migration ADDITIVE : deux colonnes, un index, une habilitation et ses
-- permissions. Rien n'est retiré ni renommé. Idempotente.

-- 1. Le nom d'affichage (voie A) : facultatif, non unique. Le nom de gestion
--    (`nom`, unique) ne change pas.
ALTER TABLE "habilitations" ADD COLUMN IF NOT EXISTS "nomAffiche" TEXT;

UPDATE "habilitations" SET "nomAffiche" = 'Founder'
WHERE "code" = 'COSMIC_FOUNDER' AND "nomAffiche" IS NULL;

-- 2. La marque du compte créateur. Fausse pour tous : elle ne se pose que par
--    la commande `npm run creer-fondateur -- --marquer-createur`, lancée par
--    Louis avec l'accès à la base. Aucune adresse n'est écrite ici (règle 12).
ALTER TABLE "utilisateurs" ADD COLUMN IF NOT EXISTS "createurDuCrm" BOOLEAN NOT NULL DEFAULT false;

-- Un seul compte créateur : index unique PARTIEL, que Prisma ne sait pas
-- décrire (comme celui des consultations de variable, règle 39).
CREATE UNIQUE INDEX IF NOT EXISTS "utilisateurs_un_seul_createur"
ON "utilisateurs" ("createurDuCrm") WHERE "createurDuCrm" = true;

-- 3. L'habilitation « Admin CRM » : TOUT le catalogue des permissions, portée
--    groupe, NON verrouillée (elle se modifie et s'attribue, par le créateur
--    seul : `refusSurAdminCrm`). Elle n'est PAS rattachée au Groupe d'office :
--    le rattachement se pose dans les sociétés de la personne (règle 32).
INSERT INTO "habilitations"
    ("id", "nom", "description", "code", "portee", "accueil", "vuePilotage", "verrouillee", "modifieLe")
SELECT 'hab_admin_crm', 'Admin CRM',
       'Toutes les permissions. S''attribue, se modifie et se retire par le créateur du CRM seulement. À rattacher au Groupe dans ses sociétés.',
       'ADMIN_CRM', 'GROUPE', 'pilotage', 'direction', false, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM "habilitations" WHERE "code" = 'ADMIN_CRM');

INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_adm_' || md5(h."id" || p.permission), h."id", p.permission
FROM "habilitations" h
CROSS JOIN (VALUES
    ('PROSPECTION_VOIR'),
    ('PROSPECTION_MODIFIER'),
    ('PROSPECTION_IMPORTER'),
    ('RECRUTEMENT_VOIR'),
    ('RECRUTEMENT_MODIFIER'),
    ('RECRUTEMENT_IMPORTER'),
    ('PLACEMENT_VOIR'),
    ('PLACEMENT_MODIFIER'),
    ('PLACEMENT_SAISIR_TJM_VENDU'),
    ('FINANCE_VOIR_COUTS'),
    ('VOIR_REMUNERATIONS_RECRUTEMENT'),
    ('VOIR_REMUNERATIONS_MISSIONS'),
    ('VOIR_FINANCE'),
    ('VOIR_DIRECTION'),
    ('SAISIR_FINANCE'),
    ('FINANCE_MODIFIER_COUTS'),
    ('FINANCE_EXPLORER'),
    ('FINANCE_RAPPROCHER'),
    ('FINANCE_SYNCHRONISER'),
    ('SAISIR_SON_ACTIVITE'),
    ('REPARTIR_SES_COMPTES'),
    ('ACCORDER_ACCES_COMPTES'),
    ('FIXER_OBJECTIFS'),
    ('GERER_CHALLENGES'),
    ('POINT_HEBDO_REMPLIR'),
    ('POINT_HEBDO_VALIDER'),
    ('DECLARER_CLIENT_HISTORIQUE'),
    ('DECLARER_REFERENCE_CITABLE'),
    ('EXPORTER_DONNEES'),
    ('JOURNAL_COMPLET'),
    ('GERER_UTILISATEURS'),
    ('GERER_HABILITATIONS'),
    ('GERER_ORGANIGRAMME'),
    ('GERER_REGLAGES'),
    ('REGLER_PILOTAGE'),
    ('GERER_RGPD'),
    ('SUPPRIMER_DEFINITIVEMENT'),
    ('EXPORTER_DONNEES_PERSONNE'),
    ('GERER_VARIABLES'),
    ('GERER_PARAMETRES_FINANCIERS'),
    ('GERER_ANIMATIONS'),
    ('GERER_SOURCING'),
    ('GERER_ORIGINES_BESOIN'),
    ('GERER_MODELES_ACCROCHE'),
    ('GERER_MODELES_DOCUMENTS'),
    ('VOIR_CONSEILS_DIRECTION'),
    ('VOIR_JOURNAL'),
    ('VOIR_CONTACTS_RESERVES'),
    ('LIBERER_RESERVATIONS'),
    ('ACTIVER_CLAUDE'),
    ('VOIR_VARIABLES_DE_TOUS'),
    ('VALIDER_VARIABLES'),
    ('VOIR_COMME'),
    ('CONSULTER_ERREURS'),
    ('CONSULTER_TRACES_ACCES'),
    ('CONSULTER_SIGNALEMENTS'),
    ('PUBLIER_NOUVEAUTES'),
    ('ENVOYER_DOCUMENTS_SHAREPOINT'),
    ('QUALITE_DECLARER'),
    ('QUALITE_TRAITER'),
    ('QUALITE_PILOTER'),
    ('VOIR_INDICATEURS_QUALITE'),
    ('RH_ENTRETIENS')
) AS p(permission)
WHERE h."code" = 'ADMIN_CRM'
ON CONFLICT ("habilitationId", "permission") DO NOTHING;
