-- =============================================================================
--  Chaque candidat et consultant est rattaché à une SOCIÉTÉ (décision de Louis
--  du 11/12/2026). Additive : une colonne ajoutée et REMPLIE, rien n'est retiré.
--  La reprise est journalisée ligne par ligne (« repris », origine MIGRATION),
--  comme « Sourcé par » (règle 72).
-- =============================================================================

-- 1. La colonne, vide le temps de la reprise.
ALTER TABLE "candidats" ADD COLUMN "entite" TEXT;

-- 2. La reprise, par ordre de préférence :
--    a. la société de sa mission ACTIVE (en cours, puis à démarrer) ;
--    b. sinon celle de sa mission la plus récente ;
--    c. sinon une société de son porteur (jamais le Groupe), dans l'ordre des sociétés ;
--    d. sinon « mistral ».
UPDATE "candidats" c SET "entite" = COALESCE(
         (SELECT m."entite" FROM "missions" m
           WHERE m."candidatId" = c."id" AND m."statut" IN ('EN_COURS', 'A_DEMARRER')
           ORDER BY CASE m."statut" WHEN 'EN_COURS' THEN 0 ELSE 1 END, m."creeLe" DESC, m."id"
           LIMIT 1),
         (SELECT m."entite" FROM "missions" m
           WHERE m."candidatId" = c."id"
           ORDER BY m."creeLe" DESC, m."id"
           LIMIT 1),
         (SELECT us."societeCode" FROM "utilisateurs_societes" us
            JOIN "societes" s ON s."code" = us."societeCode"
           WHERE us."utilisateurId" = c."proprietaireId" AND s."couvreLeGroupe" = false
           ORDER BY s."ordre", s."code"
           LIMIT 1),
         'mistral'
       );

INSERT INTO "journal_modifications"
    ("id", "evenementId", "objet", "objetId", "action", "champ", "ancienneValeur", "nouvelleValeur", "origine", "auteurId", "creeLe")
SELECT 'jrn_entcand_' || md5(c."id"), 'evt_entcand_' || md5(c."id"), 'CANDIDAT', c."id", 'MODIFICATION',
       'entite', NULL, c."entite", 'MIGRATION', NULL, CURRENT_TIMESTAMP
FROM "candidats" c;

-- 3. Obligatoire désormais, validée par la table des sociétés.
ALTER TABLE "candidats" ALTER COLUMN "entite" SET DEFAULT 'mistral';
ALTER TABLE "candidats" ALTER COLUMN "entite" SET NOT NULL;
CREATE INDEX "candidats_entite_idx" ON "candidats"("entite");
ALTER TABLE "candidats" ADD CONSTRAINT "candidats_entite_fkey" FOREIGN KEY ("entite") REFERENCES "societes"("code") ON DELETE RESTRICT ON UPDATE CASCADE;
