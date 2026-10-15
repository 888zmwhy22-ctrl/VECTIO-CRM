# VECTIO CRM — Vision produit

> À lire avant chaque lot. Ce document fixe la cible ; `AGENTS.md` fixe les
> règles de code. En cas de doute sur un choix fonctionnel, c'est ce document
> qui tranche.

## 1. La cible

VECTIO CRM devient **l'outil unique du groupe VECTIO** (VECTIO MISTRAL et
VECTIO CONSULTING) : prospection, besoins clients, recrutement, missions,
pilotage financier et tableaux de bord.

**Un outil pour les business managers, fait par des business managers.**
Il doit être plus rapide à utiliser qu'un fichier Excel, sinon il ne sera pas
utilisé.

## 2. Principes non négociables

1. **Chaque saisie doit rapporter plus qu'elle ne coûte.** Créer un besoin en
   30 secondes (trois champs obligatoires), le reste se complète plus tard ou
   automatiquement.
2. **Zéro double saisie.** Une information entre une seule fois (formulaire,
   import, compte-rendu de réunion, email) et se propage partout.
3. **Une prochaine action datée** sur tout besoin, compte actif ou candidat en
   cours. C'est ce qui rend le pilotage possible.
4. **Un écran d'accueil par rôle** : le BM voit ses actions du jour et ses
   positionnements ; le dirigeant voit le tableau de bord du groupe. Les
   tableaux de bord tiennent sur **un seul écran**.
5. **Rien ne se perd.** Pas de suppression définitive des données métier :
   archivage + journal des modifications (traçabilité ISO 9001).
6. **Données propres par construction** : dédoublonnage fait par l'outil,
   jamais par l'utilisateur (« ce candidat a déjà été contacté le 12/09 par X »).
7. **Multi-société** : chaque besoin, mission et facture appartient à une
   entité (mistral | consulting). Comptes, contacts et candidats sont partagés.
8. **Prêt pour l'IA** : toute la logique métier vit dans `src/lib/services/`.
   L'interface, l'API et le serveur MCP appellent les mêmes services, avec les
   mêmes validations et le même journal.
9. **On ne code pas ce qui existe déjà bien** : la comptabilité et l'émission
   des factures électroniques passent par un outil agréé (Qonto, Pennylane…),
   connecté au CRM. Le CRM pilote, il ne tient pas la comptabilité.
10. **Local d'abord, payer ensuite.** Tout se développe et se teste sur le
    poste (PostgreSQL en Docker, mêmes réglages qu'en ligne). Aucune ressource
    payante n'est créée sans accord explicite. Le code ne doit jamais savoir
    s'il tourne en local ou sur Azure, sauf à un seul endroit par sujet
    (connexion, stockage des documents, secrets) : le jour de la mise en
    ligne, on change la configuration, pas le code.
11. **Le vocabulaire appartient au métier.** Les noms des statuts, étapes et
    objets affichés à l'écran vivent dans `src/lib/referentiels.ts` (et
    `entite.ts`). Renommer une étape = changer son `libelle`, jamais sa
    `valeur` stockée en base : aucune migration, aucune donnée touchée.

## 3. Glossaire métier

| Terme | Définition |
|---|---|
| **Compte** | Une entreprise : prospect, client, partenaire. Hiérarchie groupe → filiales. |
| **Contact** | Une personne chez un compte. Hiérarchie « reporte à ». |
| **Besoin** | Une recherche de profil exprimée par un client (« 2 Data Engineers senior »). Objet central de la vente. |
| **Candidat** | Une personne sourcée pour un ou plusieurs besoins. Devient **consultant** quand elle est en mission. |
| **Positionnement** | Le lien entre un besoin et un candidat : proposé, présenté au client, entretien, retenu, refusé. |
| **Mission** | Un consultant placé chez un client : TJM vendu, coût journalier, dates, entité porteuse. Source de la marge. |
| **Marge** | TJM vendu − coût journalier complet du consultant. |
| **Intercontrat** | Consultant salarié sans mission. |
| **CRA** | Compte rendu d'activité : jours travaillés par mission et par mois. Base de la facturation. |
| **Activité** | Une interaction passée (appel, email, RDV). Ne se « termine » pas. |
| **Tâche** | Une action à faire, avec une échéance. |

Chaîne de valeur : **Compte → Besoin → Positionnement → Mission → CRA → Facture.**

## 4. Indicateurs visés

- **BM** : actions du jour, besoins actifs, positionnements en cours, taux de
  transformation positionnement → mission.
- **Dirigeant** : CA et marge par entité / BM / client, missions en cours,
  fins de mission à 30/60/90 jours, taux d'intercontrat, pipeline pondéré,
  CA prévisionnel.
- **Recrutement** : candidats sourcés, présentés, retenus ; délai moyen de
  staffing d'un besoin.

## 5. Feuille de route

Tout est développé **en local et gratuitement** jusqu'au lot 3b, qui est la
seule étape payante : on la déclenche quand l'outil est prêt.

| Lot | Contenu | Où | État |
|---|---|---|---|
| 1 · Socle prospection | Comptes, contacts, besoins, activités, tâches, listes, import Excel | Local | Fait |
| 2 · Fondations | Couche de services, archivage, journal des modifications, entité porteuse, utilisateur courant, tests | Local | Fait |
| 3a · Prêt pour la mise en ligne | PostgreSQL en Docker, infrastructure Azure décrite (Bicep) mais non déployée, connexion simulée au format Easy Auth, rôles et droits, protections des commandes destructrices | Local | Fait |
| 4 · Recrutement | Candidats, positionnements, alertes « déjà contacté », documents (stockage local en dev, SharePoint en ligne), RGPD candidats | Local | À faire |
| 5 · Missions | Missions, marge, alertes de fin, intercontrat, tableau de bord dirigeant | Local | À faire |
| 6 · IA et API | API, serveur MCP, comptes-rendus Teams, Outlook, Radar → comptes | Local + tenant Microsoft (gratuit) | À faire |
| 7 · Pilotage financier | CRA, CA prévisionnel, connexion à l'outil de facturation (mode bac à sable) | Local | À faire |
| 3b · Mise en ligne | Création des ressources Azure, vraie connexion Microsoft, déploiement automatique, sauvegardes, import des vrais fichiers | Azure (payant) | Quand je le décide |

Les lots 4 à 7 peuvent être faits dans l'ordre voulu après le 3a ; le 3b peut
être déclenché à n'importe quel moment après le 3a.

### Ce qui se teste en local, et comment

| Sujet | En local | En ligne (3b) |
|---|---|---|
| Base de données | PostgreSQL en Docker | Azure Database for PostgreSQL |
| Connexion | Menu « Vous êtes » qui fabrique la même identité qu'Easy Auth (en-tête `X-MS-CLIENT-PRINCIPAL`) | Easy Auth + Microsoft Entra ID |
| Documents (CV, DC, OM) | Dossier local `.documents/` derrière une interface de stockage unique | SharePoint via Microsoft Graph |
| Secrets | Fichier `.env` (jamais versionné) | Azure Key Vault |
| Teams / Outlook / SharePoint | Enregistrement d'application gratuit dans notre tenant Microsoft 365 | Même enregistrement, identité managée |
| Facturation | Mode bac à sable de l'outil choisi | Compte réel |
| Erreurs | Console | Application Insights |

## 5 bis. Le jour J (lot 3b)

Checklist que `docs/EXPLOITATION.md` doit détailler pas à pas :

1. Créer l'abonnement Azure et l'alerte de budget.
2. Lancer le déploiement de l'infrastructure (fichiers Bicep déjà prêts).
3. Activer Easy Auth et autoriser les utilisateurs (groupe Entra si licence
   P1, sinon utilisateur par utilisateur).
4. Renseigner les secrets dans Key Vault.
5. Brancher le déploiement automatique depuis GitHub.
6. Déployer sur `test`, vérifier la vraie connexion, importer un fichier Excel
   de contrôle.
7. Déployer sur `prod`, importer les vrais fichiers FullEnrich, du plus ancien
   au plus récent.
8. Tester une restauration de sauvegarde.

## 6. Hébergement cible (lot 3b)

- **Azure, région France Central** : application (App Service ou Container
  Apps), base **Azure Database for PostgreSQL**, secrets dans **Key Vault**.
- **Connexion Microsoft Entra ID** : les comptes M365 existants, avec MFA.
- **Nom de domaine** dédié en HTTPS (ex. `crm.vectio.fr`).
- **Deux environnements** : `prod` et `test`. Claude Code ne touche jamais la
  production directement.
- **Déploiement automatique** depuis GitHub (GitHub Actions) après tests.
- **Sauvegardes** automatiques de la base, avec un test de restauration documenté.
- **Suivi des erreurs** (Application Insights).
- **SharePoint** sert aux **documents** (CV, dossiers de compétences, ordres de
  mission, contrats), via Microsoft Graph. **Jamais à la base de données.**

## 7. RGPD

- Registre des traitements : prospection et recrutement.
- Durées de conservation avec purge ou anonymisation automatique (repères CNIL
  à valider : prospects 3 ans après le dernier contact, candidats non retenus
  2 ans).
- Source, date de collecte et opposition conservées sur chaque personne.
- Données hébergées dans l'UE ; DPA signé avec l'hébergeur.
