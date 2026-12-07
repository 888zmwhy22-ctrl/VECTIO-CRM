-- Lot 15 : visibilité (décisions de Louis du 07/12/2026).
-- Quatre permissions nouvelles, posées sur le COSMIC FOUNDER (l'habilitation
-- VERROUILLÉE) et sur le Founder livré (code FOUNDER) — et sur aucune autre :
-- Louis coche lui-même les deux cases de rémunération sur ses habilitations.
-- Idempotent : une ligne déjà là n'est pas recréée.
INSERT INTO "permissions_habilitation" ("id", "habilitationId", "permission")
SELECT 'perm_l15_' || md5(h."id" || p.permission), h."id", p.permission
FROM "habilitations" h
CROSS JOIN (VALUES
  ('VOIR_FINANCE'),
  ('VOIR_REMUNERATIONS_RECRUTEMENT'),
  ('VOIR_REMUNERATIONS_MISSIONS'),
  ('VOIR_VARIABLES_DE_TOUS')
) AS p(permission)
WHERE h."verrouillee" = true OR h."code" = 'FOUNDER'
ON CONFLICT ("habilitationId", "permission") DO NOTHING;
