-- Grille d'évaluation des prestataires, VERSION 2 (décision de Louis du
-- 26/11/2026, à l'allumage de QUALITE_ISO en production).
--
-- Un seul changement : l'aide du critère « Respect des règles du client »
-- ne dit plus « horaires ». Évaluer un prestataire sur le respect des
-- horaires du client suggère une subordination à ce client — l'indice
-- qu'un juge retient pour qualifier un délit de marchandage ou un prêt de
-- main-d'œuvre illicite. Le critère porte désormais sur les conditions
-- d'intervention prévues AU CONTRAT.
--
-- POURQUOI UNE VERSION 2 ET PAS UNE CORRECTION DE LA 1 : une évaluation
-- garde la grille avec laquelle elle a été faite (règle 42). La recette et
-- les bases du poste ont déjà des évaluations sur la v1 ; réécrire son
-- texte leur ferait dire, après coup, autre chose que ce qui a été noté.
--
-- IDEMPOTENTE ET PRUDENTE : la version prend le numéro suivant le plus
-- grand existant (une v2 a pu être publiée à l'écran en recette), et rien
-- ne s'insère deux fois. Effet au 26/11/2026, jour de l'allumage.

INSERT INTO "grilles_evaluation" ("id", "version", "effetLe", "creeLe")
SELECT 'grille_evaluation_v2', COALESCE(MAX("version"), 0) + 1, '2026-11-26 00:00:00', CURRENT_TIMESTAMP
FROM "grilles_evaluation"
WHERE NOT EXISTS (SELECT 1 FROM "grilles_evaluation" WHERE "id" = 'grille_evaluation_v2');

INSERT INTO "criteres_evaluation" ("id", "grilleId", "ordre", "libelle", "aide") VALUES
  ('critere_v2_1', 'grille_evaluation_v2', 1, 'Qualité du travail', 'Ce qui a été livré répond-il à ce qui était attendu ?'),
  ('critere_v2_2', 'grille_evaluation_v2', 2, 'Respect des délais', NULL),
  ('critere_v2_3', 'grille_evaluation_v2', 3, 'Communication', 'Avec le client comme avec VECTIO.'),
  ('critere_v2_4', 'grille_evaluation_v2', 4, 'Respect des règles du client', 'Sécurité, confidentialité, conditions d''intervention prévues au contrat.'),
  ('critere_v2_5', 'grille_evaluation_v2', 5, 'Suivi administratif', 'CRA et factures à l''heure et justes.')
ON CONFLICT DO NOTHING;
