-- =============================================================================
--  Lot 9b — la date du dernier échange sur un CONTACT
-- =============================================================================
--  Le candidat portait déjà `dernierContactLe` (lot 4) : il sert de point de
--  départ aux deux ans de conservation RGPD. Le contact, non — et la vue de
--  prospection du lot 9b en a besoin pour son tri par défaut, « à relancer
--  d'abord » : dans une liste de deux cents personnes, celle qu'il faut
--  appeler est celle qu'on n'a pas appelée depuis le plus longtemps. Un tri
--  alphabétique ferait travailler les A et laisserait les Z.
--
--  POURQUOI UNE COLONNE PLUTÔT QU'UN CALCUL : trier sur le dernier échange
--  demanderait l'agrégat d'une relation (`MAX(activites.dateActivite)`), que
--  l'on ne peut pas donner à un `orderBy` ni, donc, appliquer AVANT de
--  paginer. Trier la seule page affichée mentirait : la deuxième page
--  contiendrait des contacts plus anciens que la première.
--
--  Elle est TECHNIQUE, et c'est pourquoi elle n'entre pas dans `CHAMPS_SUIVIS`
--  (règle 9) : elle est posée par chaque échange consigné, lui-même déjà
--  journalisé. La suivre écrirait une ligne d'historique de plus par appel,
--  sans rien dire que le journal ne dise déjà. `tests/architecture.test.ts` la
--  nomme parmi les champs techniques depuis le lot 4.
--
--  REMPLISSAGE RÉTROACTIF : la colonne est calculée une fois depuis les
--  échanges déjà consignés. Sans cela, la vue de prospection s'ouvrirait en
--  annonçant que personne n'a jamais été contacté, ce qui est faux et ferait
--  rappeler des gens appelés la semaine dernière.
-- =============================================================================

ALTER TABLE "contacts" ADD COLUMN "dernierContactLe" TIMESTAMP(3);

-- Les NOTES sont écartées, exactement comme pour le candidat : une note prise
-- sur une fiche n'est pas un échange AVEC la personne.
UPDATE "contacts" AS c
SET "dernierContactLe" = (
  SELECT MAX(a."dateActivite")
  FROM "activites" AS a
  WHERE a."contactId" = c."id"
    AND a."type" <> 'NOTE'
    AND a."archiveLe" IS NULL
);

CREATE INDEX "contacts_dernierContactLe_idx" ON "contacts"("dernierContactLe");
