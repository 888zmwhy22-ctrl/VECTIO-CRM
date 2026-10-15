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
Lot 7 — Pilotage financier. Lis docs/VISION.md (principe 9 : on ne tient pas
la comptabilité) et AGENTS.md. Ne code rien avant que j'aie validé ton plan.
Commence par me proposer l'outil de facturation / comptabilité à connecter
(Qonto, Pennylane ou autre), avec son API, et ce qu'il couvre pour la
facturation électronique obligatoire.

Objectifs :
1. CRA mensuel par mission : saisie simple (jours travaillés), validation
   par le BM, export PDF signé par le client si besoin.
2. Préparation des factures à partir des CRA validés (mission × jours × TJM),
   envoyée à l'outil de facturation via son API. Le CRM ne génère pas la
   facture légale.
3. Retour du statut de paiement depuis l'outil (émise, payée, en retard) ;
   alertes de relance sur les retards.
4. Pilotage : CA facturé et prévisionnel sur 3, 6, 12 mois (missions en cours
   et pipeline pondéré), marge réelle vs prévue, encours clients, DSO, par
   entité, BM et client — sur un seul écran.
5. Exports comptables simples (CSV) pour l'expert-comptable.

Tout se teste avec le mode bac à sable (sandbox) de l'outil choisi :
aucune vraie facture émise avant la mise en ligne.

Tests sur les calculs de CA, de marge et de prévisionnel.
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
