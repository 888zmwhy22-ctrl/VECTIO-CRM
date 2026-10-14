# VECTIO CRM

CRM interne du groupe VECTIO (VECTIO MISTRAL et VECTIO CONSULTING).

- **Lot 1 — socle prospection** : comptes, contacts, organigrammes, besoins,
  suivi d'activité, listes et import de fichiers Excel.
- **Lot 2 — fondations** : couche de services, archivage au lieu de la
  suppression, journal des modifications, utilisateur courant, entité
  porteuse, tests automatisés.

La feuille de route complète est dans `docs/VISION.md`.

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
| **Archivage** | Rien ne se supprime : fiches archivées, filtre « Archives », restauration en un clic. |
| **Journal des modifications** | Qui a créé, modifié, archivé, restauré quoi, et quand, avec avant / après — en bas de chaque fiche. |
| **Multi-société** | Chaque besoin appartient à une entité ; listes et tableau de bord suivent l'entité active, ou le groupe. |

### Volontairement absent pour l'instant

Authentification (lot 3 : en attendant, chacun se déclare dans le menu « Vous
êtes »), consultants, CRA (Payfit), facturation (Qonto). Les rubriques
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
| `npm run test:couverture` | Idem, avec la part du code de `src/lib` exécutée par les tests. |
| `npm run test:import` | Test de bout en bout du moteur d'import (9 contrôles). |
| `npm run db:migrate` | Applique les changements de `schema.prisma` à la base. |
| `npm run db:seed` | (Re)charge le jeu de démonstration. |
| `npm run db:studio` | Ouvre une interface web pour inspecter la base. |
| `npm run db:vider` | **Vide toutes les données**, archives comprises (confirmation demandée), structure conservée. Seul moyen de supprimer une donnée métier. |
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

### Rien ne se supprime : l'archivage

Comptes, contacts, besoins, échanges et tâches ne sont jamais supprimés par
l'application. « Archiver » retire une fiche de toutes les vues courantes
(listes, compteurs, menus déroulants, tableau de bord) sans rien effacer :

- chaque liste propose un filtre **Archives** (« Archivés seulement », « Actifs
  et archivés ») ;
- une fiche archivée affiche qui l'a archivée et quand, est en **lecture
  seule**, et se **restaure** d'un clic ;
- sur une fiche, les échanges et tâches archivés réapparaissent avec le lien
  « Afficher les archives » ;
- on ne rattache rien de nouveau à une fiche archivée (un besoin chez une
  entreprise archivée, par exemple) ;
- archiver une entreprise n'archive ni ses contacts, ni ses besoins : chacun
  garde sa vie propre ;
- un import qui retrouve une fiche archivée la restaure (sauf un contact opposé
  au démarchage), et le signale en fin d'import.

La base elle-même refuse de supprimer une fiche qui porte un historique
(relations en `Restrict`). Seul `npm run db:vider` supprime, à la main.

### Le journal des modifications

Chaque création, modification, archivage et restauration d'un compte, d'un
contact, d'un besoin, d'un échange ou d'une tâche est consigné : qui, quand,
par quel canal (interface, import, et demain API ou assistant IA), et pour une
modification l'ancienne et la nouvelle valeur de chaque champ. Le journal
s'affiche en bas des fiches compte, contact et besoin.

- Il est écrit par la couche de services, dans la même transaction que la
  modification : une écriture ne peut pas réussir sans sa trace.
- Une ligne par champ modifié, regroupées par événement : on peut répondre en
  une requête à « qui a changé le TJM de ce besoin, et quand ? ».
- Les changements automatiques sont tracés aussi : le passage d'un contact en
  « Contacté » après un appel, les compléments et restaurations d'un import.
- Les textes longs (notes, comptes rendus) sont tronqués à 500 caractères.
- Les noms des fiches liées (entreprise, manager…) sont affichés avec leur nom
  actuel, résolu à la lecture.
- Le jeu de démonstration, écrit directement en base, n'a pas d'historique :
  ses fiches affichent un journal vide jusqu'à leur première modification.

Non journalisé pour l'instant : l'ajout ou le retrait d'un contact dans une
liste de prospection, et les listes elles-mêmes.

### L'utilisateur courant (en attendant la connexion)

En bas de la navigation, un menu « Vous êtes » permet à chacun d'indiquer qui
il est. Ce choix est mémorisé dans un cookie et sert :

- d'auteur au journal des modifications ;
- de propriétaire par défaut à tout compte, contact ou besoin créé, d'auteur à
  tout échange consigné, d'assigné à toute tâche, de créateur aux listes, et
  de responsable aux imports. Choisir explicitement quelqu'un d'autre dans un
  formulaire reste possible ; laisser vide signifie « moi ».

⚠️ **Ce n'est pas une authentification** : rien n'empêche de se déclarer
comme un collègue, et le journal ne vaut donc pas preuve avant le lot 3. Un
utilisateur désactivé ne peut plus être choisi, et un cookie qui le désigne
encore retombe sur le premier administrateur actif.

Au lot 3, la connexion Microsoft Entra ID remplacera ce menu. Seul
`src/lib/utilisateur-courant.ts` changera : le reste de l'application reçoit
l'utilisateur sans savoir d'où il vient.

### L'entité porteuse et la portée

Le groupe a deux entités, VECTIO MISTRAL et VECTIO CONSULTING ; le logo de la
navigation bascule de l'une à l'autre (l'« entité active »).

- **Comptes et contacts sont partagés** par le groupe : ils ne changent pas
  avec l'entité.
- **Chaque besoin appartient à une entité** (champ « Entité porteuse »),
  pré-remplie avec l'entité active. Les besoins existants avant cette
  fonctionnalité ont été rattachés à VECTIO MISTRAL : à corriger si besoin.
- **Le pipeline des besoins, l'écran « À faire » et le tableau de bord**
  montrent l'entité active. Le menu « Portée » (ou `?portee=groupe` dans
  l'adresse) élargit au groupe entier ou bascule sur l'autre entité.
- **Une tâche** suit l'entité de son besoin. Une tâche rattachée seulement à
  un compte ou à un contact est de niveau groupe : elle reste visible quelle
  que soit l'entité, pour qu'aucune relance ne se perde.
- Sur une fiche entreprise, chaque besoin affiche son entité : une même
  entreprise peut être cliente des deux.

### Les tests

`npm test` lance environ 110 tests, contre une base SQLite jetable recréée à
chaque lancement (`.test/`), migrations comprises — jamais contre `dev.db`.

| Fichier | Ce qu'il garantit |
|---|---|
| `tests/architecture.test.ts` | Les règles 7, 8 et 9 d'AGENTS.md : aucune écriture hors des services, aucune suppression de donnée métier, aucun champ oublié par le journal. |
| `tests/services/archivage.test.ts` | Archiver, restaurer, lecture seule, rattachements, protection de la base. |
| `tests/services/journal.test.ts` | Ce qui est consigné, et qu'une écriture sans trace est impossible. |
| `tests/services/utilisateurs.test.ts` | Qui est l'utilisateur courant ; propriétaire et auteur de chaque création. |
| `tests/services/entite.test.ts` | Entité porteuse et filtrage par portée. |
| `tests/services/imports.test.ts`, `import-rgpd.test.ts` | Cycle de vie d'un import ; règles RGPD et non-écrasement. |
| Les autres fichiers de `tests/services/` | Validations et garde-fous de chaque service. |

Les entrées des tests sont minimales, comme le seront les appels de l'API :
un champ facultatif absent doit être accepté. La couverture des services
dépasse 90 % des lignes (`npm run test:couverture`).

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
  Un import qui a déjà créé des contacts ne peut plus être annulé : sa trace
  documente leur provenance.
- **Archivage plutôt que suppression** — un contact archivé est exclu des
  listes et du démarchage, mais sa fiche, et la preuve de son opposition
  éventuelle, sont conservées. Un import ne réactive jamais un contact archivé
  ET opposé.
- **Journal des modifications** — il trace aussi la pose et la levée d'une
  opposition, avec leur date. ⚠️ Il contient des données personnelles (un
  ancien email, par exemple) : la future purge RGPD des prospects inactifs
  devra anonymiser aussi les lignes de journal du contact purgé.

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
