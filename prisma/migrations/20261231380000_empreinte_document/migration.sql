-- Import CV robuste (18/12/2026) : l'empreinte SHA-256 d'un fichier déposé,
-- et deux index pour retrouver la fiche d'un CV ré-importé — par son
-- empreinte, ou par son nom de fichier (les CV du premier import n'ont pas
-- d'empreinte). Additive : une colonne facultative, rien n'est réécrit.
ALTER TABLE "documents" ADD COLUMN "empreinteContenu" TEXT;
CREATE INDEX "documents_empreinteContenu_idx" ON "documents"("empreinteContenu");
CREATE INDEX "documents_nomFichier_idx" ON "documents"("nomFichier");
