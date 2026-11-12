-- =============================================================================
--  Correction du lot 10a — objectifs répartis de haut en bas, ETP en mission
-- =============================================================================
--  Demandée par Louis le 12/11/2026 :
--    · les deux niveaux « personnel » et « équipe » disparaissent : l'objectif
--      d'une personne qui a des n-1 porte sur tout son périmètre, et sa part
--      se calcule ;
--    · les objectifs « équipe » déjà saisis sont SUPPRIMÉS, à sa demande, après
--      qu'il en a vu la liste (5 sur la démo, aucun sur la base réelle) ;
--    · « Shootés » n'est plus un indicateur d'objectif (aucune cible n'en
--      porte au 12/11/2026 ; la clause ci-dessous est une garde) ;
--    · une mission peut porter un taux d'occupation, pour compter les ETP au
--      prorata.
--  Chaque suppression laisse sa ligne au journal, origine MIGRATION, sans
--  auteur : personne ne l'a faite à l'écran, et c'est ce qu'on doit pouvoir
--  constater.
-- =============================================================================

INSERT INTO "journal_modifications"
    ("id", "evenementId", "objet", "objetId", "action", "origine", "auteurId", "creeLe")
SELECT 'jrn_mig10a2_' || md5(o."id"), 'evt_mig10a2_' || md5(o."id"), 'OBJECTIF', o."id", 'SUPPRESSION',
       'MIGRATION', NULL, CURRENT_TIMESTAMP
FROM "objectifs" o
WHERE o."niveau" = 'EQUIPE' OR o."indicateur" = 'SHOOTE';

DELETE FROM "objectifs" WHERE "niveau" = 'EQUIPE' OR "indicateur" = 'SHOOTE';

DROP INDEX "objectifs_utilisateurId_niveau_periodicite_debutPeriode_ind_key";
ALTER TABLE "objectifs" DROP COLUMN "niveau";
CREATE UNIQUE INDEX "objectifs_utilisateurId_periodicite_debutPeriode_indicateur_key"
    ON "objectifs"("utilisateurId", "periodicite", "debutPeriode", "indicateur");

ALTER TABLE "missions" ADD COLUMN "tauxOccupation" INTEGER;
