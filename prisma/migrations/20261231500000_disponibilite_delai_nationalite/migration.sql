-- =============================================================================
--  Candidats : la disponibilité en DÉLAI, la nationalité en CHOIX
--  (29/12/2026, décision de Louis). Additive : trois colonnes ajoutées, rien
--  n'est retiré ni réécrit. `disponibleLe` garde la date précise ;
--  `nationalite` garde le texte d'origine ; `autorisationTravail` et
--  `titreSejourJusquau` ne sont pas touchés.
-- =============================================================================

ALTER TABLE "candidats" ADD COLUMN "delaiDisponibilite" TEXT;
ALTER TABLE "candidats" ADD COLUMN "delaiDisponibilitePoseLe" TIMESTAMP(3);
ALTER TABLE "candidats" ADD COLUMN "nationaliteCategorie" TEXT;
