-- Audit « Business first » du 07/12/2026 : un CSV importé était lu par
-- ExcelJS, qui convertissait « 0611223344 » en nombre — la fiche gardait
-- « 611223344 ». Neuf chiffres NUS commençant par 1 à 7 ou 9 ne sont rien
-- d'autre qu'un numéro français dont le zéro a été mangé : on le rend, une
-- fois, au journal (origine MIGRATION). Aucun autre numéro n'est touché.

INSERT INTO "journal_modifications"
    ("id", "evenementId", "objet", "objetId", "action", "champ", "ancienneValeur", "nouvelleValeur", "origine", "auteurId", "creeLe")
SELECT 'jrn_tel_contele_' || md5(t."id"), 'evt_tel_' || md5(t."id"), 'CONTACT', t."id", 'MODIFICATION',
       'telephone', t."telephone", '0' || t."telephone", 'MIGRATION', NULL, CURRENT_TIMESTAMP
FROM "contacts" t
WHERE t."telephone" ~ '^[1-79][0-9]{8}$';

UPDATE "contacts" SET "telephone" = '0' || "telephone", "modifieLe" = CURRENT_TIMESTAMP
WHERE "telephone" ~ '^[1-79][0-9]{8}$';

INSERT INTO "journal_modifications"
    ("id", "evenementId", "objet", "objetId", "action", "champ", "ancienneValeur", "nouvelleValeur", "origine", "auteurId", "creeLe")
SELECT 'jrn_tel_conmobi_' || md5(t."id"), 'evt_tel_' || md5(t."id"), 'CONTACT', t."id", 'MODIFICATION',
       'mobile', t."mobile", '0' || t."mobile", 'MIGRATION', NULL, CURRENT_TIMESTAMP
FROM "contacts" t
WHERE t."mobile" ~ '^[1-79][0-9]{8}$';

UPDATE "contacts" SET "mobile" = '0' || "mobile", "modifieLe" = CURRENT_TIMESTAMP
WHERE "mobile" ~ '^[1-79][0-9]{8}$';

INSERT INTO "journal_modifications"
    ("id", "evenementId", "objet", "objetId", "action", "champ", "ancienneValeur", "nouvelleValeur", "origine", "auteurId", "creeLe")
SELECT 'jrn_tel_conmobi_' || md5(t."id"), 'evt_tel_' || md5(t."id"), 'CONTACT', t."id", 'MODIFICATION',
       'mobilePerso', t."mobilePerso", '0' || t."mobilePerso", 'MIGRATION', NULL, CURRENT_TIMESTAMP
FROM "contacts" t
WHERE t."mobilePerso" ~ '^[1-79][0-9]{8}$';

UPDATE "contacts" SET "mobilePerso" = '0' || "mobilePerso", "modifieLe" = CURRENT_TIMESTAMP
WHERE "mobilePerso" ~ '^[1-79][0-9]{8}$';

INSERT INTO "journal_modifications"
    ("id", "evenementId", "objet", "objetId", "action", "champ", "ancienneValeur", "nouvelleValeur", "origine", "auteurId", "creeLe")
SELECT 'jrn_tel_cantele_' || md5(t."id"), 'evt_tel_' || md5(t."id"), 'CANDIDAT', t."id", 'MODIFICATION',
       'telephone', t."telephone", '0' || t."telephone", 'MIGRATION', NULL, CURRENT_TIMESTAMP
FROM "candidats" t
WHERE t."telephone" ~ '^[1-79][0-9]{8}$';

UPDATE "candidats" SET "telephone" = '0' || "telephone", "modifieLe" = CURRENT_TIMESTAMP
WHERE "telephone" ~ '^[1-79][0-9]{8}$';
