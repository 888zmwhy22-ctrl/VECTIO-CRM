-- =============================================================================
--  Corrections terrain V1, point 5 — le salaire signé est celui de la Propal
-- =============================================================================
--  Depuis cette livraison, le RH+ d'un salarié recopie le salaire proposé à la
--  Propal dans sa rémunération, si elle est vide (`preparerPassageEtape`).
--  Cette migration fait de même pour les fiches DÉJÀ en RH+ : salarié proposé,
--  salaire proposé connu, rémunération vide. Une rémunération déjà saisie
--  n'est jamais touchée (règle 5).
--
--  JOURNALISÉ (règle 9), origine MIGRATION. Le montant est une donnée
--  sensible : le journal le masque à qui ne voit pas les salaires.
-- =============================================================================

INSERT INTO "journal_modifications"
    ("id", "evenementId", "objet", "objetId", "action", "champ", "ancienneValeur", "nouvelleValeur", "origine", "auteurId", "creeLe")
SELECT 'jrn_migct5_' || md5(c."id"), 'evt_migct5_' || md5(c."id"), 'CANDIDAT', c."id", 'MODIFICATION',
       'salaireAnnuelCentimes', NULL, c."propositionSalaireCentimes"::TEXT, 'MIGRATION', NULL, CURRENT_TIMESTAMP
FROM "candidats" c
WHERE c."etape" = 'RH_PLUS' AND c."propositionContrat" = 'SALARIE'
  AND c."propositionSalaireCentimes" IS NOT NULL AND c."salaireAnnuelCentimes" IS NULL
  AND c."anonymiseLe" IS NULL;

UPDATE "candidats" c
SET "salaireAnnuelCentimes" = c."propositionSalaireCentimes"
WHERE c."etape" = 'RH_PLUS' AND c."propositionContrat" = 'SALARIE'
  AND c."propositionSalaireCentimes" IS NOT NULL AND c."salaireAnnuelCentimes" IS NULL
  AND c."anonymiseLe" IS NULL;
