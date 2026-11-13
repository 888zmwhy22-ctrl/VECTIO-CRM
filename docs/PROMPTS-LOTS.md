# Prompts Claude Code, lot par lot

Mode d'emploi pour chaque lot :
1. Nouvelle session Claude Code dans le dossier `vectio-crm`.
2. Passer en **mode Plan** (Shift+Tab), coller le prompt du lot.
3. Relire le plan, corriger, valider. Claude Code code ensuite étape par étape.
4. À la fin du lot : tester soi-même dans le navigateur, puis passer l'état du
   lot à « Fait » dans `docs/VISION.md`.

Un lot à la fois. Ne pas enchaîner deux lots dans la même session.

---

## Lot 2 · Fondations

```
Lot 2 — Fondations. Lis docs/VISION.md, AGENTS.md, prisma/schema.prisma et les
actions existantes. Ne code rien avant que j'aie validé ton plan.

Objectifs :
1. Couche de services : déplacer la logique métier dans src/lib/services/ (un
   fichier par objet). Les actions serveur deviennent de simples appels à ces
   services. Demain, l'API et le serveur MCP appelleront les mêmes services.
2. Plus aucune suppression définitive des données métier : comptes, contacts,
   besoins, activités et tâches passent à l'archivage (archiveLe, archiveParId).
   Vues filtrées par défaut, filtre « archives », bouton restaurer. Supprimer
   les onDelete: Cascade qui détruisent de l'historique.
3. Journal des modifications : chaque création, modification, archivage,
   restauration enregistre qui, quoi, quand, ancienne et nouvelle valeur des
   champs modifiés. Écrit par la couche de services, visible en bas de fiche.
4. Utilisateur courant : une fonction unique utilisateurCourant() (choix d'un
   utilisateur dans un cookie en attendant la connexion). Toute création
   renseigne propriétaire / auteur. Au lot 3, seule cette fonction changera.
5. Entité porteuse : champ entite (mistral | consulting) sur Besoin, pré-rempli
   avec l'entité active. Listes et tableau de bord filtrés sur l'entité active,
   avec une option « groupe ».
6. Tests : installer Vitest et couvrir services, archivage, journal, filtrage
   par entité, en plus de test:import.

Contraintes : toutes les règles d'AGENTS.md. Une migration Prisma par
changement de schéma. Mettre à jour README, AGENTS.md et l'état du lot dans
docs/VISION.md. Livrer en étapes commitables dans l'ordre 1 → 2 → 3 → 4 → 5 → 6,
avec typecheck, lint, tests et build à chaque étape.
```

---

## Lot 3a · Prêt pour la mise en ligne (en local)

Déjà lancé. Rappel de la règle : tout en local, aucune ressource Azure créée.
Infrastructure décrite en Bicep mais non déployée, connexion simulée au format
Easy Auth, rôles et droits, protections de db:vider / db:reset / db:seed.

---

## Lot 4 · Recrutement

```
Lot 4 — Recrutement. Lis docs/VISION.md (glossaire, et surtout la section
3 bis « Processus métier et règles de passage ») et AGENTS.md. Ne code rien
avant que j'aie validé ton plan.

Objectifs :
1. Modèle Candidat avec les champs de la section 3 bis (disponibilité,
   autorisation de travail — jamais la nationalité —, prétention selon le
   statut salarié/freelance, levier en choix multiples, localisation et
   mobilité), compétences, séniorité, source, RGPD (source, dateCollecte,
   optOut, date de dernier contact). Devient consultant au premier D+
   (lot 5) : prévoir le champ, pas le module.
2. Processus de recrutement Sourcing/Préqual → EC1 → EC2 → EC3 → Propal →
   RH+, avec les règles de passage de la section 3 bis appliquées dans la
   couche de services (message clair indiquant ce qui manque). Nombre de
   niveaux d'EC paramétrable (2 par défaut). Chaque EC : intervieweur,
   compte-rendu, avis go / no go. Vue pipeline (colonnes par étape).
3. Positionnement (besoin ↔ candidat) : RT, puis R+ ou refus (motif), avec
   les règles de passage de la section 3 bis. Liste « mes RT en cours ».
3 bis. Sur la fiche besoin : candidats positionnés, et suggestion de candidats
   existants par compétences et disponibilité.
4. Dédoublonnage automatique (email, téléphone, LinkedIn, nom + prénom) avec
   alerte visible à la saisie : « déjà contacté le JJ/MM/AAAA par X ».
5. Journal d'échanges candidat (appels, entretiens) réutilisant Activite et
   Tache : c'est la traçabilité ISO 9001 du recrutement.
6. Documents (CV, dossier de compétences) derrière une interface de
   stockage unique : dossier local .documents/ en développement, SharePoint
   via Microsoft Graph en ligne (un dossier par candidat). Le reste du code
   ne sait pas lequel est utilisé. Coder et tester l'adaptateur local
   maintenant ; l'adaptateur SharePoint est écrit mais activé au lot 3b.
7. Import Excel de candidats (même moteur que les contacts, mêmes règles non
   destructives) pour reprendre mon fichier de suivi existant.
8. RGPD candidats : purge ou anonymisation automatique 2 ans après le dernier
   contact, sauf consentement renouvelé ; écran de suivi des purges.
9. Tableau de bord recrutement sur un seul écran : entonnoir
   Sourcing/Préqual → EC → Propal → RH+, taux de passage, motifs de no go,
   candidats disponibles sous 30 jours.
10. Alerte avant l'expiration d'un titre de séjour.

Tests sur chaque règle de passage, le dédoublonnage, les étapes de
positionnement et la purge RGPD.
```

---

## Lot 5 · Missions, organisation et tableaux de bord

```
Lot 5 — Missions, organisation et tableaux de bord. Lis docs/VISION.md
(glossaire ; 3 bis : processus business et « Cycle de vie d'une mission » ;
3 ter : organisation et visibilité ; 4 : indicateurs), AGENTS.md et
src/lib/services/droits.ts. Ne code rien avant que j'aie validé ton plan.

ATTENTION, changement de règle : droits.ts applique aujourd'hui « tout le
monde lit tout ». Cette règle reste vraie pour les comptes, contacts et
candidats, mais plus pour les besoins, positionnements, missions, CA,
marges et tableaux de bord, qui deviennent cloisonnés par périmètre.

Objectifs, dans cet ordre :

1. Organisation en pyramide.
   - Champ responsable sur chaque utilisateur (la direction n'en a pas).
   - Modèle Agence : nom, entité (mistral | consulting), responsable.
     Chaque utilisateur appartient à une agence.
   - Rôle DIRECTION : périmètre total, deux entités, vue « groupe ».
   - Périmètre d'un utilisateur = lui + toutes les personnes sous lui, à
     n'importe quelle profondeur. Calculé dans la couche de services, donc
     valable pour l'interface, l'API et l'IA. Refuser un cycle (A responsable
     de B responsable de A).
   - Besoins, positionnements, missions, CA, marges et tableaux de bord :
     lecture et écriture limitées au périmètre. Comptes, contacts et
     candidats : lisibles par tous, avec « suivi par X » bien visible.
   - Écran d'administration de l'organigramme (agences, responsables), et
     réattribution en masse des fiches d'un utilisateur vers un autre, au
     sein de son périmètre, journalisée.

2. Modèle Mission : consultant, compte, contact client, besoin d'origine,
   entité, agence, ingénieur d'affaires porteur, TJM vendu, coût journalier,
   date de démarrage prévue, date de démarrage réelle, date de fin prévue,
   statut, ordre de mission en pièce jointe, renouvellements (historique
   des avenants avec dates et TJM).

3. Cycle de vie (section 3 bis), sans aucune ressaisie :
   - une mission naît toujours d'un besoin, jamais d'une saisie à part ;
   - R+ : crée automatiquement la mission « À démarrer » (exige TJM vendu
     et date de démarrage prévue) ;
   - D+ : date réelle + ordre de mission + candidat en RH+ (ou contrat
     freelance signé) → mission « En cours », besoin « Gagné », le candidat
     devient consultant, le compte devient client (calculé, jamais saisi) ;
   - « Annulée avant démarrage » avec motif : rouvre le besoin ;
   - « Terminée » à la fin, avec motif (fin de projet, non-renouvellement,
     départ du consultant…).

4. Processus business Cold call → P+ → RDV → RT → R+ → D+ :
   - le BM saisit « rendez-vous », l'outil compte P+ si le compte est
     prospect, RDV s'il est client ;
   - compte-rendu et prochaine action datée obligatoires sur P+ / RDV ;
   - chaque étape est datée pour alimenter les entonnoirs.

5. Fiche consultant : missions passées, en cours et à venir, périodes
   d'intercontrat. Droits sur les données sensibles : un ingénieur
   d'affaires voit le TJM et la marge des missions de son périmètre ; le
   salaire n'est visible que par DIRECTION (et SUPPORT pour les RH).

6. Alertes automatiques : tâche de renouvellement pour le porteur à 90, 60
   et 30 jours de la fin d'une mission ; alerte intercontrat ; alerte si une
   mission « À démarrer » dépasse sa date prévue sans D+.

7. Tableaux de bord, chacun sur un seul écran, filtrés par périmètre,
   entité, agence, BM et période :
   - ingénieur d'affaires : ses actions du jour, ses RT en cours, ses
     missions, son entonnoir de la semaine ;
   - responsable d'agence : les mêmes chiffres pour son équipe, avec le
     détail par ingénieur d'affaires ;
   - direction : CA et marge en cours, missions actives et à démarrer, fins
     de mission à 30/60/90 jours, taux d'intercontrat, pipeline pondéré,
     comparaison des agences et des deux entités.
   - l'entonnoir Cold calls → P+ → RDV → RT → R+ → D+ par semaine, avec le
     taux de transformation entre chaque étape.

8. Accueil par rôle : l'ingénieur d'affaires arrive sur ses actions du
   jour, le responsable d'agence et la direction sur leur tableau de bord.

9. Jeu de démonstration mis à jour : une direction, deux agences (une par
   entité), un responsable et deux ingénieurs d'affaires par agence, des
   missions à tous les statuts.

Tests, au minimum :
- un ingénieur d'affaires ne voit PAS les besoins ni les missions d'un
  collègue de la même agence ;
- un responsable voit ceux de toute son équipe, sur 3 niveaux de
  profondeur ; la direction voit tout ;
- l'API de service refuse aussi (pas seulement l'interface) ;
- cycle R+ → À démarrer → D+ → En cours, et refus du D+ sans RH+ ;
- calcul de marge, alertes de fin, P+ / RDV selon prospect ou client ;
- un ingénieur d'affaires ne voit jamais un salaire.

Livrer en étapes commitables dans l'ordre 1 → 9, avec typecheck, lint,
tests et build à chaque étape. Mettre à jour README, AGENTS.md (nouvelle
règle de périmètre) et l'état du lot dans docs/VISION.md.
```

---

## Lot 6 · IA et API

```
Lot 6 — IA et API. Lis docs/VISION.md (principe 8) et AGENTS.md. Ne code rien
avant que j'aie validé ton plan.

Objectifs :
1. API documentée (OpenAPI) au-dessus de la couche de services, authentifiée
   par Entra ID, mêmes droits que l'interface.
2. Serveur MCP exposant les mêmes services (chercher, créer, mettre à jour
   comptes, contacts, besoins, candidats, activités, tâches), pour que Claude
   puisse lire et écrire dans le CRM. Toute écriture passe par le journal des
   modifications avec la mention « via IA ».
3. Comptes-rendus de réunion Teams : récupérer la transcription via Microsoft
   Graph, en extraire résumé, besoins détectés, prochaines actions. Rien n'est
   écrit sans validation : un écran « à valider » où le BM accepte, corrige
   ou rejette chaque proposition en un clic.
4. Outlook : remonter emails et rendez-vous avec les contacts connus en
   activités, sans ressaisie.
5. Radar de prospection : importer ses opportunités (signal daté, compte,
   interlocuteur) en comptes et tâches, avec dédoublonnage.
6. Préparation de rendez-vous : une fiche synthèse générée à la demande
   (historique, besoins, positionnements, dernières actualités).

Tout doit fonctionner en local : l'accès à Teams, Outlook et SharePoint
passe par un enregistrement d'application (gratuit) dans notre tenant
Microsoft 365, dont tu me guides la création pas à pas.

Contraintes : aucune donnée envoyée à un service d'IA sans que je l'aie
autorisé dans la configuration ; consentement et information RGPD des
participants pour les transcriptions. Tests sur les droits de l'API et du MCP.
```

---

## Lot 7 · Pilotage financier

```
Lot 7 — Pilotage financier. Lis docs/VISION.md (principe 9, sections 3 ter
et 4), AGENTS.md et les services missions et droits. Ne code rien avant que
j'aie validé ton plan.

Principe : le CRM ne saisit ni CRA ni facture. Les consultants remplissent
leurs CRA dans Payfit ; les factures clients sont faites dans Qonto
(peut-être Pennylane plus tard). Le CRM LIT ces outils, rapproche les
données avec ses missions, et sert de tour de contrôle. Aucune écriture
vers Payfit ou Qonto.

Étape 0 — avant tout code, un état des lieux que je valide :
- ce que les API Payfit, Qonto et Pennylane exposent réellement (CRA ou
  temps, salaires / coûts, factures, lignes de facture, clients, paiements),
  le mode d'accès (clé, OAuth, offre requise), l'existence d'un bac à sable ;
- pour chaque donnée, le repli si l'API ne la fournit pas : import du
  fichier d'export (CSV / Excel) mensuel, avec le même moteur non
  destructif que l'import de contacts.

Objectifs :

1. Connecteurs interchangeables. Une interface « source financière » dans
   la couche de services, avec un connecteur par outil : Payfit (CRA, coûts),
   Qonto (factures, paiements), Pennylane (prévu, non activé), et un
   connecteur « import de fichier » pour chacun. Le reste du code ne sait
   pas d'où viennent les données. Clés d'API dans .env en local, Key Vault
   en ligne. Lecture seule.

2. Données synchronisées en lecture seule dans le CRM (tables dédiées) :
   CRA mensuels (consultant, mois, jours travaillés), coûts consultant
   (coût employeur mensuel, réservé à DIRECTION), factures (client, date,
   montant HT/TTC, échéance, lignes), paiements (date, montant). Chaque
   ligne garde sa source et sa date de synchronisation. Synchronisation
   automatique chaque nuit + bouton « Synchroniser maintenant ». Rien n'est
   modifiable à la main dans le CRM : la correction se fait dans l'outil
   source.

3. Rapprochement, avec un écran « À rapprocher » :
   - client Qonto ↔ compte CRM, salarié Payfit ↔ consultant CRM ;
   - facture / ligne de facture ↔ mission ;
   - proposé automatiquement (nom, SIREN, email, référence de mission sur
     la facture), confirmé en un clic, mémorisé pour les fois suivantes.
   Une donnée non rapprochée apparaît dans les totaux en « Non affecté »,
   jamais ignorée en silence.

4. Contrôles automatiques (alertes sur le tableau de bord concerné) :
   - CRA du mois non rempli ou non validé pour un consultant en mission ;
   - CRA validé mais non facturé (jours × TJM sans facture correspondante) ;
   - écart entre facture et CRA × TJM ;
   - facture échue non payée (relance), avec l'âge de la créance ;
   - mission en cours sans CRA depuis plus d'un mois.

5. Indicateurs calculés (une seule définition, dans la couche de services,
   documentée dans docs/VISION.md) :
   - CA facturé, CA réalisé (CRA × TJM), CA prévisionnel (missions en cours
     et à démarrer jusqu'à leur fin prévue, plus pipeline pondéré) ;
   - marge théorique (TJM − coût journalier saisi) et marge réelle (CA − coût
     Payfit réel), en euros et en % ;
   - jours produits, nombre de consultants en mission, taux d'occupation,
     intercontrat ;
   - encours client, retards de paiement, DSO ;
   - TJM moyen, durée moyenne de mission, taux de renouvellement.

6. Explorateur d'indicateurs, sur un seul écran : je choisis
   - un ou plusieurs indicateurs (liste du point 5),
   - une dimension de découpage : entité, agence, BM, client, groupe client,
     secteur, consultant, mois / trimestre / année,
   - une période et une comparaison (vs période précédente, vs N-1),
   - l'affichage : courbe, barres, tableau croisé.
   Clic sur un chiffre = détail des lignes qui le composent. Vues
   enregistrables et partageables par lien (filtres dans l'URL). Export
   Excel. Le périmètre de la pyramide s'applique : chacun n'explore que ses
   chiffres, la direction voit tout.

7. Tableaux de bord financiers prêts à l'emploi, chacun sur un seul écran :
   - direction : CA facturé / réalisé / prévisionnel du mois et de l'année,
     marge réelle, top clients, comparaison des agences et des deux
     entités, encours et retards, alertes du point 4 ;
   - responsable d'agence : la même chose sur son agence, détail par BM ;
   - ingénieur d'affaires : CA et marge de ses missions, CRA manquants et
     factures en retard sur ses clients.

8. Jeu de démonstration : CRA, factures et paiements fictifs cohérents avec
   les missions de démonstration, pour tester tous les écrans sans aucun
   compte Payfit ou Qonto.

Tests : calcul de chaque indicateur sur un jeu de données connu ; données
non rapprochées comptées en « Non affecté » ; alertes du point 4 ; périmètre
de la pyramide appliqué à l'explorateur et aux exports ; aucun salaire ou
coût réel visible hors DIRECTION ; le remplacement du connecteur Qonto par
le connecteur fichier ne change aucun chiffre.

Tout doit fonctionner en local avec le jeu de démonstration et les imports
de fichiers ; les connecteurs API se testent en bac à sable s'il existe.
Livrer en étapes commitables, avec typecheck, lint, tests et build à chaque
étape. Mettre à jour README, AGENTS.md et l'état du lot dans docs/VISION.md.
```

---

## Lot 8 · Habilitations, utilisateurs et freelances

```
Lot 8 — Habilitations paramétrables, utilisateurs et freelances. Lis
docs/VISION.md (sections 3 bis, 3 ter, principe 11), AGENTS.md,
src/lib/services/droits.ts, src/lib/services/utilisateurs.ts,
src/lib/utilisateur-courant.ts et le modèle Candidat. Ne code rien avant
que j'aie validé ton plan.

A. ACCÈS SUR INVITATION
1. Supprimer la création automatique d'utilisateur à la première
   connexion. Microsoft Entra prouve l'identité ; le CRM décide de l'accès.
   Sans fiche Utilisateur active (invitée par email) : page « Accès non
   autorisé — contactez votre administrateur ». Remplacer les adresses
   ADMIN « de démarrage » par une procédure d'initialisation unique et
   documentée qui crée le premier COSMIC FOUNDER.

B. DROITS PAR PERMISSIONS
2. L'habilitation devient la SEULE source de vérité : la colonne role
   disparaît (migration sans perte d'accès, testée).
3. Portée : SOI / EQUIPE (soi + n-1 en cascade) / GROUPE. Pas de portée
   « entité » : l'entité reste un filtre d'affichage, pas une frontière de
   sécurité (la pyramide, avec des agences rattachées à une entité,
   suffit).
4. Catalogue de permissions défini dans le code, formulé en langage
   métier, par domaines avec lecture / écriture séparées, plus des
   permissions sensibles isolées :
   - Prospection : comptes, contacts, besoins (voir / modifier).
   - Recrutement : candidats et freelances disponibles, EC, prétentions
     (voir / modifier) ; importer des candidats.
   - Placement : RT, R+, D+, missions, consultants (voir / modifier) ;
     saisir le TJM vendu.
   - Finance : voir salaires et TJM d'achat ; modifier coûts et TJM ;
     explorateur, rapprochement et bouton « Synchroniser maintenant ».
   - Isolées : saisir son activité (appels, comptes-rendus, EC, tâches) ;
     répartir ses comptes à ses n-1 ; exporter (Excel / CSV) ; gérer les
     utilisateurs ; gérer les habilitations ; réglages et connecteurs
     (clés, fréquence, activation) ; voir comme ; journal complet.
   Chaque contrôle actuel de droits.ts correspond à une permission, et
   chaque permission est réellement vérifiée dans la couche de services.
   Vérifie que chacune des 7 habilitations du point C s'exprime exactement
   avec ce catalogue, et montre-moi la grille permissions × habilitations
   dans le plan, avant de coder.
5. Les habilitations deviennent des données (nom, description,
   permissions, portée, page d'accueil, vue de pilotage par défaut),
   modifiables depuis un écran dédié, sans code. Accueil par défaut :
   Manager et Alternant → actions du jour ; Recruteur → pipeline
   recrutement ; Responsable, Directeur, Founder, COSMIC FOUNDER → tableau
   de bord. L'intitulé de poste est un champ libre sur l'utilisateur,
   distinct de l'habilitation, purement descriptif.
6. L'API et le serveur MCP agissent toujours avec l'habilitation de
   l'utilisateur qui les utilise, jamais avec plus de droits.

C. HABILITATIONS INITIALES — dans cet ordre, et seulement celles-ci.
   Supprimer ADMIN, COMMERCIAL et SUPPORT (migration vers l'équivalent
   ci-dessous, aucun utilisateur ne doit perdre l'accès).

   Règles communes :
   - Périmètre = soi + tous ses n-1 en cascade.
   - Vivier commun : tous les candidats, consultants et freelances
     DISPONIBLES sont visibles par tous les utilisateurs ; ceux EN
     MISSION ne sont visibles que dans le périmètre de la mission.
   - Comptes : tout le monde voit qu'un compte existe et qui le suit
     (nom + « suivi par X ») ; contacts, besoins, missions et chiffres ne
     sont visibles que dans son périmètre. Un compte déjà suivi par un
     autre se demande en transfert au responsable.
   - Salaires des consultants et TJM d'achat des freelances EN MISSION :
     visibles uniquement sur son propre périmètre (cascade), jamais sur
     celui des autres. Les prétentions et TJM demandés des candidats et
     freelances disponibles sont visibles par les Recruteurs et par les
     rôles qui voient le vivier commun (hors Alternant).
   - Tout utilisateur peut saisir son activité (appels, comptes-rendus,
     entretiens EC, tâches) sur ce qu'il voit.

   1. COSMIC FOUNDER (verrouillée, non modifiable, non supprimable) : tous
      les droits, y compris créer des utilisateurs, créer et modifier les
      habilitations, attribuer les droits, réglages, référentiels,
      connecteurs, journal complet, mode « voir comme ».
   2. FOUNDER : tous les droits métier sur tout le groupe (deux entités,
      toutes les agences, salaires inclus ; explorateur, rapprochement,
      synchronisation, export), SAUF : créer des utilisateurs, créer ou
      modifier des habilitations, attribuer des droits, modifier réglages,
      connecteurs et fonctionnalités. (La permission « gérer les
      utilisateurs » existe et pourra lui être activée plus tard.)
   3. DIRECTEUR : son périmètre en cascade. Créer et modifier clients,
      consultants, freelances et données financières (TJM, coûts) de son
      périmètre. Répartir ses comptes clients à ses n-1. Voit les salaires
      de son périmètre. Peut exporter.
   4. RESPONSABLE : son périmètre en cascade s'il a des n-1. Créer et
      modifier clients, consultants, freelances et données financières de
      son périmètre. Ne répartit PAS les comptes. Voit les salaires de son
      périmètre. N'exporte pas.
   5. MANAGER (Business Manager, plus petit rôle d'ingénieur d'affaires) :
      son propre périmètre. Créer et modifier ses clients, consultants et
      freelances ; créer des besoins ; positionner des candidats (RT) ;
      saisir le TJM vendu au R+ ; voir la marge, les salaires de ses
      consultants et le TJM d'achat de ses freelances. Ne modifie pas les
      coûts. N'exporte pas.
   6. RECRUTEUR : rattaché à un Directeur ou à un Founder. Voir, créer et
      modifier tous les candidats ; mener les entretiens (EC) ; importer
      des candidats. Voir les besoins ouverts en lecture et proposer un
      candidat au Manager du besoin (c'est le Manager qui fait le RT).
      Peut créer et modifier les freelances disponibles (vivier commun).
      Sur les candidats et freelances qui ne sont pas en mission : voit et
      saisit toutes leurs données, y compris financières (prétention
      salariale, salaire proposé en Propal, TJM demandé par un freelance).
      Ne voit pas les consultants ni les freelances EN MISSION, ni les
      données des missions (salaire réel, TJM d'achat, TJM vendu, marges).
   7. ALTERNANT (Manager) : rattaché à un tuteur, son périmètre est celui
      de son tuteur, en lecture. Peut saisir son activité (appels,
      comptes-rendus, EC, tâches). Ne crée ni ne modifie clients,
      consultants, freelances ou chiffres. Ne voit pas les salaires.

D. FREELANCES
7. Une fiche personne unique, avec un statut : Candidat → Consultant
   (salarié Vectio, après RH+) ou Freelance. Jamais deux fiches pour la
   même personne ; passage de freelance à consultant possible, historisé.
8. Volet freelance : société, SIRET, TJM d'achat, contrat de
   sous-traitance (pièce jointe), attestation de vigilance URSSAF (pièce
   jointe + date), avec alerte avant expiration (renouvellement tous les
   6 mois).
9. Missions : un consultant OU un freelance. Marge freelance = TJM vendu −
   TJM d'achat. Le D+ d'un freelance exige le contrat de sous-traitance et
   une attestation de vigilance à jour (à la place du RH+). Tableaux de
   bord et explorateur : filtre salarié / freelance.

E. ÉCRANS ET GARDE-FOUS
10. Écran « Utilisateurs » : inviter (email, nom, intitulé de poste,
   habilitation, entité, agence, responsable ou tuteur), modifier,
   désactiver, réactiver. Écran « Habilitations » : créer, dupliquer,
   modifier, archiver, avec la liste des utilisateurs concernés et une
   grille lisible permissions × habilitations.
11. Garde-fous, dans la couche de services :
   - personne ne modifie sa propre habilitation ;
   - personne n'attribue une permission qu'il n'a pas lui-même ;
   - impossible de désactiver ou de rétrograder le dernier COSMIC FOUNDER ;
   - une habilitation utilisée ne se supprime pas, elle s'archive après
     réaffectation ;
   - désactiver coupe l'accès dès la requête suivante, sans rien supprimer
     (réattribution des fiches proposée) ;
   - toute modification d'utilisateur ou d'habilitation est journalisée.
12. Mode « voir comme » (COSMIC FOUNDER) : lecture seule, bandeau permanent,
   journalisé.

F. DOCUMENTATION ET DÉMONSTRATION
13. docs/VISION.md : remplacer la section 3 ter par la grille ci-dessus
    (tableau permissions × habilitations) et ajouter le statut Freelance
    au glossaire. docs/EXPLOITATION.md : inviter un utilisateur, créer une
    habilitation, procédure de secours si le COSMIC FOUNDER perd son accès.
14. Jeu de démonstration : un utilisateur par habilitation, au moins deux
    freelances (dont un avec attestation expirée), des salaires sur
    plusieurs périmètres.

Tests, au minimum : chaque garde-fou du point 11 ; personne authentifiée
mais non invitée refusée ; utilisateur désactivé refusé ; un Manager ne
voit pas le salaire d'un consultant d'un autre périmètre mais voit ceux de
son périmètre ; un Directeur voit ceux de ses n-1 en cascade ; le
Responsable ne peut pas répartir de comptes ; le Recruteur saisit la
prétention d'un candidat et le TJM demandé d'un freelance disponible, mais
ne voit aucun consultant en mission ni aucune donnée de mission ;
l'Alternant ne peut rien modifier, ne voit aucune prétention ni aucun
salaire, mais peut saisir un appel et un EC ; FOUNDER ne peut ni inviter
ni toucher aux habilitations ou aux connecteurs, mais peut rapprocher et
synchroniser ; un candidat disponible est visible par tous ; D+ freelance
refusé sans attestation à jour ; « voir comme » n'écrit rien ; seuls
COSMIC FOUNDER, FOUNDER et DIRECTEUR peuvent exporter ; un appel par l'API
ou le MCP n'obtient jamais plus que l'habilitation de l'utilisateur ;
chaque habilitation arrive sur la bonne page d'accueil ; après migration,
aucun utilisateur de démonstration n'a perdu d'accès.

Livrer en étapes commitables, avec typecheck, lint, tests et build à
chaque étape, puis pousser sur GitHub.
```

---

## Lot 9 · Expérience utilisateur et pilotage avancé

Cinq parties, à lancer dans l'ordre, chacune dans sa propre session et
testée avant la suivante.

### 9a · Connexion, « Mon profil » et listes à choix multiples

```
Lot 9a — Connexion, « Mon profil » et listes à choix multiples. Lis
docs/VISION.md, AGENTS.md, src/lib/utilisateur-courant.ts et les composants
de src/components/ui. Ne code rien avant que j'aie validé ton plan.

1. Le menu « Vous êtes » disparaît de la navigation. En local, il devient
   un outil de test discret, réservé à l'habilitation COSMIC FOUNDER, dans
   le menu « Mon profil » (rubrique « Outils de développement »). En ligne,
   il reste impossible (garde-fou existant, à re-tester) ; le mode « voir
   comme » prend le relais.
2. Bouton « Mon profil » en haut à droite, visible sur toutes les pages :
   initiales, nom, intitulé de poste, habilitation, agence, responsable,
   entité ; lien vers une page « Mon profil » (mes informations, mes
   préférences : page d'accueil, réduire les animations) ; bouton
   « Se déconnecter » (en ligne : déconnexion Easy Auth ; en local :
   retour à l'écran de choix de test).
3. Un composant unique de liste à choix (simple et multiple) pour tout le
   CRM, aux jetons de la charte (aucune couleur en dur) : choix affichés en
   étiquettes lisibles sans survol, recherche intégrée, navigation au
   clavier, état vide et état d'erreur, utilisable sur mobile. Remplacer
   toutes les listes natives (select, select multiple) de l'application.
   Liste des écrans concernés dans le plan.

Tests : « Vous êtes » invisible pour toute habilitation autre que COSMIC
FOUNDER, et impossible en ligne ; déconnexion ; le composant de liste est
accessible au clavier. Vérifie visuellement chaque écran modifié dans le
navigateur.
```

### 9b · Listes de prospection, attribution en cascade, ouverture de compte

```
Lot 9b — Prospection, attribution et ouverture de compte. Lis
docs/VISION.md (3 bis, 3 ter), AGENTS.md, les services comptes, contacts,
listes, missions et droits. Ne code rien avant que j'aie validé ton plan.

1. Vue liste de prospection : colonnes visibles sans ouvrir la fiche, dans
   cet ordre : Entreprise | Prospect | Poste | Information | Téléphone |
   Email | Localisation. « Information » = le commentaire du contact
   (ex. « échange intéressant, à rappeler le 12/11 »), modifiable en ligne.
   Téléphone et email cliquables (appeler, écrire, copier). Depuis la
   ligne : noter un cold call en un clic, changer le statut, poser une
   relance datée. Tri, filtres, contacts en opposition RGPD exclus.
2. Attribution en cascade des comptes (prospects et clients) et de leurs
   contacts : COSMIC FOUNDER et FOUNDER attribuent aux Directeurs, qui
   attribuent à leurs Responsables, qui attribuent à leurs Managers. Chacun
   ne voit et ne travaille que ce qui lui est attribué (lui + n-1).
   Changement de règle par rapport au lot 8 : le RESPONSABLE peut
   désormais répartir ses comptes à ses n-1 (activer la permission dans
   son habilitation, migration journalisée). Un compte prospect attribué
   l'a été par décision d'un Founder ; un compte client attribué est un
   compte ouvert à travailler.
3. Bascule prospect → client au premier D+ du compte :
   - le compte et tous ses contacts sortent de toutes les listes de
     prospection et ne peuvent plus y être ajoutés (ni à la main ni par
     import) ;
   - le compte est attribué à l'utilisateur qui a fait ce premier D+ ;
   - tout est journalisé.
4. Annonce d'ouverture de compte : au premier D+ d'un compte, tous les
   utilisateurs connectés voient apparaître une annonce animée et soignée,
   aux couleurs de la charte : « Louis a ouvert le compte : NOM DU
   CLIENT ». Diffusion en temps réel (SSE ou équivalent compatible Azure
   App Service, sans service payant supplémentaire). L'annonce se superpose
   quelques secondes puis se ferme seule ou d'un clic : elle ne bloque
   jamais une saisie en cours et ne fait perdre aucune donnée. Respecter la
   préférence « réduire les animations » et prefers-reduced-motion
   (version sobre). Historique des ouvertures de compte consultable.

Tests : visibilité par attribution sur 3 niveaux ; un Responsable peut
attribuer à ses Managers, un Manager ne peut pas ; un compte devenu client
quitte les listes et refuse l'ajout ; l'import ne le réintègre pas ;
l'annonce est émise une seule fois par compte ; un formulaire en cours de
saisie conserve son contenu quand l'annonce apparaît.
```

### 9c · Accueil personnel

```
Lot 9c — Accueil personnel. Lis docs/VISION.md (section 4), AGENTS.md et
les services de pilotage existants. Ne code rien avant que j'aie validé
ton plan.

Refaire la page d'accueil de chaque utilisateur, sur un seul écran, sans
défilement sur un écran d'ordinateur standard, avec ses propres chiffres
(son périmètre) :
1. Mes besoins : à traiter et en cours, avec la prochaine action.
2. Ce que je génère : CA et marge brute « aujourd'hui » (rythme actuel =
   missions en cours × TJM, ramené au jour et au mois), mois en cours,
   cumul de l'année.
3. Mes 3 plus gros comptes, par CA.
4. Mes consultants et freelances en mission (nombre et projets), et les
   fins de mission proches.
5. Mes stats business de la semaine (Cold call → P+ → RDV → RT → R+ → D+)
   et recrutement (Sourcing → EC → Propal → RH+).
6. Mes actions du jour et mes retards.
Chaque bloc s'adapte à l'habilitation (un Recruteur voit d'abord le
recrutement, un Directeur voit aussi son équipe) et chaque chiffre est
cliquable vers le détail. Aucune donnée hors périmètre ou hors permission.

Tests : chiffres justes sur le jeu de démonstration pour un Manager, un
Directeur et un Recruteur ; aucune donnée financière pour l'Alternant.
Vérifie le rendu dans le navigateur pour chaque habilitation.
```

### 9d · Organigrammes clients interactifs

```
Lot 9d — Organigrammes interactifs. Lis AGENTS.md, le modèle Contact
(relation « reporte à ») et Compte (maison-mère / filiales), et la page
fiche compte. Ne code rien avant que j'aie validé ton plan, avec le choix
de bibliothèque (ex. React Flow + mise en page automatique) et son poids.

1. Organigramme de chaque compte en carte interactive : zoom, déplacement,
   vue d'ensemble, recentrage, plein écran ; rendu de vrai organigramme
   (arbre hiérarchique soigné, aux jetons de la charte).
2. Une carte par personne : initiales, nom, poste, dernier contact, suivi
   par, statut ; décideurs mis en évidence ; opposition RGPD signalée.
   Branches repliables.
3. Interactions selon les droits : glisser une personne sous un autre
   manager (modifie « reporte à », journalisé, refus des cycles), ajouter
   une personne à un endroit précis, ouvrir la fiche, noter un appel.
4. Vue groupe : maison-mère et filiales sur la même carte.
5. Export image et PDF. Fluide jusqu'à 500 personnes.

Tests : cycle refusé, droits respectés (un Alternant ne peut pas
déplacer), modification journalisée.
```

### 9e · Pilotage financier avancé (Founders)

```
Lot 9e — Pilotage financier avancé. Lis docs/VISION.md (principe 9),
AGENTS.md et les services du lot 7 (connecteurs, indicateurs,
explorateur). Ne code rien avant que j'aie validé ton plan.

Étape 0 — état des lieux à valider : ce que Qonto expose sur les dépenses
(transactions, catégories, étiquettes, justificatifs) et ce que Payfit
expose sur les salaires de TOUTE l'équipe (pas seulement les consultants).

1. Nouvelle permission « charges de structure et compte de résultat »,
   réservée à COSMIC FOUNDER et FOUNDER. Aucune autre habilitation n'y a
   accès, ni dans les écrans, ni dans l'explorateur, ni dans les exports,
   ni dans le journal, ni par l'API / le MCP.
2. Charges de structure :
   - dépenses lues depuis Qonto, rattachées à une ligne du compte de
     résultat par une règle de catégorisation mémorisée (catégorie,
     fournisseur), avec un écran « À catégoriser » ;
   - salaires de l'équipe non facturable (BM, recruteurs, fondateurs,
     alternants) lus depuis Payfit ;
   - saisie manuelle ou import de fichier en dernier recours (charge
     récurrente absente des outils) ;
   - affectation par entité, avec une clé de répartition pour les charges
     communes.
3. Compte de résultat de pilotage, par mois, trimestre, année, entité et
   groupe : CA → coûts directs (salaires consultants, freelances) → marge
   brute → charges de structure (par nature) → EBITDA → amortissements →
   EBIT. Définitions écrites dans docs/VISION.md.
4. Indicateurs : rythme annuel actuel, marge brute et EBITDA en % du CA,
   seuil de rentabilité, contribution par BM (sa marge brute − son coût
   complet), budget vs réel (budget saisi par les Founders), trésorerie
   prévisionnelle simple si Qonto la permet.
5. Tableau de bord Founders sur un seul écran, et ces indicateurs ajoutés
   à l'explorateur (réservés à la même permission).
6. Mention visible : « Chiffres de pilotage — les comptes officiels sont
   ceux de l'expert-comptable ».

Tests : calcul du compte de résultat sur un jeu connu ; aucune charge de
structure ni salaire de l'équipe visible hors COSMIC FOUNDER / FOUNDER
(écrans, explorateur, exports, journal, API) ; dépense non catégorisée
comptée en « À catégoriser », jamais ignorée.
```

---

## Lot 10 · Expérience utilisateur et pilotage

Les correctifs 10·0, puis sept parties à lancer dans l'ordre (10a d'abord : les autres en dépendent),
chacune dans sa propre session, terminée par /fin-de-lot et testée avant la
suivante.

Les maquettes validées sont dans `docs/maquettes/` (une page HTML par écran,
avec sa logique d'interaction dans le bloc `<script>`). Les données y sont
fictives.

---

### Préambule commun (à garder en tête de chaque prompt)

```
Lis docs/VISION.md, AGENTS.md et docs/maquettes/LISEZMOI.md. Les maquettes
de docs/maquettes/ sont la référence visuelle et fonctionnelle validée :
reproduis leur structure, leur hiérarchie visuelle, leurs couleurs (via les
jetons de la charte, aucune couleur en dur) et leurs interactions, avec les
vraies données, les droits (habilitations, périmètre, sociétés) et la couche
de services. Ne copie pas leur code tel quel. Toute écriture passe par les
services et le journal. Ne code rien avant que j'aie validé ton plan.
Termine par /fin-de-lot.
```

---

### 10·0 · Correctifs préalables (à faire en premier)

```
Trois corrections. Lis AGENTS.md et les services utilisateurs, droits et
sociétés. Ne code rien avant que j'aie validé ton plan.

1. Rattachement aux sociétés :
   - Le Groupe VECTIO englobe toutes les sociétés : un utilisateur
     rattaché au Groupe peut rattacher quelqu'un à n'importe quelle
     société du groupe.
   - COSMIC FOUNDER est toujours considéré comme rattaché au Groupe.
   - creer-fondateur rattache automatiquement le fondateur au Groupe.
     Corrige aussi mon compte existant dans la base réelle (journalisé),
     par une commande dédiée que je lancerai moi-même.
   - Un COSMIC FOUNDER peut modifier ses propres sociétés (mais toujours
     pas sa propre habilitation).
2. Création d'utilisateur tout ou rien : fiche, sociétés et rattachements
   dans une seule transaction. Si une partie échoue, rien n'est créé, et
   le message dit précisément ce qui bloque, AVANT d'enregistrer.
3. « Voir comme » : supprime l'écran « consultations passées » et la
   table qui stocke ces consultations. Garde seulement une ligne dans le
   journal général des modifications (qui a utilisé « voir comme » sur
   qui, quand).

Tests : je peux me rattacher au Groupe, à Mistral et à Consulting ; je
peux créer un utilisateur rattaché à Mistral ; une création qui échoue
ne laisse aucune fiche partielle. Termine par /fin-de-lot.
```

### 10a · Vocabulaire, pipeline et objectifs (fondations)

```
[Préambule commun]

Lot 10a — Vocabulaire, pipeline des besoins et objectifs en cascade.

1. P+ et RDV deviennent deux étapes distinctes, pour TOUS les comptes
   (clients comme prospects) :
   - P+ = rendez-vous PRIS (au téléphone, par email…) ;
   - RDV = rendez-vous RÉALISÉ (il a eu lieu).
   Un P+ devient RDV quand il a eu lieu, ou passe « annulé / non honoré ».
   Chaque P+ et RDV porte automatiquement une étiquette « prospect » (le
   compte n'a encore jamais eu de D+) ou « client » (au moins un D+),
   FIGÉE au moment où le rendez-vous est pris : elle ne change pas si le
   compte devient client ensuite. Aucune saisie supplémentaire.
   Affichage : total + détail (« P+ : 5, dont 3 prospects ») dans les
   jauges, la grille d'activité, le point hebdo et l'explorateur ; filtre
   prospect / client partout. Les objectifs peuvent porter sur le total
   ou sur les prospects seulement.
   Ceci REMPLACE l'ancienne règle « P+ si prospect, RDV si client ».
   Reprise des données existantes : propose-moi la correspondance avant
   de migrer. Mets à jour docs/VISION.md (3 bis) et les entonnoirs.
2. Pipeline des besoins : Besoin ouvert → Shooté (au moins un CV envoyé
   au client) → RT → R+ → D+, plus « Perdu » et « Abandonné » avec motif
   obligatoire, possibles à toute étape avant le D+. Règles de passage de
   VISION 3 bis conservées (TJM et date au R+, ordre de mission et RH+ ou
   contrat freelance au D+). Propose-moi la correspondance avec les statuts
   actuels avant de migrer.
3. Objectifs en cascade :
   - par personne, par période (semaine ou mois), par indicateur : cold
     calls, P+, RDV réalisés, besoins, shootés, RT, R+, D+, CA, marge ;
   - COSMIC FOUNDER et FOUNDER fixent les leurs et ceux de leurs n-1 ;
     chacun fixe ensuite ceux de ses n-1, en cascade ; personne ne fixe
     les siens s'il a un responsable ;
   - alerte si la somme des objectifs d'une équipe est inférieure à
     l'objectif de son responsable ;
   - historique conservé ; écran « Fixer les objectifs » (copier la
     période précédente en un clic) ;
   - nouvelle permission « fixer les objectifs de ses n-1 ».
4. Réglages (COSMIC FOUNDER) : seuils de la jauge de charge (nombre de
   besoins qui met la prospection en pause, RDV minimum sur 3 semaines,
   appels par jour), ajustables par personne ; jour du point hebdo
   (lundi par défaut).
5. Les indicateurs sont calculés en un seul endroit de la couche de
   services, réutilisé par tous les écrans des parties suivantes.

Tests : P+ puis RDV réalisé comptés séparément ; P+ annulé non compté en
RDV ; passage en Perdu refusé sans motif ; un Manager ne peut pas fixer
ses propres objectifs ; un Directeur fixe ceux de ses n-1 mais pas ceux
d'un autre Directeur ; alerte de cohérence.
```

### 10b · Ma journée et Tableau de bord

```
[Préambule commun]

Lot 10b — Ma journée (maquette Main.dc.html) et Tableau de bord
(maquette TableauDeBord.dc.html).

Ma journée (moi seul) :
- bannière d'état et jauge de charge (Équilibré / Agenda à remplir /
  Focus besoins) selon les seuils de 10a ;
- RDV planifiés sur 3 semaines ; objectifs de la semaine en jauges
  (cold calls, P+, RDV réalisés, RT, R+), avec « fixés par … » ;
- bloc « D+ cette semaine » s'il y a un démarrage (checklist : ordre de
  mission, RH+ ou contrat freelance, accueil client) ;
- files numérotées : RT à closer → besoins à staffer → RDV à préparer →
  ma prospection du jour (taille et position selon la charge).

Tableau de bord (moi + mes n-1 en cascade ; un BM sans équipe ne voit
que lui) :
- jauges rondes des objectifs de la période avec mini-courbe et petit
  mot d'état (« Objectif atteint, bravo », « Dans les clous », « À
  rattraper ») : le positif est mis en avant autant que les retards ;
- grille d'activité : 4 semaines passées, la semaine en cours, 8
  semaines à venir (calculées à partir d'aujourd'hui) ; une ligne par
  personne et par indicateur ; cases colorées selon l'objectif ; à venir :
  P+, RDV et D+ déjà planifiés ; clic sur une case = détail (date,
  compte, contact) et lien vers le point hebdo ;
- filtres période, équipe, société ; bouton « Fixer les objectifs ».
Mise à jour en direct, sans recharger la page.

Tests : chiffres justes sur le jeu de démonstration pour un Founder, un
Directeur, un Manager et un Alternant ; aucune donnée hors périmètre.
```

### 10c · Prospection, fiche compte et navigation

```
[Préambule commun]

Lot 10c — Base de prospection (BaseProspection.dc.html), mode appel
(ModeAppel.dc.html), fiche compte (FicheCompte.dc.html), bulle d'actions
et menu.

1. Base de prospection : interrupteur « Mon périmètre / Toute la base
   Vectio » (selon les droits) ; filtres métier du prospect, secteur,
   entreprise, localisation, séniorité, statut, clients d'abord ; filtres
   enregistrables et partageables ; prospects regroupés par compte avec
   le nombre restant ; panneau de droite pour le prospect sélectionné
   (téléphone, email, localisation, LinkedIn, le compte, autres contacts,
   accroche suggérée) ; comptes suivis par un autre ou ouverts dans une
   autre société affichés avec « Demander l'accès » ; bouton « Appeler
   cette sélection ».
2. Mode appel : comptes de la session avec prospects restants ; carte
   centrale (numéro en gros bouton, information modifiable) ; résultats
   Répondeur / NRP / Pas intéressé / Rappeler le… / RDV pris (= P+,
   avec date, heure, lieu et invitation Outlook quand le lot 6 le
   permet) / Besoin détecté (création en 3 champs) ; « Enregistrer et
   contact suivant ». L'appel est journalisé automatiquement.
3. Fiche compte : bande de résumé (statut, dernier contact, prochaine
   action, en mission, CA du mois), onglets, besoins avec « Positionner »,
   aperçu de l'organigramme, prochaine action, derniers échanges.
4. Bulle d'actions (en bas à droite, partout) : actions rapides
   pré-remplies selon la page, recherche universelle (⌘K / Ctrl+K), place
   réservée à l'assistant IA. Elle remplace tout autre bouton « + »
   flottant.
5. Menu latéral : Ma journée, Tableau de bord ; BUSINESS (RT & besoins,
   Rendez-vous, Comptes, Prospection) ; TALENTS (Sourcing, Vivier) ;
   PILOTAGE (Point hebdo, Challenge, Chiffres et finances) ; « Plus »
   replié pour le reste. Rubriques masquées si l'habilitation n'y donne
   pas accès.

Tests : la sélection filtrée est exactement celle appelée en mode appel ;
« RDV pris » crée un P+ ; aucun détail visible d'un compte hors droits ;
la bulle pré-remplit le compte de la page.
```

### 10d · RT & besoins en colonnes

```
[Préambule commun]

Lot 10d — RT & besoins en colonnes (RtBesoins.dc.html).

- Colonnes Besoin ouvert → Shooté → RT → R+ → Démarré (D+) → Perdu /
  abandonné ; en tête : nombre, montant mensuel (TJM × 20 × postes) et
  montant pondéré (probabilité par colonne, réglable par COSMIC FOUNDER).
- Cartes : référence, titre, client, TJM, état, BM, prochaine relance,
  alertes « Sans action depuis X j » et « Pas de prochaine action ».
- Glisser-déposer entre colonnes, et alternative au clavier (bouton →
  et bouton × pour Perdu / abandonné). Si l'étape exige une information
  (TJM et date au R+, ordre de mission au D+, motif en Perdu), une fenêtre
  la demande au lâcher ; annuler remet la carte à sa place.
- Filtres BM, société, « seulement les besoins à réveiller ».

Tests : chaque règle de passage appliquée par le service (pas seulement
l'écran) ; un Manager ne déplace que les besoins de son périmètre ;
montants pondérés justes.
```

### 10e · Sourcing éclair

```
[Préambule commun]

Lot 10e — Sourcing éclair (Sourcing.dc.html). Objectif : enchaîner le
sourcing sans effort administratif, avec la traçabilité ISO 9001.

1. Un seul champ : nom, téléphone, email, ou un CV glissé (PDF, Word).
   Recherche instantanée dans tout le vivier du groupe (avec dédoublonnage
   tolérant : accents, formats de téléphone, email).
2. Déjà connu → bandeau « Déjà dans le CRM » avec l'historique : échanges
   (appel, SMS) et entretiens, par qui, quand, avis ; statut actuel ;
   boutons « Ouvrir sa fiche », « Noter un échange », « Planifier l'EC ».
3. Inconnu → lecture du CV SANS service d'IA externe (extraction du texte
   et des coordonnées, compétences par correspondance avec le référentiel) :
   champs pré-remplis modifiables ; choix CDI / Freelance / Portage ;
   boutons « Échange (appel / SMS) », « Entretien », « Pas de réponse :
   ne rien garder » (rien n'est enregistré, le fichier est effacé).
4. Seuls les candidats avec au moins un échange réel sont enregistrés.
   Chaque action est tracée (qui, quand, quoi). Le CV est rangé dans le
   dossier du candidat (stockage local, SharePoint au lot 3b).
5. RGPD : email d'information automatique au candidat enregistré
   (modèle modifiable par COSMIC FOUNDER), date de collecte et source.
6. Colonne de droite : stats de la semaine et « Sourcés récemment » ;
   lien vers le vivier complet filtrable.

Tests : un même candidat saisi par téléphone puis par email n'est jamais
créé deux fois ; « Pas de réponse » ne laisse aucune trace ; un échange
crée la fiche au statut Sourcing / Préqual ; un entretien crée l'EC.
```

### 10f · Point hebdo

```
[Préambule commun]

Lot 10f — Point hebdo (PointHebdo.dc.html).

- Un point par personne et par semaine, jour réglable (10a), rappel
  automatique dans Ma journée.
- Pré-rempli : chiffres de la semaine contre les objectifs et évolution
  vs semaine précédente ; faits marquants (R+, D+, nouveaux besoins…).
- La personne remplit : réussites, blocages, priorités de la semaine
  suivante. Son responsable (ou n+2…) commente et valide.
- Visible par la personne et toute sa ligne hiérarchique, jamais par
  ses pairs. Historique conservé (trace ISO 9001), statut rempli /
  validé / à remplir, et accès depuis la grille d'activité.

Tests : un Alternant voit son point, son tuteur et Louis aussi, un autre
Manager non ; les chiffres pré-remplis égalent ceux du tableau de bord.
```

### 10g · Challenge

```
[Préambule commun]

Lot 10g — Challenge (Challenge.dc.html).

- Création par COSMIC FOUNDER (et FOUNDER si la permission est activée) :
  nom, indicateurs (P+, RDV réalisés, ouvertures de compte, RT, R+, CA
  facturé, marge…), période (depuis le début, depuis une date, entre deux
  dates), participants, mode individuel ou par équipe, récompense.
- Visibilité : privé (COSMIC FOUNDER et FOUNDER) ou public (tous les
  participants), modifiable à tout moment ; en public, bandeau discret
  sur le tableau de bord des participants.
- Podium, classement complet, évolution des places ; historique des
  challenges terminés.
- Les données financières (CA, marge) n'apparaissent dans un challenge
  public qu'en classement, jamais en valeur, sauf pour ceux qui ont le
  droit de les voir.

Tests : un challenge privé est invisible pour un Manager ; les valeurs de
CA d'un challenge public sont masquées pour un Manager ; classement juste
sur le jeu de démonstration.
```

---

### 10h · Navigation et lisibilité (après le 10g)

```
[Préambule commun]

Lot 10h — Navigation et lisibilité. Lis aussi src/app/globals.css et
src/components/layout/navigation.tsx, et la règle 34 d'AGENTS.md.

1. Menu latéral, dans cet ordre (une entrée n'apparaît que si
   l'habilitation y donne accès) — liste validée par Louis le 13/11/2026,
   tenue dans `src/lib/plan-du-site.ts` :
   - sans titre : Tableau de bord (onglets Ma journée · Activité &
     objectifs · Business · Recrutement · Finance) ;
   - PROSPECTION : Mode appel · Base de prospection · Besoins & RT ·
     Comptes & contacts ;
   - RECRUTEMENT : Candidats ;
   - MANAGEMENT : Objectifs · Challenge · Missions · Consultants
     (Challenge pour qui a GERER_CHALLENGES ou participe à au moins un
     challenge public — sinon absent, jamais une page vide) ;
   - FINANCE : Explorateur ;
   - en bas : Administration.
   Point hebdo et Sourcing éclair n'ont PAS d'entrée de menu : bulle
   d'actions, ⌘K, onglets du tableau de bord et page Candidats.
2. Tableau de bord unique : onglets Prospection / Recrutement /
   Management / Finance, chacun visible selon les droits, dernier onglet
   mémorisé par utilisateur. Il remplace les tableaux de bord séparés
   (recrutement, pilotage, finance) ; leurs adresses redirigent vers le
   bon onglet.
3. Fusions :
   - Comptes & contacts : une page, deux onglets ; filtre « Ouverts
     récemment » ; la page « Ouvertures » disparaît (l'historique des
     annonces reste consultable via ce filtre).
   - Candidats : liste et pipeline sur une seule page (bouton Liste /
     Colonnes), filtre par défaut « En process · mon agence ».
   - « Mes RT » disparaît : filtre « Mes RT » dans Besoins & RT.
4. Retirés du menu mais accessibles : À faire (dans Ma journée), Mes
   échanges et Réunions (sur les fiches, dans la bulle et ⌘K), Demandes
   d'accès (depuis la fiche compte ; notification dans Ma journée du
   Founder concerné).
5. Administration : une page de tuiles (Utilisateurs et habilitations,
   Synchronisation, À rapprocher, Demandes d'accès, Import, IA, API,
   Réglages, Journal), selon les droits.
6. Lisibilité, réglée par les jetons de globals.css : texte courant
   15-16 px, minimum 12 px partout ; libellés en 600 ; chiffres clés en
   800 et 28-36 px ; titres de page 28-30 px ; texte secondaire plus
   clair (contraste AA minimum) ; espacements plus généreux dans les
   cartes et les listes. Réglage « Taille du texte : normale / grande »
   dans Mon profil.
7. Aucune ancienne adresse ne casse : redirections. Vérifie visuellement
   chaque écran dans le navigateur, pour chaque habilitation.

Tests : chaque habilitation voit exactement les entrées prévues ; les
anciennes adresses redirigent ; aucun texte sous 12 px.
```

---

## Lot 11 · Thème clair, dépôt de fichiers et démarrage

Trois chantiers validés par Louis le 13/11/2026. Le 11a (thème clair
« Blanc net », choix du thème, accents par société, Inter, jetons par
rôle) est livré dans la session qui a écrit ce prompt ; le 11b reprend les
deux autres tels qu'ils ont été validés.

### 11b · Zone de dépôt partagée et démarrage R+ → RH+ → D+

```
[Préambule commun]

Lot 11b — plan déjà validé par Louis : ne le rediscute pas, code-le.
Lis aussi src/lib/services/documents.ts, recrutement.ts, missions.ts,
positionnements.ts, indicateurs.ts et ma-journee.ts.

PARTIE A — UNE ZONE DE DÉPÔT PARTAGÉE

1. Composant unique src/components/ui/zone-depot.tsx : un <label> relié
   à un <input type="file"> en sr-only (donc accessible au clavier),
   bordure en pointillés, icône, « Glisse le CV ici ou clique pour le
   choisir », « PDF ou Word · 10 Mo au plus », retour visuel au survol
   pendant le glisser, puis le nom et la taille du fichier une fois
   déposé, avec un bouton « Remplacer ». Le texte et les formats
   acceptés sont des paramètres : un document de candidat accepte aussi
   images et OpenDocument. Couleurs par les jetons uniquement.
2. La vérification ne change pas et reste côté serveur
   (verifierFichierDocument ; lecture du CV pour le sourcing) : taille,
   format, signature.
3. Remplacer les dépôts actuels par ce composant : fiche candidat
   (documents-candidat.tsx), Sourcing éclair (la zone remplace « Choisir
   un CV », le champ de recherche reste à côté), pièces de mission
   (pieces-mission.tsx), ordre de mission du tableau des besoins
   (tableau-besoins.tsx). Rien sur la fiche compte.
4. CRÉATION D'UN CANDIDAT : ajouter la zone de dépôt (CV facultatif).
   creerCandidat dépose le document dans la MÊME opération : fichier
   rangé d'abord, puis fiche + document + journal dans une transaction ;
   en cas d'échec, retirerFichierOrphelin (la seule porte, règle 16).

PARTIE B — DÉMARRAGE R+ → (Propal) → RH+ → D+ PAR LE BM QUI PORTE LE R+

Constat de départ : la mission existe déjà au R+ (creerMissionDuRPlus,
dans la transaction du R+). Le blocage vient de changerEtapeCandidat,
qui exige que le candidat soit dans le périmètre de qui agit — donc du
BM qui l'a sourcé.

Autorisations rencontrées aujourd'hui entre R+ et D+, et décision :
- joindre le contrat signé, la copie du titre de séjour, l'ordre de
  mission (creer DOCUMENT, sans périmètre) : GARDÉES, elles ne bloquent
  pas ;
- passer le candidat en Propal puis en RH+ (modifier CANDIDAT, candidat
  dans le périmètre) : RETIRÉES DANS L'ÉCRAN DÉMARRAGE SEULEMENT — le
  droit vient de porter la mission de ce candidat ; hors démarrage, la
  règle actuelle reste ;
- D+ de la mission (modifier MISSION, la mission appartient au porteur
  du besoin) : GARDÉ ;
- candidat → consultant, compte → client : internes au D+, inchangés ;
- voir la fiche du candidat (vivier, puis périmètre de la mission) :
  GARDÉ ; vérifier que le BM qui suit le candidat le voit toujours après
  le D+ ;
- saisir le salaire du consultant (voir les salaires + périmètre,
  règle 19) : GARDÉ, ce n'est pas une condition du D+.

1. Service src/lib/services/demarrage.ts, demarrer(missionId, entree,
   contexte). Il vérifie TOUT sans écrire et liste tous les manques d'un
   coup, puis range les fichiers, puis UNE transaction : documents,
   Propal si besoin, RH+ (rhPlusLe), mission EN_COURS, recalcul du
   besoin, candidat → consultant, compte → client, alertes de fin,
   journal fiche par fiche. En cas d'échec, retirer les fichiers rangés.
   Extraire de changerEtapeCandidat la vérification de passage (motif
   preparer…) pour qu'elle ne soit écrite qu'une fois.
2. Droits : exigerDroitSurFiche modifier MISSION + la permission de
   placement. Une habilitation sans droits de placement reste bloquée.
   Le mode « voir comme » n'écrit rien (exigerEcriture).
3. Propal dans l'écran : oui si le candidat n'y est pas encore — statut
   proposé et montant exigés — mais JAMAIS d'entretien sauté : sans le
   « go » au dernier EC, l'écran dit ce qui manque.
4. Ce qui est exigé : contrat signé (ou, pour freelance / portage, le
   contrat sans RH+ — remunerationDe), ordre de mission, date de
   démarrage réelle, candidat « en process ». La COPIE DU TITRE DE
   SÉJOUR n'est exigée QUE si l'autorisation de travail du candidat le
   demande (règle actuelle de manquesPourEtape) — test : jamais exigée
   par défaut. L'OPPOSITION AU DÉMARCHAGE NE BLOQUE PAS le démarrage (le
   candidat a signé) et n'apparaît pas dans la liste des manques.
5. Écran : un panneau (pas de nouvelle page, règle 34), ouvert depuis la
   fiche mission, la checklist D+ de Ma journée et la colonne D+ du
   tableau des besoins. Le service entre au catalogue d'API (il reçoit
   un Contexte).
6. Le démarrage ne change JAMAIS le porteur du candidat.
7. ACCORD SEULEMENT EN CAS DE CONFLIT. Conflit = le candidat a, sur un
   AUTRE besoin, un positionnement RT ou R+ actif, ou une AUTRE mission
   à démarrer ou en cours. Un simple CV envoyé ailleurs n'est PAS un
   conflit. Sans conflit : aucune demande. Avec conflit : table
   accords_demarrage (une demande et sa décision sont une seule ligne,
   journalisée, rien ne se supprime) ; le D+ est refusé tant qu'elle
   n'est pas accordée. Qui accorde : le BM qui suit le candidat ou toute
   personne au-dessus de lui dans la pyramide ; s'il est désactivé, le
   suivant actif. Un refus exige un motif.
8. Le BM qui suit le candidat est prévenu dans Ma journée : « X démarre
   chez Y, passé par Z », calculé à l'affichage (règle 20) sur les
   missions démarrées depuis 7 jours dont le candidat est à lui et la
   mission à un autre. Rien n'est stocké.

CRÉDIT — RIEN NE CHANGE. Le R+ reste à la personne qui porte le
POSITIONNEMENT (comme aujourd'hui, indicateurs.ts) ; ne mesure pas, ne
bascule rien. Le D+ va au porteur de la mission (porteur du besoin). Le
sourcing et le RH+ restent au porteur du candidat, garanti par le
point 6. Fige les chiffres de la grille, des points hebdo et des
challenges (base de démo) AVANT de toucher au code, compare APRÈS : ils
doivent être identiques.

Tests : un BM fait le démarrage complet avec le candidat d'un autre BM
sans demande d'accès ; le crédit va à chacun comme décrit ; un RT ou un
R+ actif ailleurs déclenche la demande d'accord et bloque le D+ jusqu'à
l'accord, un simple CV envoyé ailleurs non ; le titre de séjour n'est
pas exigé par défaut ; l'opposition au démarchage ne bloque pas ; une
habilitation sans placement est refusée ; « voir comme » n'écrit rien ;
une panne au milieu ne laisse ni RH+ seul ni fichier orphelin. Puis
vérifie chaque écran dans le navigateur et termine par /fin-de-lot.
```

---

## Lot 3b · Mise en ligne (payant, quand je le décide)

```
Lot 3b — Mise en ligne. Lis docs/VISION.md (sections 5 bis et 6) et
docs/EXPLOITATION.md. Ne crée aucune ressource avant que j'aie validé ton
plan et le coût mensuel estimé.

Déroule la checklist « Le jour J » de docs/VISION.md : abonnement et alerte
de budget, déploiement des fichiers Bicep, Easy Auth, autorisation des
utilisateurs, secrets dans Key Vault, activation des adaptateurs en ligne
(SharePoint, identité managée), déploiement automatique depuis GitHub,
vérification sur test, mise en production, import des vrais fichiers
FullEnrich, test de restauration d'une sauvegarde.

Pour chaque étape que je dois faire moi-même dans le portail Azure ou
Microsoft 365, guide-moi clic par clic. Aucun changement de code métier
n'est attendu : si tu en as besoin, arrête-toi et explique pourquoi.
```

---

## À tout moment · Renommer avec mon jargon

```
Renomme dans l'interface : « <ancien libellé> » → « <nouveau libellé> »
(et ainsi de suite). Ne change que les libellés dans src/lib/referentiels.ts
ou entite.ts, jamais les valeurs stockées en base. Vérifie qu'aucun texte
d'écran, infobulle ou test ne garde l'ancien nom.
```

Exemple : « Proposition envoyée » → « Profil envoyé », « Ouvert » → « Besoin
remonté ».
