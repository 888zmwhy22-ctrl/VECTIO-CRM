-- =============================================================================
--  Règle 94 (21/12/2026) — LECTURE SEULE. Les contacts présents dans PLUSIEURS
--  campagnes Flunter à la fois (membre non retiré). Ce sont les doublons d'avant
--  la règle : tant qu'il en reste, l'index unique partiel
--    CREATE UNIQUE INDEX "membres_campagnes_flunter_un_actif_par_contact"
--      ON "membres_campagnes_flunter" ("contactId") WHERE "retireLe" IS NULL;
--  ferait échouer sa migration. À zéro, il peut se poser (migration additive).
-- =============================================================================
SELECT m."contactId",
       COUNT(*) AS "campagnesActives",
       STRING_AGG(l.nom, ' | ' ORDER BY m."ajouteLe") AS "listes"
FROM membres_campagnes_flunter m
JOIN campagnes_flunter c ON c.id = m."campagneId"
JOIN listes l ON l.id = c."listeId"
WHERE m."retireLe" IS NULL
GROUP BY m."contactId"
HAVING COUNT(*) > 1
ORDER BY COUNT(*) DESC;
