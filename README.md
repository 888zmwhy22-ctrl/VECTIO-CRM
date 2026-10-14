# VECTIO CRM

CRM interne de VECTIO. **Lot 1 — socle prospection** : comptes, contacts,
organigrammes, listes et import de fichiers Excel.

---

## Démarrage rapide

```bash
npm install
npm run db:migrate
npm run db:seed
npm run dev
```

L'application est alors disponible sur <http://localhost:3000>.

> Le jeu de démonstration (`db:seed`) crée 6 entreprises et 10 contacts fictifs
> pour que l'application soit explorable immédiatement. Pour repartir d'une base
> vide, voir « Repartir de zéro » plus bas.

---

## Ce que fait l'application

| Fonction | Détail |
|---|---|
| **Comptes** | Entreprises prospects, clients et partenaires. Hiérarchie maison-mère → filiales. |
| **Contacts** | Personnes rattachées à un compte. Hiérarchie « reporte à » pour cartographier la ligne de décision. |
| **Besoins** | Recherches de profils exprimées par les clients, en vue pipeline (Ouvert → Qualifié → Proposition → Gagné). TJM, séniorité, durée, télétravail. |
| **Suivi d'activité** | Journal des appels, emails, messages LinkedIn, rendez-vous — sur une fiche contact, compte ou besoin. |
| **À faire** | Tâches et relances, groupées par urgence (en retard / aujourd'hui / à venir). Se cochent en un clic. |
| **Import Excel/CSV** | Détection automatique des colonnes Evaboot / FullEnrich / Sales Navigator, aperçu avant écriture, dédoublonnage. |
| **Listes** | Regroupements de contacts par campagne ou par cible. |
| **Double thème** | VECTIO MISTRAL (bleu) et VECTIO CONSULTING (vert) : un clic sur le logo bascule. |
| **Recherche & filtres** | Stockés dans l'URL : toute vue filtrée est partageable par simple copier-coller du lien. |
| **RGPD** | Source et date de collecte sur chaque contact, opposition au démarchage bloquante. |

### Volontairement absent pour l'instant

Authentification, consultants, CRA (Payfit), facturation (Qonto). Les rubriques
correspondantes sont visibles en grisé dans la navigation.

---

## Commandes

| Commande | Rôle |
|---|---|
| `npm run dev` | Serveur de développement, rechargement à chaque sauvegarde. |
| `npm run build` | Build de production. |
| `npm run start` | Sert le build de production. |
| `npm run typecheck` | Vérifie les types TypeScript sans compiler. |
| `npm run lint` | Analyse statique du code. |
| `npm test` | Tests Vitest de la couche de services, sur une base de test jetable. |
| `npm run test:watch` | Idem, relancés à chaque sauvegarde. |
| `npm run test:import` | Test de bout en bout du moteur d'import (9 contrôles). |
| `npm run db:migrate` | Applique les changements de `schema.prisma` à la base. |
| `npm run db:seed` | (Re)charge le jeu de démonstration. |
| `npm run db:studio` | Ouvre une interface web pour inspecter la base. |
| `npm run db:vider` | **Vide toutes les données** (confirmation demandée), structure conservée. |
| `npm run db:reset` | **Efface tout**, rejoue les migrations, puis recharge le jeu de démonstration. |

### Passer en conditions réelles

Le jeu de démonstration n'a servi qu'à explorer l'application. Pour démarrer sur
une base vierge avant d'importer vos vrais fichiers :

```bash
npm run db:vider
```

Le script affiche ce qu'il s'apprête à supprimer et exige de taper `SUPPRIMER`
pour confirmer.

---

## Architecture

```
prisma/
  schema.prisma        Modèle de données (la source de vérité)
  seed.ts              Jeu de démonstration
  migrations/          Historique des changements de structure
src/
  app/                 Une page = un dossier (routage par système de fichiers)
    comptes/           Liste, fiche, formulaire, actions serveur
    contacts/          idem
    listes/
    import/            Assistant d'import en 3 étapes
  components/
    layout/            Navigation, en-tête de page
    marque/            Logo VECTIO
    ui/                Briques réutilisables (boutons, champs, tableaux…)
  lib/
    services/          TOUTE la logique métier, un fichier par objet
    actions-serveur.ts Passerelle actions serveur → services
    utilisateur-courant.ts  Qui agit (seul fichier modifié par la connexion, lot 3)
    db.ts              Connexion à la base
    referentiels.ts    Vocabulaire métier (statuts, séniorités…)
    validations.ts     Schémas Zod
    utils.ts           Fonctions utilitaires
    import/            Moteur d'import (dédoublonnage, non-écrasement)
  generated/prisma/    Code généré — ne pas modifier, ne pas versionner
tests/
  services/            Tests Vitest de la couche de services
scripts/
  tester-import.ts     Test du moteur d'import
```

### La couche de services

Une action serveur (ce qu'appelle un formulaire) ne contient aucune règle :
elle lit la saisie, appelle un service de `src/lib/services/`, puis rafraîchit
les écrans. Le service, lui, valide, applique les garde-fous (RGPD, doublons,
organigrammes sans cycle) et écrit en base.

Pourquoi : au lot 6, l'API et le serveur MCP appelleront ces mêmes services.
Une règle codée dans un formulaire ne protégerait que le formulaire. Pour que
cela reste vrai, ESLint refuse qu'un service importe Next.js : un service doit
pouvoir tourner hors de toute page web — dans un test, par exemple.

### Choix techniques

| Brique | Version | Pourquoi |
|---|---|---|
| Next.js | 16.3.8 (figée) | Composants serveur : les requêtes SQL s'écrivent directement dans les pages, sans API REST à maintenir. `eslint-config-next` suit la même version. |
| React | 19.2 | Actions serveur pour les formulaires. |
| Prisma | 7.10.0 (figée) | ORM typé. Version **stable** : `latest` pointait sur une *release candidate* 8.0, écartée volontairement. |
| SQLite | — | Aucun serveur à installer. Conçu pour basculer vers PostgreSQL (voir plus bas). |
| Tailwind CSS | 4 | Charte VECTIO déclarée en jetons dans `src/app/globals.css`. |
| Zod | 4 | Validation des données entrantes, côté serveur. |
| ExcelJS | 4.4 | Lecture `.xlsx` et `.csv`. |
| Vitest | 4.1.11 (figée) | Tests des services contre une vraie base SQLite. La 5.x exige des types Node ≥ 22 ; le projet est en `@types/node` 20. |

---

## Trois principes structurants

**1. Aucune couleur en dur dans les composants.**
Toute la charte vit dans `src/app/globals.css`. Un composant écrit
`bg-surface`, jamais `#0c1526`. Faire évoluer la charte ne touche qu'un fichier.

**2. Le vocabulaire métier est centralisé.**
SQLite ne gère pas les `enum`. Les statuts, séniorités et sources sont donc
déclarés dans `src/lib/referentiels.ts`, qui produit à la fois les types
TypeScript, les libellés affichés, les couleurs et les menus déroulants.
Ajouter un statut = ajouter une ligne dans ce fichier.

**3. Toute donnée entrante est revalidée côté serveur.**
La validation du navigateur est une aide à la saisie, pas une sécurité.
`src/lib/validations.ts` revalide systématiquement, que la donnée vienne d'un
formulaire ou d'un fichier Excel.

---

## Règles de dédoublonnage à l'import

C'est le point le plus sensible du lot, puisque vos fichiers Evaboot se
recoupent d'une recherche à l'autre.

| Cas | Règle |
|---|---|
| **Entreprise** | Clé = nom normalisé (sans accent, sans casse). « SOCIÉTÉ Générale » et « Societe Generale » ne font qu'une fiche, y compris entre deux imports distincts. |
| **Contact avec email** | Clé = email. La fiche existante est complétée, jamais dupliquée. |
| **Contact sans email** | Clé de repli = prénom + nom **au sein de la même entreprise**. Jamais appliquée hors d'une entreprise identifiée, pour ne pas fusionner deux homonymes. |
| **Mise à jour** | Non destructive : seuls les champs **actuellement vides** sont complétés. Une note saisie à la main ne peut pas être écrasée par un import. |
| **Opposition RGPD** | Un contact en opposition n'est jamais réactivé ni ajouté à une liste par un import. |

Ces règles sont couvertes par `npm run test:import`.

---

## RGPD

Le CRM stocke des données personnelles de prospects. Trois dispositifs sont
intégrés au modèle et ne doivent pas être retirés :

- **`source` + `dateCollecte`** sur chaque contact — obligation de transparence
  sur l'origine de la donnée (art. 14 RGPD).
- **`optOut`** — opposition au démarchage. Le contact reste visible (pour ne pas
  être réimporté) mais apparaît barré, ses boutons de contact sont désactivés et
  il est exclu de toutes les listes.
- **Historique des imports** — permet de répondre à « d'où vient ce contact ? ».

Les fichiers Excel déposés sont supprimés du disque dès l'import terminé.
La base locale (`prisma/dev.db`) et le dossier `.donnees-import/` sont exclus de
Git : **ils ne doivent jamais être versionnés ni envoyés par email.**

---

## Passer à PostgreSQL

Prévu dès la conception. Le schéma n'utilise que des types supportés par les
deux moteurs (pas d'`enum`, pas de tableaux, pas de `Json` natif).

1. Créer une base PostgreSQL hébergée dans l'UE (Neon, Supabase, OVH…).
2. `prisma/schema.prisma` → `provider = "postgresql"`.
3. `.env` → `DATABASE_URL="postgresql://…"`.
4. `npm install @prisma/adapter-pg` puis, dans `src/lib/db.ts` et
   `prisma/seed.ts`, remplacer `PrismaBetterSqlite3` par `PrismaPg`.
5. Ajouter `mode: "insensitive"` aux clauses `contains` des pages liste
   (`src/app/contacts/page.tsx`, `src/app/comptes/page.tsx`) — PostgreSQL est
   sensible à la casse là où SQLite ne l'est pas. Ces endroits sont signalés par
   un commentaire `NOTE SQLITE → POSTGRESQL`.
6. `npm run db:migrate`.

Aucune autre ligne de code applicatif n'est à modifier.

---

## À propos de `npm audit`

État au 14/10/2026 : `npm audit` remonte **11 vulnérabilités (9 hautes,
2 moyennes), aucune critique**. Aucune n'est exposée en production : elles se
répartissent en trois chaînes, dont deux ne sont jamais déployées.

| Paquet | Gravité | Origine | Analyse |
|---|---|---|---|
| `braces`, `micromatch`, `fast-glob`, `@next/eslint-plugin-next`, `eslint-config-next` (×5, une seule faille) | haute | `eslint-config-next` (ESLint) | Dépendance de **développement**, jamais déployée. La faille (déni de service par motifs `{…}` imbriqués) exige un motif de recherche malveillant ; ici les motifs viennent de notre propre configuration ESLint. Aucune version de `braces` ne la corrige encore. |
| `deepmerge-ts`, `@prisma/config`, `prisma` | haute | `prisma` (CLI) | Dépendance de développement, jamais déployée. La faille exige de fusionner des objets qui se référencent eux-mêmes ; la CLI ne fusionne que notre `prisma.config.ts`. |
| `mysql2` (2 failles) | haute / moyenne | `prisma` (CLI) | Dépendance de développement, et le pilote MySQL n'est jamais chargé (SQLite aujourd'hui, PostgreSQL demain). |
| `uuid`, `exceljs` | moyenne | `exceljs` | **Seule chaîne déployée.** La faille exige de passer un paramètre `buf` à uuid v3/v5/v6 ; ExcelJS utilise v4 sans ce paramètre. |

**Ce que propose `npm audit fix --force`, et pourquoi on le refuse.** Ses
« correctifs » sont tous des **retours en arrière** de version majeure :
`eslint-config-next` 14, `prisma` 6.19, `exceljs` 3.4. Ils casseraient
respectivement le lint, toute la couche base de données, et la lecture des
fichiers Excel — la fonction la plus critique de l'application. Prisma n'a
publié aucune 7.x après la 7.10.0 : la version reste figée (règle 6
d'`AGENTS.md`). À réévaluer à chaque nouvelle version de Prisma 7, d'ExcelJS
ou de `braces`.

### Corrigé le 14/10/2026 : `next` 16.3.5 → 16.3.8

L'audit remontait alors 13 vulnérabilités, dont une **critique** sur `next`.
La plus petite version corrective, 16.3.8, est une version de correctifs
sans changement fonctionnel (notes de version 16.3.6 à 16.3.8). Elle corrige
tous les avis `next` d'un coup ; `eslint-config-next` a été aligné sur elle.
Avant même la montée de version, le projet n'était exposé qu'à très peu
d'entre eux :

| Avis | Gravité | Exposition du projet avant correctif |
|---|---|---|
| RCE dans `ImageResponse` de `next/og` | critique | Aucune : `next/og` n'est utilisé nulle part. |
| SSRF dans l'optimisation d'images | haute | Aucune : aucun `images.remotePatterns` ; `next/image` ne sert que les PNG du logo, locaux. |
| Fuite du Draft Mode via `use cache` | moyenne | Aucune : ni `use cache`, ni Cache Components, ni Draft Mode. |
| Empoisonnement du cache SSG / ISR (×2) | moyenne | Aucune : toutes les pages sont dynamiques (`force-dynamic`), pas de Pages Router ni de *catch-all* racine. |
| Routes d'images de métadonnées et `dynamicParams` | moyenne | Aucune : pas de route `opengraph-image` ni `twitter-image`. |
| Point d'accès MCP du serveur de développement | basse | **Réelle, en local seulement** : un site malveillant ouvert pendant `npm run dev` pouvait lire des informations du projet. Jamais en production. |

Dans la même opération, `sharp` (dépendance de `next` pour l'optimisation
d'images) est passé de 0.35.4 à 0.35.5 : la faille de sa bibliothèque SVG
`librsvg` ne concernait que le décodage d'images SVG, que le projet ne fait
pas — le logo est en PNG.

**Règle** : `next` et `eslint-config-next` restent épinglés à la même version
exacte, et montent ensemble.

---

## Sécurité : scripts d'installation

npm bloque par défaut les scripts d'installation des paquets. Cinq d'entre eux
sont explicitement autorisés dans la section `allowScripts` de `package.json`
(`better-sqlite3`, `prisma`, `@prisma/engines`, `esbuild`, `unrs-resolver`) :
tous compilent ou téléchargent un binaire natif indispensable. Toute nouvelle
demande d'autorisation doit être examinée avant d'être accordée.
