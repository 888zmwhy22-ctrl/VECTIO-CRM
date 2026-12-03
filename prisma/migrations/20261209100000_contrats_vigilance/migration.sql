-- Lot 11b : les contrats, la vigilance des sous-traitants, le contrat client.

-- 1. Les références qui nomment un dossier de rangement à la place d'un nom
--    (décision D4) : « M-0031 » pour une mission, « E-0012 » pour un compte
--    (une entreprise), « U-0007 » pour un collaborateur. Même écriture que
--    la référence d'un candidat (lot 11a) : numérotées dans l'ordre de
--    création, puis la séquence reprend après le dernier numéro.
CREATE SEQUENCE "missions_numero_seq";
ALTER TABLE "missions" ADD COLUMN "numero" INTEGER;
UPDATE "missions" AS m
SET "numero" = o.rang
FROM (SELECT "id", ROW_NUMBER() OVER (ORDER BY "creeLe", "id") AS rang FROM "missions") AS o
WHERE m."id" = o."id";
SELECT setval('"missions_numero_seq"', COALESCE((SELECT MAX("numero") FROM "missions"), 0) + 1, false);
ALTER TABLE "missions" ALTER COLUMN "numero" SET DEFAULT nextval('"missions_numero_seq"');
ALTER TABLE "missions" ALTER COLUMN "numero" SET NOT NULL;
ALTER SEQUENCE "missions_numero_seq" OWNED BY "missions"."numero";
CREATE UNIQUE INDEX "missions_numero_key" ON "missions"("numero");

CREATE SEQUENCE "comptes_numero_seq";
ALTER TABLE "comptes" ADD COLUMN "numero" INTEGER;
UPDATE "comptes" AS c
SET "numero" = o.rang
FROM (SELECT "id", ROW_NUMBER() OVER (ORDER BY "creeLe", "id") AS rang FROM "comptes") AS o
WHERE c."id" = o."id";
SELECT setval('"comptes_numero_seq"', COALESCE((SELECT MAX("numero") FROM "comptes"), 0) + 1, false);
ALTER TABLE "comptes" ALTER COLUMN "numero" SET DEFAULT nextval('"comptes_numero_seq"');
ALTER TABLE "comptes" ALTER COLUMN "numero" SET NOT NULL;
ALTER SEQUENCE "comptes_numero_seq" OWNED BY "comptes"."numero";
CREATE UNIQUE INDEX "comptes_numero_key" ON "comptes"("numero");

CREATE SEQUENCE "utilisateurs_numero_seq";
ALTER TABLE "utilisateurs" ADD COLUMN "numero" INTEGER;
UPDATE "utilisateurs" AS u
SET "numero" = o.rang
FROM (SELECT "id", ROW_NUMBER() OVER (ORDER BY "creeLe", "id") AS rang FROM "utilisateurs") AS o
WHERE u."id" = o."id";
SELECT setval('"utilisateurs_numero_seq"', COALESCE((SELECT MAX("numero") FROM "utilisateurs"), 0) + 1, false);
ALTER TABLE "utilisateurs" ALTER COLUMN "numero" SET DEFAULT nextval('"utilisateurs_numero_seq"');
ALTER TABLE "utilisateurs" ALTER COLUMN "numero" SET NOT NULL;
ALTER SEQUENCE "utilisateurs_numero_seq" OWNED BY "utilisateurs"."numero";
CREATE UNIQUE INDEX "utilisateurs_numero_key" ON "utilisateurs"("numero");

-- 2. Un document n'appartient plus forcément à un candidat : un contrat
--    client appartient au COMPTE, une annexe variable au COLLABORATEUR. Une
--    contrainte garde la règle « au moins une fiche » (plan, étape 3).
ALTER TABLE "documents" ALTER COLUMN "candidatId" DROP NOT NULL;
ALTER TABLE "documents" ADD COLUMN "compteId" TEXT;
ALTER TABLE "documents" ADD COLUMN "utilisateurId" TEXT;
-- La pièce signée garde le lien vers le brouillon généré dont elle est née.
ALTER TABLE "documents" ADD COLUMN "brouillonId" TEXT;
-- La date que porte la pièce (attestation de vigilance, Kbis) : son
-- échéance se calcule à l'affichage, jamais stockée (règle 20).
ALTER TABLE "documents" ADD COLUMN "datePiece" TIMESTAMP(3);
-- L'échéance d'un contrat client : saisie, elle vient du contrat.
ALTER TABLE "documents" ADD COLUMN "echeanceLe" TIMESTAMP(3);
ALTER TABLE "documents" ADD CONSTRAINT "documents_compteId_fkey" FOREIGN KEY ("compteId") REFERENCES "comptes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "documents" ADD CONSTRAINT "documents_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "utilisateurs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "documents" ADD CONSTRAINT "documents_brouillonId_fkey" FOREIGN KEY ("brouillonId") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "documents" ADD CONSTRAINT "documents_au_moins_une_fiche"
  CHECK ("candidatId" IS NOT NULL OR "compteId" IS NOT NULL OR "utilisateurId" IS NOT NULL OR "missionId" IS NOT NULL);
CREATE INDEX "documents_compteId_type_idx" ON "documents"("compteId", "type");
CREATE INDEX "documents_utilisateurId_type_idx" ON "documents"("utilisateurId", "type");
CREATE INDEX "documents_brouillonId_idx" ON "documents"("brouillonId");

-- 3. Les données d'un contrat de travail ou de sous-traitance (plan, § 1).
--    Jamais la date ni le lieu de naissance, jamais le numéro de sécurité
--    sociale (décision D3) : ils s'impriment « [à compléter] ».
ALTER TABLE "candidats" ADD COLUMN "statutCadre" TEXT;
ALTER TABLE "candidats" ADD COLUMN "contratTravail" TEXT;
ALTER TABLE "candidats" ADD COLUMN "cddFinLe" TIMESTAMP(3);
ALTER TABLE "candidats" ADD COLUMN "cddMotif" TEXT;
ALTER TABLE "candidats" ADD COLUMN "essaiDureeMois" INTEGER;
ALTER TABLE "candidats" ADD COLUMN "essaiFinLe" TIMESTAMP(3);
ALTER TABLE "candidats" ADD COLUMN "essaiRenouvelleJusquAu" TIMESTAMP(3);
ALTER TABLE "candidats" ADD COLUMN "adressePostale" TEXT;
ALTER TABLE "candidats" ADD COLUMN "portageRaisonSociale" TEXT;
ALTER TABLE "candidats" ADD COLUMN "portageSiren" TEXT;
ALTER TABLE "candidats" ADD COLUMN "portageAdresse" TEXT;
ALTER TABLE "candidats" ADD COLUMN "syntecPosition" TEXT;
ALTER TABLE "candidats" ADD COLUMN "syntecCoefficient" INTEGER;

-- 4. Où un modèle de la bibliothèque est proposé, et pour qui (plan, étape 1).
--    Vide = « peu importe ».
ALTER TABLE "modeles_documents" ADD COLUMN "etape" TEXT;
ALTER TABLE "modeles_documents" ADD COLUMN "conditionStatut" TEXT;
ALTER TABLE "modeles_documents" ADD COLUMN "conditionCadre" TEXT;
ALTER TABLE "modeles_documents" ADD COLUMN "conditionContrat" TEXT;

-- 5. Les nouvelles pièces, avec leur processus. Aucune durée de conservation :
--    Louis les saisit (décision D5).
INSERT INTO "types_documentaires" ("id", "code", "libelle", "nature", "processusCode", "ordre", "modifieLe") VALUES
  ('typ_promesse', 'PROMESSE_EMBAUCHE', 'Promesse d''embauche', 'PIECE', 'GRH', 13, CURRENT_TIMESTAMP),
  ('typ_essai', 'PERIODE_ESSAI', 'Courrier de période d''essai', 'PIECE', 'GRH', 14, CURRENT_TIMESTAMP),
  ('typ_variable', 'ANNEXE_VARIABLE', 'Annexe variable', 'PIECE', 'GRH', 15, CURRENT_TIMESTAMP),
  ('typ_materiel', 'MATERIEL', 'Prêt ou restitution de matériel', 'PIECE', 'GRH', 16, CURRENT_TIMESTAMP),
  ('typ_vigilance', 'ATTESTATION_VIGILANCE', 'Attestation de vigilance URSSAF', 'PIECE', 'COM', 17, CURRENT_TIMESTAMP),
  ('typ_immat', 'IMMATRICULATION', 'Preuve d''immatriculation (Kbis, SIRENE)', 'PIECE', 'COM', 18, CURRENT_TIMESTAMP),
  ('typ_etrangers', 'LISTE_SALARIES_ETRANGERS', 'Liste des salariés étrangers', 'PIECE', 'COM', 19, CURRENT_TIMESTAMP),
  ('typ_rcpro', 'ATTESTATION_RC_PRO', 'Attestation RC professionnelle', 'PIECE', 'COM', 25, CURRENT_TIMESTAMP),
  ('typ_contrat_client', 'CONTRAT_CLIENT', 'Contrat client', 'PIECE', 'COM', 26, CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO NOTHING;
