-- Statuts de contact (18/12/2026, décisions de Louis). Additive : aucune
-- colonne retirée, des lignes mises à jour, chacune avec sa ligne de journal
-- (règle 9, origine MIGRATION).
--
-- 1. « Rencontré » a sa propre valeur, RENCONTRE ; INTERESSE se relit
--    « Intéressé ». Un contact INTERESSE qui a un rendez-vous RÉALISÉ (un P+
--    actif à l'état REALISE) devient RENCONTRE ; les autres restent INTERESSE.
-- 2. « À relancer » (EN_DISCUSSION) est retiré : ses contacts passent en
--    « Contacté » (CONTACTE), et les réglages Flunter qui le visaient aussi.
--
-- Les lignes de journal s'écrivent AVANT les mises à jour : elles lisent
-- l'état d'avant.

-- 1. INTERESSE → RENCONTRE, quand un rendez-vous a eu lieu.
INSERT INTO "journal_modifications"
    ("id", "evenementId", "objet", "objetId", "action", "champ", "ancienneValeur", "nouvelleValeur", "origine", "auteurId", "creeLe")
SELECT 'jrn_rencontre_' || md5(c."id"), 'evt_rencontre_' || md5(c."id"), 'CONTACT', c."id", 'MODIFICATION',
       'statut', 'INTERESSE', 'RENCONTRE', 'MIGRATION', NULL, CURRENT_TIMESTAMP
FROM "contacts" c
WHERE c."statut" = 'INTERESSE'
  AND EXISTS (SELECT 1 FROM "activites" a
               WHERE a."contactId" = c."id" AND a."etapeBusiness" = 'P_PLUS' AND a."etatRendezVous" = 'REALISE'
                 AND a."archiveLe" IS NULL AND a."supprimeLe" IS NULL);

UPDATE "contacts" c SET "statut" = 'RENCONTRE'
WHERE c."statut" = 'INTERESSE'
  AND EXISTS (SELECT 1 FROM "activites" a
               WHERE a."contactId" = c."id" AND a."etapeBusiness" = 'P_PLUS' AND a."etatRendezVous" = 'REALISE'
                 AND a."archiveLe" IS NULL AND a."supprimeLe" IS NULL);

-- 2. EN_DISCUSSION → CONTACTE.
INSERT INTO "journal_modifications"
    ("id", "evenementId", "objet", "objetId", "action", "champ", "ancienneValeur", "nouvelleValeur", "origine", "auteurId", "creeLe")
SELECT 'jrn_endisc_' || md5(c."id"), 'evt_endisc_' || md5(c."id"), 'CONTACT', c."id", 'MODIFICATION',
       'statut', 'EN_DISCUSSION', 'CONTACTE', 'MIGRATION', NULL, CURRENT_TIMESTAMP
FROM "contacts" c
WHERE c."statut" = 'EN_DISCUSSION';

UPDATE "contacts" SET "statut" = 'CONTACTE' WHERE "statut" = 'EN_DISCUSSION';

INSERT INTO "journal_modifications"
    ("id", "evenementId", "objet", "objetId", "action", "champ", "ancienneValeur", "nouvelleValeur", "origine", "auteurId", "creeLe")
SELECT 'jrn_endiscfl_' || md5(s."cleFlunter"), 'evt_endiscfl_' || md5(s."cleFlunter"), 'STATUT_FLUNTER', s."cleFlunter", 'MODIFICATION',
       'statutContact', 'EN_DISCUSSION', 'CONTACTE', 'MIGRATION', NULL, CURRENT_TIMESTAMP
FROM "statuts_flunter" s
WHERE s."statutContact" = 'EN_DISCUSSION';

UPDATE "statuts_flunter" SET "statutContact" = 'CONTACTE' WHERE "statutContact" = 'EN_DISCUSSION';
