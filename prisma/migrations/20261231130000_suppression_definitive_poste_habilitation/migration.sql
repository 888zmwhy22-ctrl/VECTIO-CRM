-- =============================================================================
--  Lot J (décisions de Louis du 08/12/2026)
-- =============================================================================
--  1. SUPPRESSION DÉFINITIVE : une colonne « supprimeLe » sur chaque objet
--     supprimable. La ligne reste en base, cachée partout (les chiffres passés
--     ne changent pas) ; qui l'a supprimée est au journal (SUPPRESSION).
--  2. La permission SUPPRIMER_DEFINITIVEMENT, posée sur le COSMIC FOUNDER
--     (habilitation verrouillée) et le Founder livré — jamais sur le Business
--     Manager.
--  3. POSTE = HABILITATION : chaque personne dont le poste du jour ne suit
--     pas son habilitation reçoit une ligne de poste datée d'AUJOURD'HUI —
--     Business Manager pour l'habilitation Business Manager, aucun poste sinon.
--     Le passé n'est pas touché : un mois clos garde le poste qu'il avait.
--     Journalisé, origine MIGRATION. Idempotente.
--  Additive : rien n'est retiré.
-- =============================================================================

ALTER TABLE "comptes" ADD COLUMN "supprimeLe" TIMESTAMP(3);
ALTER TABLE "contacts" ADD COLUMN "supprimeLe" TIMESTAMP(3);
ALTER TABLE "besoins" ADD COLUMN "supprimeLe" TIMESTAMP(3);
ALTER TABLE "candidats" ADD COLUMN "supprimeLe" TIMESTAMP(3);
ALTER TABLE "positionnements" ADD COLUMN "supprimeLe" TIMESTAMP(3);
ALTER TABLE "documents" ADD COLUMN "supprimeLe" TIMESTAMP(3);
ALTER TABLE "missions" ADD COLUMN "supprimeLe" TIMESTAMP(3);
ALTER TABLE "renouvellements" ADD COLUMN "supprimeLe" TIMESTAMP(3);
ALTER TABLE "activites" ADD COLUMN "supprimeLe" TIMESTAMP(3);
ALTER TABLE "taches" ADD COLUMN "supprimeLe" TIMESTAMP(3);
ALTER TABLE "entretiens" ADD COLUMN "supprimeLe" TIMESTAMP(3);
ALTER TABLE "experiences_candidats" ADD COLUMN "supprimeLe" TIMESTAMP(3);
ALTER TABLE "animations" ADD COLUMN "supprimeLe" TIMESTAMP(3);
ALTER TABLE "modeles_documents" ADD COLUMN "supprimeLe" TIMESTAMP(3);
ALTER TABLE "postes_charges" ADD COLUMN "supprimeLe" TIMESTAMP(3);

INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_lj_' || md5(h."id" || 'SUPPRIMER_DEFINITIVEMENT'), h."id", 'SUPPRIMER_DEFINITIVEMENT'
FROM "habilitations" h
WHERE h."verrouillee" = true OR h."code" = 'FOUNDER'
ON CONFLICT ("habilitationId", "permission") DO NOTHING;

-- 3. Le poste suit l'habilitation, à partir d'aujourd'hui (heure de Paris).
CREATE TEMP TABLE "lot_j_postes" AS
WITH jour AS (
  SELECT to_char((CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Paris')::date, 'YYYY-MM-DD') AS du
),
voulu AS (
  SELECT u."id" AS "utilisateurId",
         CASE WHEN h."code" = 'MANAGER' THEN (SELECT p."id" FROM "postes" p WHERE p."code" = 'BUSINESS_MANAGER') END AS "posteId"
  FROM "utilisateurs" u
  LEFT JOIN "habilitations" h ON h."id" = u."habilitationId"
  WHERE u."anonymiseLe" IS NULL
),
actuel AS (
  SELECT DISTINCT ON (pu."utilisateurId") pu."utilisateurId", pu."posteId"
  FROM "postes_utilisateurs" pu, jour
  WHERE pu."du" <= jour.du
  ORDER BY pu."utilisateurId", pu."du" DESC
)
SELECT v."utilisateurId", v."posteId", a."posteId" AS "ancien", jour.du
FROM voulu v
CROSS JOIN jour
LEFT JOIN actuel a ON a."utilisateurId" = v."utilisateurId"
WHERE (a."utilisateurId" IS NULL AND v."posteId" IS NOT NULL)
   OR (a."utilisateurId" IS NOT NULL AND a."posteId" IS DISTINCT FROM v."posteId");

INSERT INTO "journal_modifications"
    ("id", "evenementId", "objet", "objetId", "action", "champ", "ancienneValeur", "nouvelleValeur", "origine", "auteurId", "creeLe")
SELECT 'jrn_lotj_' || md5(l."utilisateurId" || l.du), 'evt_lotj_' || md5(l."utilisateurId" || l.du), 'POSTE_UTILISATEUR',
       'pu_lotj_' || md5(l."utilisateurId" || l.du), 'MODIFICATION', 'posteId', l."ancien", l."posteId", 'MIGRATION', NULL, CURRENT_TIMESTAMP
FROM "lot_j_postes" l
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "postes_utilisateurs" ("id", "utilisateurId", "posteId", "du", "fixeParId", "creeLe", "modifieLe")
SELECT 'pu_lotj_' || md5(l."utilisateurId" || l.du), l."utilisateurId", l."posteId", l.du, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "lot_j_postes" l
ON CONFLICT ("utilisateurId", "du") DO UPDATE SET "posteId" = EXCLUDED."posteId", "modifieLe" = CURRENT_TIMESTAMP;

-- Une ligne déjà posée pour plus tard suivrait l'ancien réglage : elle suit
-- désormais l'habilitation, elle aussi.
UPDATE "postes_utilisateurs" pu
SET "posteId" = CASE WHEN h."code" = 'MANAGER' THEN (SELECT p."id" FROM "postes" p WHERE p."code" = 'BUSINESS_MANAGER') END,
    "modifieLe" = CURRENT_TIMESTAMP
FROM "utilisateurs" u
LEFT JOIN "habilitations" h ON h."id" = u."habilitationId"
WHERE u."id" = pu."utilisateurId"
  AND pu."du" > to_char((CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Paris')::date, 'YYYY-MM-DD')
  AND pu."posteId" IS DISTINCT FROM CASE WHEN h."code" = 'MANAGER' THEN (SELECT p."id" FROM "postes" p WHERE p."code" = 'BUSINESS_MANAGER') END;

-- La table temporaire disparaît d'elle-même à la fin de la session.
