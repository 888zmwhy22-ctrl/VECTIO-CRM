-- =============================================================================
--  Corrections terrain V1, point 3 — les salaires en euros, stockés en centimes
-- =============================================================================
--  Les salaires se saisissaient en k€ entiers : impossible d'écrire 25 380 €
--  ou 3 500 € par mois. Ils deviennent des CENTIMES bruts annuels (règle 27).
--  Les anciennes colonnes restent en base, sans plus être lues : une
--  migration n'efface rien.
--
--  LA RECOPIE NE DEVINE RIEN. Les deux colonnes en k€ sont sans ambiguïté
--  (× 100 000). `propositionMontant`, lui, mêlait un salaire en k€ et un TJM
--  en euros : c'est le STATUT PROPOSÉ, saisi en même temps, qui tranche.
--    · SALARIE           → salaire en k€   → `propositionSalaireCentimes`
--    · FREELANCE, PORTAGE → TJM en euros   → `propositionTjm`
--    · vide ou autre      → AMBIGU : rien n'est recopié, la fiche est listée
--      par la requête de recette, pour une décision à la main.
--
--  JOURNALISÉ (règle 9), une ligne par champ recopié, origine MIGRATION.
-- =============================================================================

ALTER TABLE "candidats" ADD COLUMN "pretentionSalaireCentimes" INTEGER;
ALTER TABLE "candidats" ADD COLUMN "propositionSalaireCentimes" INTEGER;
ALTER TABLE "candidats" ADD COLUMN "propositionTjm" INTEGER;
ALTER TABLE "candidats" ADD COLUMN "salaireAnnuelCentimes" INTEGER;

UPDATE "candidats" SET "pretentionSalaireCentimes" = "pretentionSalaire" * 100000
WHERE "pretentionSalaire" IS NOT NULL;

UPDATE "candidats" SET "salaireAnnuelCentimes" = "salaireAnnuel" * 100000
WHERE "salaireAnnuel" IS NOT NULL;

UPDATE "candidats" SET "propositionSalaireCentimes" = "propositionMontant" * 100000
WHERE "propositionMontant" IS NOT NULL AND "propositionContrat" = 'SALARIE';

UPDATE "candidats" SET "propositionTjm" = "propositionMontant"
WHERE "propositionMontant" IS NOT NULL AND "propositionContrat" IN ('FREELANCE', 'PORTAGE');

-- Le journal : ce que chaque fiche est devenue, champ par champ.
INSERT INTO "journal_modifications"
    ("id", "evenementId", "objet", "objetId", "action", "champ", "ancienneValeur", "nouvelleValeur", "origine", "auteurId", "creeLe")
SELECT 'jrn_migct3' || x.suffixe || '_' || md5(c."id"), 'evt_migct3_' || md5(c."id"), 'CANDIDAT', c."id", 'MODIFICATION',
       x.champ, NULL, x.valeur::TEXT, 'MIGRATION', NULL, CURRENT_TIMESTAMP
FROM "candidats" c
CROSS JOIN LATERAL (VALUES
    ('a', 'pretentionSalaireCentimes', c."pretentionSalaireCentimes"),
    ('b', 'salaireAnnuelCentimes', c."salaireAnnuelCentimes"),
    ('c', 'propositionSalaireCentimes', c."propositionSalaireCentimes"),
    ('d', 'propositionTjm', c."propositionTjm")
) AS x(suffixe, champ, valeur)
WHERE x.valeur IS NOT NULL;
