-- =============================================================================
--  Aide à l'appel (décisions de Louis du 02/12/2026)
-- =============================================================================
--  Additive : deux colonnes sur les comptes, une table de réglage d'une ligne,
--  et deux permissions accordées d'après les DONNÉES (règle 15) :
--    · DECLARER_REFERENCE_CITABLE à qui peut déjà déclarer un client
--      historique (les Founders livrés) — le porteur du compte, lui, coche
--      sans permission, c'est vérifié dans le service ;
--    · GERER_MODELES_ACCROCHE à qui règle déjà les paramètres financiers.
--  Les phrases de départ sont celles que l'accroche disait déjà : rien ne
--  change à l'écran tant que personne n'y touche.
-- =============================================================================

ALTER TABLE "comptes" ADD COLUMN "codeNaf" TEXT;
ALTER TABLE "comptes" ADD COLUMN "referenceCitable" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "modeles_accroche" (
    "id" TEXT NOT NULL DEFAULT 'GENERAL',
    "phraseMission" TEXT NOT NULL,
    "phraseRencontre" TEXT NOT NULL,
    "phraseSignal" TEXT NOT NULL,
    "phraseReference" TEXT NOT NULL,
    "phraseHistorique" TEXT NOT NULL,
    "phraseGenerique" TEXT NOT NULL,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "modeles_accroche_pkey" PRIMARY KEY ("id")
);

INSERT INTO "modeles_accroche" ("id", "phraseMission", "phraseRencontre", "phraseSignal", "phraseReference", "phraseHistorique", "phraseGenerique", "modifieLe")
VALUES (
  'GENERAL',
  '« {consultant} est chez vous comme {poste} : quels sont vos prochains chantiers ? »',
  '« J''ai récemment échangé avec {collegue} : je voulais avoir votre regard sur vos projets à venir. »',
  '« J''ai vu passer : {signal}. Est-ce que cela ouvre des besoins de votre côté ? »',
  '« Nous accompagnons {reference} : quels sont les sujets qui vous occupent en ce moment ? »',
  '« Nous travaillons avec {compte} depuis {depuis} : quels sujets vont démarrer chez vous ce trimestre ? »',
  '« Quels sont les chantiers techniques qui vont démarrer chez vous dans les prochains mois ? »',
  CURRENT_TIMESTAMP
)
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_drc_' || md5(p."habilitationId"), p."habilitationId", 'DECLARER_REFERENCE_CITABLE'
FROM "permissions_habilitation" p
WHERE p."permission" = 'DECLARER_CLIENT_HISTORIQUE'
ON CONFLICT ("habilitationId", "permission") DO NOTHING;

INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_gma_' || md5(p."habilitationId"), p."habilitationId", 'GERER_MODELES_ACCROCHE'
FROM "permissions_habilitation" p
WHERE p."permission" = 'GERER_PARAMETRES_FINANCIERS'
ON CONFLICT ("habilitationId", "permission") DO NOTHING;
