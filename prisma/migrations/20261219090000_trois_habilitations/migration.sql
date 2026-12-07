-- =============================================================================
--  Trois habilitations : COSMIC FOUNDER, Founder, Business Manager
--  (décision de Louis du 07/12/2026)
-- =============================================================================
--  1. Chaque utilisateur qui porte une autre habilitation passe sur Business
--     Manager (code MANAGER). Les porteurs de COSMIC FOUNDER et de Founder ne
--     bougent pas, et un utilisateur SANS habilitation reste sans : la
--     migration ne donne d'accès à personne (règle 10, précision de Louis).
--  2. Les autres habilitations sont ARCHIVÉES, jamais effacées (règle 8) : des
--     lignes du journal les désignent, et l'écran ne les montre plus.
--  3. Manager devient « Business Manager » : son socle actuel, plus les
--     rémunérations de ses recrutements et de ses missions et la déclaration
--     d'une réclamation ; moins « Voir toutes les rémunérations », « Voir la
--     finance » et « Activer Claude ».
--
--  Tout est JOURNALISÉ (règle 9), origine MIGRATION, sans auteur, une ligne
--  par champ changé, écrite AVANT la mise à jour qu'elle décrit.
--  Idempotente : relancée, elle ne trouve plus rien à changer.
--
-- destructif-assume : retire trois permissions de l'habilitation Manager (une ligne de configuration chacune, journalisée), sur décision de Louis du 07/12/2026.
-- =============================================================================

-- 0. Le nom est unique : une habilitation créée à l'écran sous le nom
--    « Business Manager » le cède, renommée, avant d'être archivée en 2.
INSERT INTO "journal_modifications"
    ("id", "evenementId", "objet", "objetId", "action", "champ", "ancienneValeur", "nouvelleValeur", "origine", "auteurId", "creeLe")
SELECT 'jrn_3hab0_' || md5(h."id"), 'evt_3hab0_' || md5(h."id"), 'HABILITATION', h."id", 'MODIFICATION',
       'nom', h."nom", 'Business Manager (ancienne)', 'MIGRATION', NULL, CURRENT_TIMESTAMP
FROM "habilitations" h
WHERE h."nom" = 'Business Manager' AND h."code" IS DISTINCT FROM 'MANAGER';

UPDATE "habilitations"
SET "nom" = 'Business Manager (ancienne)', "modifieLe" = CURRENT_TIMESTAMP
WHERE "nom" = 'Business Manager' AND "code" IS DISTINCT FROM 'MANAGER';

-- 1. Les porteurs passent sur Business Manager.
INSERT INTO "journal_modifications"
    ("id", "evenementId", "objet", "objetId", "action", "champ", "ancienneValeur", "nouvelleValeur", "origine", "auteurId", "creeLe")
SELECT 'jrn_3hab1_' || md5(u."id"), 'evt_3hab1_' || md5(u."id"), 'UTILISATEUR', u."id", 'MODIFICATION',
       'habilitationId', u."habilitationId", m."id", 'MIGRATION', NULL, CURRENT_TIMESTAMP
FROM "utilisateurs" u
CROSS JOIN "habilitations" m
LEFT JOIN "habilitations" h ON h."id" = u."habilitationId"
WHERE m."code" = 'MANAGER'
  AND (
    h."id" IS NOT NULL AND h."code" IS DISTINCT FROM 'COSMIC_FOUNDER' AND h."code" IS DISTINCT FROM 'FOUNDER' AND h."code" IS DISTINCT FROM 'MANAGER'
  );

UPDATE "utilisateurs" u
SET "habilitationId" = (SELECT m."id" FROM "habilitations" m WHERE m."code" = 'MANAGER'),
    "modifieLe" = CURRENT_TIMESTAMP
WHERE EXISTS (SELECT 1 FROM "habilitations" m WHERE m."code" = 'MANAGER')
  AND (
    u."habilitationId" IS NOT NULL AND u."habilitationId" NOT IN (
      SELECT h."id" FROM "habilitations" h WHERE h."code" IN ('COSMIC_FOUNDER', 'FOUNDER', 'MANAGER'))
  );

-- 2. Les autres habilitations sont archivées.
INSERT INTO "journal_modifications"
    ("id", "evenementId", "objet", "objetId", "action", "champ", "ancienneValeur", "nouvelleValeur", "origine", "auteurId", "creeLe")
SELECT 'jrn_3hab2_' || md5(h."id"), 'evt_3hab2_' || md5(h."id"), 'HABILITATION', h."id", 'ARCHIVAGE',
       NULL, NULL, NULL, 'MIGRATION', NULL, CURRENT_TIMESTAMP
FROM "habilitations" h
WHERE h."archiveLe" IS NULL
  AND h."code" IS DISTINCT FROM 'COSMIC_FOUNDER' AND h."code" IS DISTINCT FROM 'FOUNDER' AND h."code" IS DISTINCT FROM 'MANAGER';

UPDATE "habilitations"
SET "archiveLe" = CURRENT_TIMESTAMP, "modifieLe" = CURRENT_TIMESTAMP
WHERE "archiveLe" IS NULL
  AND "code" IS DISTINCT FROM 'COSMIC_FOUNDER' AND "code" IS DISTINCT FROM 'FOUNDER' AND "code" IS DISTINCT FROM 'MANAGER';

-- 3. Manager devient Business Manager.
INSERT INTO "journal_modifications"
    ("id", "evenementId", "objet", "objetId", "action", "champ", "ancienneValeur", "nouvelleValeur", "origine", "auteurId", "creeLe")
SELECT 'jrn_3hab3n_' || md5(h."id"), 'evt_3hab3_' || md5(h."id"), 'HABILITATION', h."id", 'MODIFICATION',
       'nom', h."nom", 'Business Manager', 'MIGRATION', NULL, CURRENT_TIMESTAMP
FROM "habilitations" h
WHERE h."code" = 'MANAGER' AND h."nom" <> 'Business Manager';

INSERT INTO "journal_modifications"
    ("id", "evenementId", "objet", "objetId", "action", "champ", "ancienneValeur", "nouvelleValeur", "origine", "auteurId", "creeLe")
SELECT 'jrn_3hab3d_' || md5(h."id"), 'evt_3hab3_' || md5(h."id"), 'HABILITATION', h."id", 'MODIFICATION',
       'description', h."description",
       'Son portefeuille et celui des personnes qu''il encadre : prospection, recrutement, missions. Aucun tableau financier, aucune rémunération hors de ses recrutements et de ses missions.',
       'MIGRATION', NULL, CURRENT_TIMESTAMP
FROM "habilitations" h
WHERE h."code" = 'MANAGER' AND h."nom" <> 'Business Manager';

INSERT INTO "journal_modifications"
    ("id", "evenementId", "objet", "objetId", "action", "champ", "ancienneValeur", "nouvelleValeur", "origine", "auteurId", "creeLe")
SELECT 'jrn_3hab3a_' || md5(h."id"), 'evt_3hab3_' || md5(h."id"), 'HABILITATION', h."id", 'MODIFICATION',
       'permissionsAjoutees', NULL,
       string_agg(p.libelle, ', ' ORDER BY p.libelle),
       'MIGRATION', NULL, CURRENT_TIMESTAMP
FROM "habilitations" h
CROSS JOIN (VALUES
  ('VOIR_REMUNERATIONS_RECRUTEMENT', 'Voir les rémunérations en recrutement'),
  ('VOIR_REMUNERATIONS_MISSIONS', 'Voir les rémunérations de mes missions'),
  ('QUALITE_DECLARER', 'Déclarer une réclamation ou une non-conformité')
) AS p(permission, libelle)
WHERE h."code" = 'MANAGER'
  AND NOT EXISTS (SELECT 1 FROM "permissions_habilitation" x WHERE x."habilitationId" = h."id" AND x."permission" = p.permission)
GROUP BY h."id";

INSERT INTO "journal_modifications"
    ("id", "evenementId", "objet", "objetId", "action", "champ", "ancienneValeur", "nouvelleValeur", "origine", "auteurId", "creeLe")
SELECT 'jrn_3hab3r_' || md5(h."id"), 'evt_3hab3_' || md5(h."id"), 'HABILITATION', h."id", 'MODIFICATION',
       'permissionsRetirees', NULL,
       string_agg(p.libelle, ', ' ORDER BY p.libelle),
       'MIGRATION', NULL, CURRENT_TIMESTAMP
FROM "habilitations" h
JOIN "permissions_habilitation" x ON x."habilitationId" = h."id"
JOIN (VALUES
  ('FINANCE_VOIR_COUTS', 'Voir toutes les rémunérations'),
  ('VOIR_FINANCE', 'Voir la finance'),
  ('ACTIVER_CLAUDE', 'Activer Claude')
) AS p(permission, libelle) ON p.permission = x."permission"
WHERE h."code" = 'MANAGER'
GROUP BY h."id";

UPDATE "habilitations"
SET "nom" = 'Business Manager',
    "description" = 'Son portefeuille et celui des personnes qu''il encadre : prospection, recrutement, missions. Aucun tableau financier, aucune rémunération hors de ses recrutements et de ses missions.',
    "modifieLe" = CURRENT_TIMESTAMP
WHERE "code" = 'MANAGER' AND "nom" <> 'Business Manager';

INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_3hab_' || md5(h."id" || p.permission), h."id", p.permission
FROM "habilitations" h
CROSS JOIN (VALUES
  ('VOIR_REMUNERATIONS_RECRUTEMENT'),
  ('VOIR_REMUNERATIONS_MISSIONS'),
  ('QUALITE_DECLARER')
) AS p(permission)
WHERE h."code" = 'MANAGER'
ON CONFLICT ("habilitationId", "permission") DO NOTHING;

DELETE FROM "permissions_habilitation"
WHERE "permission" IN ('FINANCE_VOIR_COUTS', 'VOIR_FINANCE', 'ACTIVER_CLAUDE')
  AND "habilitationId" IN (SELECT h."id" FROM "habilitations" h WHERE h."code" = 'MANAGER');
