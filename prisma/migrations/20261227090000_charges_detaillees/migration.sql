-- Lot « Charges détaillées » : les charges par POSTE, par société.
-- Deux tables ajoutées ; `charges_mensuelles` reste, ni lue ni écrite
-- (audit I9 : une migration n'efface rien).

CREATE TABLE "postes_charges" (
    "id" TEXT NOT NULL,
    "entite" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "retireDepuis" TEXT,
    "creeParId" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "postes_charges_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "postes_charges_entite_idx" ON "postes_charges"("entite");
ALTER TABLE "postes_charges" ADD CONSTRAINT "postes_charges_creeParId_fkey" FOREIGN KEY ("creeParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "montants_charges" (
    "id" TEXT NOT NULL,
    "posteId" TEXT NOT NULL,
    "mois" TEXT NOT NULL,
    "montantCentimes" INTEGER,
    "saisiParId" TEXT,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "montants_charges_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "montants_charges_posteId_mois_key" ON "montants_charges"("posteId", "mois");
CREATE INDEX "montants_charges_mois_idx" ON "montants_charges"("mois");
ALTER TABLE "montants_charges" ADD CONSTRAINT "montants_charges_posteId_fkey" FOREIGN KEY ("posteId") REFERENCES "postes_charges"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "montants_charges" ADD CONSTRAINT "montants_charges_saisiParId_fkey" FOREIGN KEY ("saisiParId") REFERENCES "utilisateurs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- REPRISE, SANS PERTE : chaque société qui a des charges saisies reçoit un
-- poste « Charges (reprise) » (exploitation) et, si elle a des
-- amortissements, un poste « Amortissements (reprise) ». Chaque mois saisi
-- y recopie son montant ; un champ vide reste vide. Identifiants posés ici,
-- stables, pour que la reprise se relise.
INSERT INTO "postes_charges" ("id", "entite", "libelle", "type", "creeLe", "modifieLe")
SELECT 'reprise-exploitation-' || "entite", "entite", 'Charges (reprise)', 'EXPLOITATION', MIN("creeLe"), CURRENT_TIMESTAMP
FROM "charges_mensuelles"
GROUP BY "entite";

INSERT INTO "postes_charges" ("id", "entite", "libelle", "type", "creeLe", "modifieLe")
SELECT 'reprise-amortissement-' || "entite", "entite", 'Amortissements (reprise)', 'AMORTISSEMENT', MIN("creeLe"), CURRENT_TIMESTAMP
FROM "charges_mensuelles"
WHERE "amortissementsCentimes" IS NOT NULL
GROUP BY "entite";

-- Un mois saisi garde sa ligne d'exploitation même vide : c'est elle qui dit
-- « ce mois est saisi », comme la ligne de `charges_mensuelles` le disait.
INSERT INTO "montants_charges" ("id", "posteId", "mois", "montantCentimes", "saisiParId", "creeLe", "modifieLe")
SELECT 'reprise-exploitation-' || "entite" || '-' || "mois", 'reprise-exploitation-' || "entite", "mois", "chargesExploitationCentimes", "saisiParId", "creeLe", "modifieLe"
FROM "charges_mensuelles";

INSERT INTO "montants_charges" ("id", "posteId", "mois", "montantCentimes", "saisiParId", "creeLe", "modifieLe")
SELECT 'reprise-amortissement-' || "entite" || '-' || "mois", 'reprise-amortissement-' || "entite", "mois", "amortissementsCentimes", "saisiParId", "creeLe", "modifieLe"
FROM "charges_mensuelles"
WHERE "amortissementsCentimes" IS NOT NULL;
