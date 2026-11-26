-- =============================================================================
--  Corrections terrain V1, point 2 — un candidat devient consultant au RH+
-- =============================================================================
--  Jusqu'ici, on ne devenait consultant qu'au premier D+ : un salarié signé
--  sans mission restait « en process », et n'apparaissait pas dans
--  Consultants. Depuis cette livraison, le RH+ fait le consultant
--  (`preparerPassageEtape`, `recrutement.ts`).
--
--  CETTE MIGRATION REPREND LES FICHES DÉJÀ DANS CE CAS : en RH+, encore « en
--  process », ni archivées ni anonymisées. Elle ne touche à rien d'autre —
--  pas un candidat déjà consultant, pas une fiche écartée ou désistée.
--
--  Son ancienneté (`consultantDepuisLe`) part du RH+ ; à défaut de date de RH+
--  (une fiche avancée avant que la date ne soit posée), de sa dernière
--  modification. Une ancienneté déjà posée n'est jamais réécrite.
--
--  JOURNALISÉ, comme toute écriture d'une donnée métier (règle 9) : une
--  ligne par champ changé, origine MIGRATION, sans auteur. Les lignes du
--  journal sont écrites AVANT la mise à jour, pendant que le filtre désigne
--  encore les mêmes fiches.
-- =============================================================================

INSERT INTO "journal_modifications"
    ("id", "evenementId", "objet", "objetId", "action", "champ", "ancienneValeur", "nouvelleValeur", "origine", "auteurId", "creeLe")
SELECT 'jrn_migct1a_' || md5(c."id"), 'evt_migct1_' || md5(c."id"), 'CANDIDAT', c."id", 'MODIFICATION',
       'statut', 'EN_PROCESS', 'CONSULTANT', 'MIGRATION', NULL, CURRENT_TIMESTAMP
FROM "candidats" c
WHERE c."etape" = 'RH_PLUS' AND c."statut" = 'EN_PROCESS' AND c."archiveLe" IS NULL AND c."anonymiseLe" IS NULL;

INSERT INTO "journal_modifications"
    ("id", "evenementId", "objet", "objetId", "action", "champ", "ancienneValeur", "nouvelleValeur", "origine", "auteurId", "creeLe")
SELECT 'jrn_migct1b_' || md5(c."id"), 'evt_migct1_' || md5(c."id"), 'CANDIDAT', c."id", 'MODIFICATION',
       'consultantDepuisLe', NULL,
       to_char(COALESCE(c."rhPlusLe", c."modifieLe"), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       'MIGRATION', NULL, CURRENT_TIMESTAMP
FROM "candidats" c
WHERE c."etape" = 'RH_PLUS' AND c."statut" = 'EN_PROCESS' AND c."archiveLe" IS NULL AND c."anonymiseLe" IS NULL
  AND c."consultantDepuisLe" IS NULL;

UPDATE "candidats" c
SET "statut" = 'CONSULTANT',
    "consultantDepuisLe" = COALESCE(c."consultantDepuisLe", c."rhPlusLe", c."modifieLe")
WHERE c."etape" = 'RH_PLUS' AND c."statut" = 'EN_PROCESS' AND c."archiveLe" IS NULL AND c."anonymiseLe" IS NULL;
