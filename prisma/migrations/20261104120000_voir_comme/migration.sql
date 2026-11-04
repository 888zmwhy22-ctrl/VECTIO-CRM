-- =============================================================================
--  Lot 8 — Le mode « voir comme »
-- =============================================================================
--  Une seule table, et aucune donnée à déplacer : la permission VOIR_COMME
--  existe au catalogue depuis l'étape 1, il lui manquait son mécanisme et sa
--  trace. Écrite à la main, comme les précédentes (`prisma migrate dev`
--  devient interactif et crée parfois plusieurs dossiers pour une seule
--  modification).
-- =============================================================================

CREATE TABLE "voir_comme" (
    "id"            TEXT NOT NULL,
    "observateurId" TEXT NOT NULL,
    "vuId"          TEXT NOT NULL,
    "motif"         TEXT NOT NULL,
    "debutLe"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finLe"         TIMESTAMP(3),

    CONSTRAINT "voir_comme_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "voir_comme_debutLe_idx" ON "voir_comme"("debutLe");

-- La consultation en cours est relue à CHAQUE requête de la personne qui
-- regarde : « la sienne, encore ouverte » doit se trouver sans parcourir.
CREATE INDEX "voir_comme_observateurId_finLe_idx" ON "voir_comme"("observateurId", "finLe");

-- `RESTRICT` des deux côtés : aucune fiche utilisateur ne s'efface (règle 8),
-- et une trace qui perdrait le nom de l'un des deux ne prouverait plus rien.
ALTER TABLE "voir_comme"
    ADD CONSTRAINT "voir_comme_observateurId_fkey"
    FOREIGN KEY ("observateurId") REFERENCES "utilisateurs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "voir_comme"
    ADD CONSTRAINT "voir_comme_vuId_fkey"
    FOREIGN KEY ("vuId") REFERENCES "utilisateurs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
