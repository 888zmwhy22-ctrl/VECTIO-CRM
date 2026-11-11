-- =============================================================================
--  Lot 10·0 — « Voir comme » : la trace passe au journal général
-- =============================================================================
--  La table `voir_comme` et son écran « consultations passées » faisaient
--  double emploi avec le journal des modifications, où l'on cherche déjà
--  « qui a touché à cette fiche ». Désormais, chaque entrée dans le mode est
--  UNE ligne du journal : action VOIR_COMME, sur la fiche de la personne
--  REGARDÉE, avec pour auteur celle qui regarde, et le motif pour seul champ.
--
--  RIEN NE SE PERD : les consultations déjà enregistrées sont recopiées dans
--  le journal AVANT que la table ne disparaisse, dans la même migration —
--  donc dans la même transaction. Leur motif reste le texte libre d'alors
--  (l'écran affiche tel quel une valeur que la liste courte ne connaît pas).
--  Seule la date de sortie (`finLe`) n'a pas d'équivalent : c'était une
--  estimation, un navigateur refermé ne prévenant personne.
--
--  L'identifiant de la ligne recopiée dérive de celui de la consultation : la
--  recopie ne peut pas produire de doublon, et l'on retrouverait l'origine.
--  Écrite à la main, comme les précédentes.
-- =============================================================================

INSERT INTO "journal_modifications"
    ("id", "evenementId", "objet", "objetId", "action", "champ",
     "ancienneValeur", "nouvelleValeur", "origine", "auteurId", "creeLe")
SELECT
    'voircomme_' || vc."id",
    gen_random_uuid()::text,
    'UTILISATEUR',
    vc."vuId",
    'VOIR_COMME',
    'motifVoirComme',
    NULL,
    LEFT(vc."motif", 500),
    'INTERFACE',
    vc."observateurId",
    vc."debutLe"
FROM "voir_comme" vc;

DROP TABLE "voir_comme";
