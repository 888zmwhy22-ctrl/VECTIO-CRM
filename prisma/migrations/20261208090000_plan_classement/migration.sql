-- Lot 11a — Le plan de classement, paramétrable (décision de Louis du 03/12/2026).
-- Les valeurs de départ sont posées ici ; elles se modifient ensuite à l'écran.

CREATE TABLE "processus_documentaires" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "processus_documentaires_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "processus_documentaires_code_key" ON "processus_documentaires"("code");

CREATE TABLE "types_documentaires" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "nature" TEXT NOT NULL DEFAULT 'PIECE',
    "processusCode" TEXT NOT NULL,
    "dureeConservationMois" INTEGER,
    "departConservation" TEXT,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "types_documentaires_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "types_documentaires_code_key" ON "types_documentaires"("code");
CREATE INDEX "types_documentaires_processusCode_idx" ON "types_documentaires"("processusCode");
ALTER TABLE "types_documentaires" ADD CONSTRAINT "types_documentaires_processusCode_fkey"
    FOREIGN KEY ("processusCode") REFERENCES "processus_documentaires"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "regles_classement" (
    "id" TEXT NOT NULL,
    "dateEffet" TEXT NOT NULL,
    "gabaritChemin" TEXT NOT NULL,
    "gabaritCode" TEXT NOT NULL,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "regles_classement_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "regles_classement_dateEffet_key" ON "regles_classement"("dateEffet");

-- Les quatre processus des dossiers QUALITÉ de Louis.
INSERT INTO "processus_documentaires" ("id", "code", "libelle", "ordre", "modifieLe") VALUES
  ('proc_com', 'COM', 'Commercial', 1, CURRENT_TIMESTAMP),
  ('proc_grh', 'GRH', 'Ressources humaines', 2, CURRENT_TIMESTAMP),
  ('proc_fin', 'FIN', 'Finance', 3, CURRENT_TIMESTAMP),
  ('proc_mgt', 'MGT', 'Management', 4, CURRENT_TIMESTAMP);

-- Les pièces que le CRM range déjà, avec leur processus. Aucune durée de
-- conservation : Louis les saisit (décision D5).
INSERT INTO "types_documentaires" ("id", "code", "libelle", "nature", "processusCode", "ordre", "modifieLe") VALUES
  ('typ_cv', 'CV', 'CV', 'PIECE', 'GRH', 1, CURRENT_TIMESTAMP),
  ('typ_profil', 'PROFIL_LINKEDIN', 'Profil LinkedIn', 'PIECE', 'GRH', 2, CURRENT_TIMESTAMP),
  ('typ_dc', 'DOSSIER_COMPETENCES', 'Dossier de compétences', 'PIECE', 'COM', 3, CURRENT_TIMESTAMP),
  ('typ_ptc', 'PTC', 'Proposition technique et financière (PTF)', 'PIECE', 'COM', 4, CURRENT_TIMESTAMP),
  ('typ_contrat', 'CONTRAT', 'Contrat signé', 'PIECE', 'GRH', 5, CURRENT_TIMESTAMP),
  ('typ_titre', 'TITRE_SEJOUR', 'Titre de séjour', 'PIECE', 'GRH', 6, CURRENT_TIMESTAMP),
  ('typ_odm', 'ORDRE_MISSION', 'Ordre de mission', 'PIECE', 'GRH', 7, CURRENT_TIMESTAMP),
  ('typ_avenant', 'AVENANT', 'Avenant', 'PIECE', 'COM', 8, CURRENT_TIMESTAMP),
  ('typ_suivi', 'SUIVI_MISSION', 'Suivi de mission', 'PIECE', 'COM', 9, CURRENT_TIMESTAMP),
  ('typ_bilan', 'BILAN_SIGNE', 'Bilan annuel signé', 'PIECE', 'GRH', 10, CURRENT_TIMESTAMP),
  ('typ_ep', 'ENTRETIEN_PARCOURS_SIGNE', 'Compte rendu d''entretien de parcours', 'PIECE', 'GRH', 11, CURRENT_TIMESTAMP),
  ('typ_autre', 'AUTRE', 'Autre', 'PIECE', 'MGT', 12, CURRENT_TIMESTAMP),
  -- Les natures ISO des modèles de la bibliothèque.
  ('typ_for', 'FOR', 'Formulaire', 'MODELE', 'MGT', 20, CURRENT_TIMESTAMP),
  ('typ_pro', 'PRO', 'Procédure', 'MODELE', 'MGT', 21, CURRENT_TIMESTAMP),
  ('typ_pol', 'POL', 'Politique', 'MODELE', 'MGT', 22, CURRENT_TIMESTAMP),
  ('typ_reg', 'REG', 'Registre', 'MODELE', 'MGT', 23, CURRENT_TIMESTAMP),
  ('typ_tab', 'TAB', 'Tableau', 'MODELE', 'MGT', 24, CURRENT_TIMESTAMP);

-- La règle de départ : le chemin du plan (étape 3) et la codification « FOR-GRH-05 ».
INSERT INTO "regles_classement" ("id", "dateEffet", "gabaritChemin", "gabaritCode", "modifieLe") VALUES
  ('regle_depart', '2026-01-01', '{societe}/{processus}/{type}/{annee}/{fiche}', '{type}-{processus}-{numero}', CURRENT_TIMESTAMP);
