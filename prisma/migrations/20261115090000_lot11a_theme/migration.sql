-- =============================================================================
--  Lot 11a — Thème clair « Blanc net » et choix du thème
-- =============================================================================
--  Un réglage personnel de plus, comme `tailleTexte` : clair (défaut), sombre
--  ou « comme mon ordinateur ». Technique, non journalisé (voir
--  `tests/architecture.test.ts`). Tout le monde passe en clair, le défaut
--  décidé par Louis le 13/11/2026 ; chacun retrouve le sombre dans Mon profil.
-- =============================================================================

-- AlterTable
ALTER TABLE "utilisateurs" ADD COLUMN "theme" TEXT NOT NULL DEFAULT 'clair';
