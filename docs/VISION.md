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

| Lot | Contenu | État |
|---|---|---|
| 1 · Socle prospection | Comptes, contacts, besoins, activités, tâches, listes, import Excel | Fait |
| 2 · Fondations | Couche de services, archivage, journal des modifications, entité porteuse, utilisateur courant, tests | À faire |
| 3 · Mise en ligne | Azure France Central, PostgreSQL, connexion Microsoft Entra ID, rôles, environnements prod/test, sauvegardes, déploiement automatique | À faire |
| 4 · Recrutement | Candidats, positionnements, alertes « déjà contacté », documents dans SharePoint, RGPD candidats | À faire |
| 5 · Missions | Missions, marge, alertes de fin, intercontrat, tableau de bord dirigeant | À faire |
| 6 · IA et API | API, serveur MCP, comptes-rendus Teams → activité + prochaine action, Outlook, Radar → comptes | À faire |
| 7 · Pilotage financier | CRA, CA prévisionnel, connexion à l'outil de facturation / comptabilité | À faire |

## 6. Hébergement cible (lot 3)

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
