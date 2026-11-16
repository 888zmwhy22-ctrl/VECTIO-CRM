-- =============================================================================
--  Index manquants — audit avant mise en ligne du 16/11/2026 (I11)
-- =============================================================================
--  STRICTEMENT ADDITIVE : douze CREATE INDEX, rien d'autre. Aucune donnée
--  n'est lue ni modifiée, aucune colonne ne change ; un index se retire sans
--  perte s'il fallait revenir en arrière.
--
--  Chaque index sert une lecture réellement faite par le CRM, mesurée sur un
--  jeu dix fois plus gros que la démo :
--    - activites (auteurId, dateActivite) : décomptes d'activité, grille,
--      point hebdo, jauges — le balayage le plus coûteux de l'audit ;
--    - taches (assigneAId, statut, echeanceLe) : « Ma journée », « À faire » ;
--    - entite sur comptes, contacts, missions : le filtre de société, partout
--      (règle 32) ;
--    - missions (besoinId), besoins (contactId), contacts (managerId),
--      entretiens (intervieweurId) : clés étrangères lues par les fiches ;
--    - contacts_listes (listeId), tags_contacts (contactId), tags_comptes
--      (compteId) : la clé primaire commence par l'AUTRE colonne, donc elle
--      ne sert pas la lecture d'une liste ou des étiquettes d'une fiche.
--
--  Les noms suivent la convention de Prisma (`table_colonnes_idx`) : le schéma
--  les déclare à l'identique, `prisma migrate diff` ne voit aucun écart.
-- =============================================================================

CREATE INDEX "activites_auteurId_dateActivite_idx" ON "activites"("auteurId", "dateActivite");
CREATE INDEX "taches_assigneAId_statut_echeanceLe_idx" ON "taches"("assigneAId", "statut", "echeanceLe");
CREATE INDEX "comptes_entite_idx" ON "comptes"("entite");
CREATE INDEX "contacts_entite_idx" ON "contacts"("entite");
CREATE INDEX "contacts_managerId_idx" ON "contacts"("managerId");
CREATE INDEX "missions_entite_idx" ON "missions"("entite");
CREATE INDEX "missions_besoinId_idx" ON "missions"("besoinId");
CREATE INDEX "besoins_contactId_idx" ON "besoins"("contactId");
CREATE INDEX "contacts_listes_listeId_idx" ON "contacts_listes"("listeId");
CREATE INDEX "tags_contacts_contactId_idx" ON "tags_contacts"("contactId");
CREATE INDEX "tags_comptes_compteId_idx" ON "tags_comptes"("compteId");
CREATE INDEX "entretiens_intervieweurId_idx" ON "entretiens"("intervieweurId");
