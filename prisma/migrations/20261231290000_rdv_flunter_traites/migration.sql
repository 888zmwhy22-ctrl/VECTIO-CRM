-- « C'est déjà fait » sur un RDV pris via Flunter (15/12/2026) : un marqueur
-- technique par contact, additif (aucune table ni colonne existante touchée).
CREATE TABLE "rdv_flunter_traites" (
    "contactId" TEXT NOT NULL,
    "traiteLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rdv_flunter_traites_pkey" PRIMARY KEY ("contactId")
);

ALTER TABLE "rdv_flunter_traites" ADD CONSTRAINT "rdv_flunter_traites_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "contacts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
