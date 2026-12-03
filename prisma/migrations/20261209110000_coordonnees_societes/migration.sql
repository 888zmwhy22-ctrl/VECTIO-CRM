-- Lot 11b — les coordonnées LÉGALES de chaque société, saisies par Louis dans
-- Administration › Organigramme. Les contrats générés les impriment ; une
-- coordonnée vide s'imprime « [à compléter] ». Aucune valeur n'est inventée.
ALTER TABLE "societes" ADD COLUMN "raisonSociale" TEXT;
ALTER TABLE "societes" ADD COLUMN "formeJuridique" TEXT;
ALTER TABLE "societes" ADD COLUMN "adresseSiege" TEXT;
ALTER TABLE "societes" ADD COLUMN "siren" TEXT;
ALTER TABLE "societes" ADD COLUMN "representantNom" TEXT;
ALTER TABLE "societes" ADD COLUMN "representantQualite" TEXT;
