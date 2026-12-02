-- =============================================================================
--  Un compte = un SIREN, garanti par la BASE (décision du 02/12/2026, point 4)
-- =============================================================================
--  Les services refusaient déjà un second compte au même SIREN
--  (`coherenceSiret`, corrections terrain V1, point 10) ; l'index ferme la
--  dernière porte — deux saisies simultanées, une écriture à côté du service.
--
--  L'INDEX PORTE SUR LE SIREN SANS ESPACES, archives comprises, et ignore un
--  SIREN vide : exactement la requête des doublons de la recette.
--
--  S'IL RESTE DES DOUBLONS, CETTE MIGRATION REFUSE DE S'APPLIQUER. Ils se
--  fusionnent À LA MAIN avant la mise en production (décision de Louis) ; le
--  workflow « Mise en production » le vérifie d'ailleurs AVANT la sauvegarde
--  et s'arrête proprement — ce refus-ci n'est que le second filet, pour une
--  base migrée par un autre chemin.
--
--  Prisma ne sait pas décrire un index sur une EXPRESSION : il vit ici seul,
--  comme l'index partiel des accords de démarrage (lot 11b).
-- =============================================================================

DO $$
DECLARE
  doublons INTEGER;
BEGIN
  SELECT count(*) INTO doublons FROM (
    SELECT regexp_replace("siren", '\s', '', 'g')
    FROM "comptes"
    WHERE "siren" IS NOT NULL AND regexp_replace("siren", '\s', '', 'g') <> ''
    GROUP BY 1
    HAVING count(*) > 1
  ) AS partages;
  IF doublons > 0 THEN
    RAISE EXCEPTION 'Index unique du SIREN refusé : % SIREN sont portés par plusieurs comptes. Fusionnez-les à la main d''abord — requête des doublons dans docs/RECETTE-CORRECTIONS-TERRAIN-V1.md (point 10 de la section 2, décision 4 de la section 5).', doublons;
  END IF;
END $$;

CREATE UNIQUE INDEX "comptes_siren_unique"
  ON "comptes" ((regexp_replace("siren", '\s', '', 'g')))
  WHERE "siren" IS NOT NULL AND regexp_replace("siren", '\s', '', 'g') <> '';
