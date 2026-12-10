-- 11/12/2026 : un profil non commercial (CFO, CTO…) sort du pilotage
-- commercial du tableau de bord. Migration ADDITIVE : deux colonnes ajoutées,
-- rien n'est supprimé ni renommé.
ALTER TABLE "utilisateurs" ADD COLUMN "horsPilotageCommercial" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "utilisateurs" ADD COLUMN "profilNonCommercial" TEXT;
