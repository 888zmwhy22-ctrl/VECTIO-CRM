-- Lot 9d : les sociétés du groupe deviennent des données (règle 32).

-- AlterTable
ALTER TABLE "comptes" ADD COLUMN     "entite" TEXT NOT NULL DEFAULT 'mistral';

-- AlterTable
ALTER TABLE "contacts" ADD COLUMN     "entite" TEXT NOT NULL DEFAULT 'mistral';

-- CreateTable
CREATE TABLE "societes" (
    "code" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "couvreLeGroupe" BOOLEAN NOT NULL DEFAULT false,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "societes_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "utilisateurs_societes" (
    "utilisateurId" TEXT NOT NULL,
    "societeCode" TEXT NOT NULL,

    CONSTRAINT "utilisateurs_societes_pkey" PRIMARY KEY ("utilisateurId","societeCode")
);

-- CreateTable
CREATE TABLE "societes_referents" (
    "societeCode" TEXT NOT NULL,
    "utilisateurId" TEXT NOT NULL,

    CONSTRAINT "societes_referents_pkey" PRIMARY KEY ("societeCode","utilisateurId")
);

-- CreateTable
CREATE TABLE "acces_comptes" (
    "id" TEXT NOT NULL,
    "compteId" TEXT NOT NULL,
    "utilisateurId" TEXT NOT NULL,
    "niveau" TEXT NOT NULL DEFAULT 'LECTURE',
    "statut" TEXT NOT NULL DEFAULT 'DEMANDE',
    "motif" TEXT,
    "expireLe" TIMESTAMP(3),
    "demandeParId" TEXT,
    "decideParId" TEXT,
    "decideLe" TIMESTAMP(3),
    "revoqueParId" TEXT,
    "revoqueLe" TIMESTAMP(3),
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "acces_comptes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "utilisateurs_societes_societeCode_idx" ON "utilisateurs_societes"("societeCode");

-- CreateIndex
CREATE INDEX "acces_comptes_utilisateurId_statut_idx" ON "acces_comptes"("utilisateurId", "statut");

-- CreateIndex
CREATE INDEX "acces_comptes_compteId_statut_idx" ON "acces_comptes"("compteId", "statut");


-- =============================================================================
--  REPRISE DES DONNÉES (lot 9d). Écrite ici, et non dans un script à part : la
--  production n'a encore aucune donnée (lot 3b), seules les bases locales sont
--  concernées, et une migration rejouée sur une base neuve ne fait rien.
--  Chaque règle tranche un cas listé dans docs/DECISIONS.md (09/11 du lot 9d).
-- =============================================================================

-- 1. Les trois sociétés de départ. Les codes sont ceux que portent DÉJÀ les
--    besoins, missions et agences : aucune ligne n'a à être réécrite.
INSERT INTO "societes" ("code", "nom", "couvreLeGroupe", "ordre", "creeLe", "modifieLe") VALUES
    ('groupe',     'Groupe VECTIO',     true,  0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('mistral',    'VECTIO MISTRAL',    false, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('consulting', 'VECTIO CONSULTING', false, 2, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

-- 2. L'agence « VECTIO », celle des Founders, rattachée au Groupe.
INSERT INTO "agences" ("id", "nom", "entite", "actif", "creeLe", "modifieLe")
SELECT 'agence_vectio_groupe', 'VECTIO', 'groupe', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM "agences" WHERE "nom" = 'VECTIO');

-- 3. Les sociétés de chacun.
--    a. COSMIC FOUNDER et Founder : le Groupe, et l'agence VECTIO s'ils n'en
--       ont pas. Reconnus par le CODE de l'habilitation livrée — une
--       migration lit une donnée une fois ; un service, lui, ne décide jamais
--       d'après un nom (règle 15).
INSERT INTO "utilisateurs_societes" ("utilisateurId", "societeCode")
SELECT u."id", 'groupe'
FROM "utilisateurs" u JOIN "habilitations" h ON h."id" = u."habilitationId"
WHERE h."code" IN ('COSMIC_FOUNDER', 'FOUNDER');

UPDATE "utilisateurs" u SET "agenceId" = (SELECT "id" FROM "agences" WHERE "nom" = 'VECTIO' LIMIT 1)
FROM "habilitations" h
WHERE h."id" = u."habilitationId" AND h."code" IN ('COSMIC_FOUNDER', 'FOUNDER') AND u."agenceId" IS NULL;

--    b. Les autres : la société de leur agence.
INSERT INTO "utilisateurs_societes" ("utilisateurId", "societeCode")
SELECT u."id", a."entite"
FROM "utilisateurs" u JOIN "agences" a ON a."id" = u."agenceId"
WHERE NOT EXISTS (SELECT 1 FROM "utilisateurs_societes" us WHERE us."utilisateurId" = u."id");

--    c. CAS AMBIGU — ni Founder, ni agence (Sabine Roussel, Directrice) :
--       toutes les sociétés qui portent des affaires, mais pas le Groupe,
--       réservé aux Founders.
INSERT INTO "utilisateurs_societes" ("utilisateurId", "societeCode")
SELECT u."id", s."code"
FROM "utilisateurs" u CROSS JOIN "societes" s
WHERE s."couvreLeGroupe" = false
  AND NOT EXISTS (SELECT 1 FROM "utilisateurs_societes" us WHERE us."utilisateurId" = u."id");

-- 4. Les Founders référents : tous les Founders actifs, pour chaque société.
INSERT INTO "societes_referents" ("societeCode", "utilisateurId")
SELECT s."code", u."id"
FROM "societes" s
CROSS JOIN "utilisateurs" u JOIN "habilitations" h ON h."id" = u."habilitationId"
WHERE u."actif" = true AND h."code" IN ('COSMIC_FOUNDER', 'FOUNDER');

-- 5. La société de chaque compte.
--    a. Celle de son porteur, quand il n'en a qu'une qui porte des affaires.
UPDATE "comptes" c SET "entite" = us."societeCode"
FROM "utilisateurs_societes" us JOIN "societes" s ON s."code" = us."societeCode"
WHERE us."utilisateurId" = c."proprietaireId"
  AND s."couvreLeGroupe" = false
  AND (SELECT count(*) FROM "utilisateurs_societes" x JOIN "societes" y ON y."code" = x."societeCode"
       WHERE x."utilisateurId" = c."proprietaireId") = 1;

--    b. CAS AMBIGU — porteur au Groupe, à plusieurs sociétés ou sans porteur :
--       la société de ses affaires si elles sont toutes au même endroit
--       (Groupe Méridien, Méridien Tech Services → Mistral)…
UPDATE "comptes" c SET "entite" = a."entite"
FROM (
    SELECT "compteId", min("entite") AS "entite"
    FROM (SELECT "compteId", "entite" FROM "besoins" UNION ALL SELECT "compteId", "entite" FROM "missions") t
    GROUP BY "compteId" HAVING count(DISTINCT "entite") = 1
) a
WHERE a."compteId" = c."id"
  AND NOT EXISTS (
    SELECT 1 FROM "utilisateurs_societes" x JOIN "societes" y ON y."code" = x."societeCode"
    WHERE x."utilisateurId" = c."proprietaireId"
    GROUP BY x."utilisateurId" HAVING count(*) = 1 AND bool_and(NOT y."couvreLeGroupe")
  );
--       … et Mistral sinon, la valeur par défaut de la colonne (Atlas Conseil).

-- 6. Un contact prend la société de son compte ; sans compte, celle de son
--    porteur s'il n'en a qu'une, Mistral sinon.
UPDATE "contacts" ct SET "entite" = c."entite" FROM "comptes" c WHERE c."id" = ct."compteId";
UPDATE "contacts" ct SET "entite" = us."societeCode"
FROM "utilisateurs_societes" us JOIN "societes" s ON s."code" = us."societeCode"
WHERE ct."compteId" IS NULL AND us."utilisateurId" = ct."proprietaireId" AND s."couvreLeGroupe" = false
  AND (SELECT count(*) FROM "utilisateurs_societes" x WHERE x."utilisateurId" = ct."proprietaireId") = 1;

-- 7. CAS AMBIGU — un compte d'une société porte des affaires d'une autre
--    (Nova Retail, Hélio Énergie : comptes Mistral, besoins Consulting). Sans
--    accès, le porteur de ces affaires perdrait le compte de ses propres
--    besoins : il reçoit un accès en lecture et écriture, sans date de fin,
--    consigné au journal avec l'origine MIGRATION et sans auteur — personne ne
--    l'a décidé, et c'est ce qu'il faut pouvoir constater.
INSERT INTO "acces_comptes" ("id", "compteId", "utilisateurId", "niveau", "statut", "motif", "decideLe", "creeLe", "modifieLe")
SELECT 'acc_mig9d_' || md5(t."compteId" || ':' || t."proprietaireId"), t."compteId", t."proprietaireId",
       'ECRITURE', 'ACCORDE', 'Reprise du lot 9d : porte une affaire sur ce compte.',
       CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM (
    SELECT DISTINCT a."compteId", a."proprietaireId"
    FROM (SELECT "compteId", "proprietaireId", "entite" FROM "besoins"
          UNION ALL SELECT "compteId", "proprietaireId", "entite" FROM "missions") a
    JOIN "comptes" c ON c."id" = a."compteId"
    WHERE a."proprietaireId" IS NOT NULL AND a."entite" <> c."entite"
      AND NOT EXISTS (
        SELECT 1 FROM "utilisateurs_societes" x JOIN "societes" y ON y."code" = x."societeCode"
        WHERE x."utilisateurId" = a."proprietaireId" AND (x."societeCode" = c."entite" OR y."couvreLeGroupe")
      )
) t;

INSERT INTO "journal_modifications"
    ("id", "evenementId", "objet", "objetId", "action", "origine", "auteurId", "creeLe")
SELECT 'jrn_mig9d_' || md5("id"), 'evt_mig9d_' || md5("id"), 'ACCES_COMPTE', "id", 'CREATION', 'MIGRATION', NULL, CURRENT_TIMESTAMP
FROM "acces_comptes" WHERE "id" LIKE 'acc_mig9d_%';

-- Les rattachements aussi : ils décident de ce que chacun voit (règle 32).
INSERT INTO "journal_modifications"
    ("id", "evenementId", "objet", "objetId", "action", "champ", "nouvelleValeur", "origine", "auteurId", "creeLe")
SELECT 'jrn_mig9d_soc_' || md5(u."id"), 'evt_mig9d_soc_' || md5(u."id"), 'UTILISATEUR', u."id", 'MODIFICATION',
       'societes', string_agg(us."societeCode", ', ' ORDER BY us."societeCode"), 'MIGRATION', NULL, CURRENT_TIMESTAMP
FROM "utilisateurs" u JOIN "utilisateurs_societes" us ON us."utilisateurId" = u."id"
GROUP BY u."id";

-- AddForeignKey
ALTER TABLE "agences" ADD CONSTRAINT "agences_entite_fkey" FOREIGN KEY ("entite") REFERENCES "societes"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comptes" ADD CONSTRAINT "comptes_entite_fkey" FOREIGN KEY ("entite") REFERENCES "societes"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_entite_fkey" FOREIGN KEY ("entite") REFERENCES "societes"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "besoins" ADD CONSTRAINT "besoins_entite_fkey" FOREIGN KEY ("entite") REFERENCES "societes"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "missions" ADD CONSTRAINT "missions_entite_fkey" FOREIGN KEY ("entite") REFERENCES "societes"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "utilisateurs_societes" ADD CONSTRAINT "utilisateurs_societes_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "utilisateurs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "utilisateurs_societes" ADD CONSTRAINT "utilisateurs_societes_societeCode_fkey" FOREIGN KEY ("societeCode") REFERENCES "societes"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "societes_referents" ADD CONSTRAINT "societes_referents_societeCode_fkey" FOREIGN KEY ("societeCode") REFERENCES "societes"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "societes_referents" ADD CONSTRAINT "societes_referents_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "utilisateurs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acces_comptes" ADD CONSTRAINT "acces_comptes_compteId_fkey" FOREIGN KEY ("compteId") REFERENCES "comptes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acces_comptes" ADD CONSTRAINT "acces_comptes_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "utilisateurs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acces_comptes" ADD CONSTRAINT "acces_comptes_demandeParId_fkey" FOREIGN KEY ("demandeParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acces_comptes" ADD CONSTRAINT "acces_comptes_decideParId_fkey" FOREIGN KEY ("decideParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acces_comptes" ADD CONSTRAINT "acces_comptes_revoqueParId_fkey" FOREIGN KEY ("revoqueParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

