-- =============================================================================
--  Lot 9b — l'ouverture d'un compte
-- =============================================================================
--  LE PREMIER D+ D'UN COMPTE le fait passer client (glossaire de la vision).
--  Cette table en garde la trace : qui l'a ouvert, quand, et par quelle
--  mission. Elle sert à deux choses — l'historique des ouvertures, et
--  l'annonce diffusée aux personnes connectées.
--
--  `compteId` EST UNIQUE, et c'est tout le garde-fou. « L'annonce est émise
--  une seule fois par compte » n'est pas une promesse du code mais une
--  contrainte de la BASE, comme `sourceExterneId` pour les remontées
--  extérieures (règle 25) et `@@unique([missionId, alerteJours])` pour les
--  alertes de fin. Rejouer un D+ ne fabrique pas une seconde ouverture.
--
--  `missionId` EST UNIQUE AUSSI : le D+ d'une mission n'ouvre qu'un compte,
--  celui de son client.
--
--  MODÈLE TECHNIQUE, comme `voir_comme` et les miroirs financiers : ni
--  archivé, ni journalisé. Ce qu'il y aurait à tracer — le compte devenu
--  client, son changement de propriétaire — l'est déjà sur les fiches
--  elles-mêmes, dans la même transaction que cette ligne.
--
--  `ON DELETE RESTRICT` sur le compte : aucune donnée métier ne s'efface
--  (règle 8), et cette trace ne doit pas être le chemin par lequel on
--  contournerait la règle. `SET NULL` sur l'auteur et la mission : la fiche
--  d'un partant disparaît du nom, mais l'ouverture reste — c'est un fait.
--
--  AUCUNE REPRISE DE L'EXISTANT, et c'est délibéré. Les comptes déjà CLIENT
--  n'ont pas de ligne ici : on ne sait pas qui les a ouverts ni quand (le
--  journal ne remonte pas avant sa mise en place), et fabriquer des
--  ouvertures datées d'aujourd'hui ferait apparaître à l'écran une rafale
--  d'annonces pour des clients gagnés il y a six mois. L'historique commence
--  donc le jour de cette migration, et il le dit.
-- =============================================================================

CREATE TABLE "ouvertures_de_compte" (
  "id"          TEXT NOT NULL,
  "compteId"    TEXT NOT NULL,
  "ouvertParId" TEXT,
  "missionId"   TEXT,
  "ouvertLe"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ouvertures_de_compte_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ouvertures_de_compte_compteId_key" ON "ouvertures_de_compte"("compteId");
CREATE UNIQUE INDEX "ouvertures_de_compte_missionId_key" ON "ouvertures_de_compte"("missionId");
CREATE INDEX "ouvertures_de_compte_ouvertLe_idx" ON "ouvertures_de_compte"("ouvertLe");

ALTER TABLE "ouvertures_de_compte"
  ADD CONSTRAINT "ouvertures_de_compte_compteId_fkey"
  FOREIGN KEY ("compteId") REFERENCES "comptes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ouvertures_de_compte"
  ADD CONSTRAINT "ouvertures_de_compte_ouvertParId_fkey"
  FOREIGN KEY ("ouvertParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ouvertures_de_compte"
  ADD CONSTRAINT "ouvertures_de_compte_missionId_fkey"
  FOREIGN KEY ("missionId") REFERENCES "missions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
