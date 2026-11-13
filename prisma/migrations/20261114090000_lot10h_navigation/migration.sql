-- =============================================================================
--  Lot 10h — Navigation et lisibilité
-- =============================================================================
--  1. Deux réglages personnels, comme `animationsReduites` : le dernier onglet
--     ouvert du tableau de bord, et la taille du texte (normale / grande).
--     Techniques, non journalisés (voir `tests/architecture.test.ts`).
--  2. « Synchronisations » et « À rapprocher » deviennent deux tuiles de
--     l'administration, chacune sous SA permission. Le menu les montrait
--     toutes deux à qui avait FINANCE_RAPPROCHER : pour ne retirer aucun
--     accès, toute habilitation qui l'a reçoit aussi FINANCE_SYNCHRONISER
--     (décision de Louis). Journalisé, comme une modification faite à l'écran.
-- =============================================================================

-- AlterTable
ALTER TABLE "utilisateurs" ADD COLUMN "ongletTableauDeBord" TEXT;
ALTER TABLE "utilisateurs" ADD COLUMN "tailleTexte" TEXT NOT NULL DEFAULT 'normale';

-- La trace d'abord, tant qu'on sait encore qui ne l'avait pas.
INSERT INTO "journal_modifications"
    ("id", "evenementId", "objet", "objetId", "action", "champ", "nouvelleValeur", "origine", "auteurId", "creeLe")
SELECT 'jrn_mig10h_' || md5(h."id"), 'evt_mig10h_' || md5(h."id"), 'HABILITATION', h."id", 'MODIFICATION',
       'permissionsAjoutees', 'Déclencher une synchronisation financière', 'MIGRATION', NULL, CURRENT_TIMESTAMP
FROM "habilitations" h
WHERE EXISTS (SELECT 1 FROM "permissions_habilitation" p
              WHERE p."habilitationId" = h."id" AND p."permission" = 'FINANCE_RAPPROCHER')
  AND NOT EXISTS (SELECT 1 FROM "permissions_habilitation" p
                  WHERE p."habilitationId" = h."id" AND p."permission" = 'FINANCE_SYNCHRONISER');

INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_fs10h_' || md5(p."habilitationId"), p."habilitationId", 'FINANCE_SYNCHRONISER'
FROM "permissions_habilitation" p
WHERE p."permission" = 'FINANCE_RAPPROCHER'
ON CONFLICT ("habilitationId", "permission") DO NOTHING;
