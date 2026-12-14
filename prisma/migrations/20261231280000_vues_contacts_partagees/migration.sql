-- Vues partagées de l'onglet Contacts (décision de Louis du 14/12/2026).
-- Additive : deux colonnes sur les filtres enregistrés, un index, et la
-- permission `GERER_VUES_CONTACTS` posée sur le COSMIC FOUNDER (habilitation
-- verrouillée), le Founder livré et Admin CRM (qui porte tout le catalogue).
-- Idempotent ; rien n'est retiré.
ALTER TABLE "filtres_prospection" ADD COLUMN IF NOT EXISTS "ecran" TEXT NOT NULL DEFAULT 'PROSPECTION';
ALTER TABLE "filtres_prospection" ADD COLUMN IF NOT EXISTS "archiveLe" TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "filtres_prospection_ecran_idx" ON "filtres_prospection"("ecran");

INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_gvc_' || md5(h."id" || 'GERER_VUES_CONTACTS'), h."id", 'GERER_VUES_CONTACTS'
FROM "habilitations" h
WHERE h."verrouillee" = true OR h."code" IN ('FOUNDER', 'ADMIN_CRM')
ON CONFLICT ("habilitationId", "permission") DO NOTHING;
