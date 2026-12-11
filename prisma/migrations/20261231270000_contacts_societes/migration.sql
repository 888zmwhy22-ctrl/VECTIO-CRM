-- 11/12/2026 : un contact appartient à UNE OU PLUSIEURS sociétés.
-- ADDITIVE : une table de liaison, ses index, la reprise. `contacts.entite`
-- est GARDÉE (NOT NULL, jamais relue pour le cloisonnement) ; son retrait
-- viendra dans un lot destructif, après une sauvegarde.

-- Garde-fou : la reprise recopie `contacts.entite` sous une clé étrangère.
-- Une valeur hors de `societes.code` ferait échouer la contrainte au milieu ;
-- on refuse AVANT, en disant combien de contacts sont en cause.
DO $$
DECLARE hors INTEGER;
BEGIN
  SELECT count(*) INTO hors FROM "contacts" c
  WHERE NOT EXISTS (SELECT 1 FROM "societes" s WHERE s."code" = c."entite");
  IF hors > 0 THEN
    RAISE EXCEPTION 'contacts_societes : % contact(s) portent une société inconnue de la table societes', hors;
  END IF;
END $$;

CREATE TABLE "contacts_societes" (
    "contactId" TEXT NOT NULL,
    "societeCode" TEXT NOT NULL,
    CONSTRAINT "contacts_societes_pkey" PRIMARY KEY ("contactId", "societeCode")
);

-- La prospection filtre par société sur des milliers de contacts : le `some:`
-- part de la société.
CREATE INDEX "contacts_societes_societeCode_contactId_idx" ON "contacts_societes" ("societeCode", "contactId");

ALTER TABLE "contacts_societes" ADD CONSTRAINT "contacts_societes_contactId_fkey"
  FOREIGN KEY ("contactId") REFERENCES "contacts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "contacts_societes" ADD CONSTRAINT "contacts_societes_societeCode_fkey"
  FOREIGN KEY ("societeCode") REFERENCES "societes"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- La reprise : une ligne par contact, sa société d'aujourd'hui.
INSERT INTO "contacts_societes" ("contactId", "societeCode")
SELECT "id", "entite" FROM "contacts"
ON CONFLICT DO NOTHING;
