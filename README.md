# VECTIO CRM

CRM interne du groupe VECTIO (VECTIO MISTRAL et VECTIO CONSULTING).

- **Lot 1 — socle prospection** : comptes, contacts, organigrammes, besoins,
  suivi d'activité, listes et import de fichiers Excel.
- **Lot 2 — fondations** : couche de services, archivage au lieu de la
  suppression, journal des modifications, utilisateur courant, entité
  porteuse, tests automatisés.
- **Lot 3a — prêt pour la mise en ligne** : PostgreSQL (Docker en local),
  connexion au format Microsoft Entra ID simulée en local, rôles et droits
  appliqués dans les services, écran d'administration, infrastructure Azure
  décrite en Bicep mais **non déployée**, en-têtes de sécurité.
  L'hébergement, lui, est le lot 3b : voir `docs/EXPLOITATION.md`.

La feuille de route complète est dans `docs/VISION.md`.

---

## Démarrage rapide

```bash
npm install
```

Puis créez le `.env` — sur Mac, ou dans Git Bash sous Windows :

```bash
cp .env.example .env
```

ou dans PowerShell, sous Windows :

```powershell
Copy-Item .env.example .env
```

```bash
npm run db:local
npm run db:migrate
npm run db:seed
npm run dev
```

> **Node 24** (depuis le 03/12/2026), comme l'intégration continue et Azure : la version est écrite
> dans `.nvmrc` et dans `engines`. Un gestionnaire de versions la lit tout
> seul — `fnm use` ou `nvm use` dans le dossier. Sur une version plus récente,
> rien n'échoue d'emblée : c'est précisément ce qui rend l'écart difficile à
> voir, et c'est pourquoi la ligne est là.
>
> **npm 11.21.2**, pas forcément celui que Node 24 apporte : écrit dans
> `packageManager` et `engines`. Une fois Node 24 actif, une seule fois par
> poste : `npm install -g npm@11.21.2`. Un npm 10 (celui de Node 22) ignore
> `allowScripts` (voir *Sécurité : scripts d'installation*) et réécrit
> `package-lock.json` à chaque installation : le verrou changerait de forme
> d'un poste à l'autre.
>
> `npm run db:migrate` **génère aussi le client Prisma** (`src/generated/`,
> exclu de Git). Prisma 7 ne le fait plus pendant la migration, et un dépôt
> fraîchement cloné échouait sans lui dès `db:seed`. Il n'est pas généré par
> un `postinstall` : la configuration Prisma exige `DATABASE_URL`, que le
> `.env` n'apporte pas encore au moment du premier `npm install`.
>
> `npm run db:local` démarre la base PostgreSQL de développement dans Docker
> (Docker Desktop doit être installé et lancé). Rien à installer d'autre : la
> version, le mot de passe et les deux bases — développement et test — sont
> décrits dans `docker-compose.yml`.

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
| **Import Excel/CSV** | Détection automatique des colonnes Evaboot / FullEnrich / Sales Navigator, aperçu avant écriture, dédoublonnage. Les panels de prospection : code de suivi « S » et couleur des lignes, initiales des BM mémorisées, société choisie, compte rendu chiffré. |
| **Listes** | Regroupements de contacts par campagne ou par cible. |
| **Thèmes** | Clair (défaut), sombre ou comme l'ordinateur, dans Mon profil ; accent bleu VECTIO MISTRAL ou vert VECTIO CONSULTING selon la société de rattachement (au Groupe, un clic sur le logo bascule). |
| **Recherche & filtres** | Stockés dans l'URL : toute vue filtrée est partageable par simple copier-coller du lien. |
| **RGPD** | Source et date de collecte sur chaque contact, opposition au démarchage bloquante. |
| **Archivage** | Rien ne se supprime : fiches archivées, filtre « Archives », restauration en un clic. |
| **Journal des modifications** | Qui a créé, modifié, archivé, restauré quoi, et quand, avec avant / après — en bas de chaque fiche. |
| **Multi-société** | Les sociétés du groupe sont des données ; chacun voit les affaires de ses sociétés, et un compte d'une autre société s'ouvre par un accès partagé, sans ses chiffres (règle 32). |
| **Connexion Microsoft** | Entra ID avec MFA en ligne ; en local, la même identité fabriquée par l'écran `/connexion`. Depuis le lot 8, aucune fiche ne se crée toute seule : l'accès se donne sur invitation. |
| **Habilitations et accès** | Les droits sont des données : le propriétaire du CRM compose ses habilitations depuis un écran, sans livraison. L'accès se donne sur invitation, et se vérifie dans la couche de services. |
| **Candidats** | Le vivier : profil, conditions (disponibilité, autorisation de travail en France, prétention selon le statut salarié / freelance, leviers, mobilité), source et RGPD. Alerte « déjà contacté le … par … » dès la saisie. |
| **Processus de recrutement** | Sourcing / Préqual → EC1 → EC2 (→ EC3) → Propal → RH+, avec les règles de passage de `docs/VISION.md` § 3 bis appliquées par le service, qui dit ce qui manque. Entretiens avec intervieweur, compte rendu et avis go / no go. Vue pipeline. |
| **Positionnements** | Un candidat présenté sur un besoin : RT, puis R+ (TJM vendu, date de démarrage) ou refus motivé. Suggestions de candidats sur chaque besoin, « Mes RT en cours ». |
| **Documents** | CV, dossiers de compétences, contrats, titres de séjour : stockage local en développement, SharePoint en ligne, toujours téléchargés à travers le CRM. |
| **Tableau de bord recrutement** | Entonnoir et taux de passage, motifs de no go, disponibles sous 30 jours, besoins sans candidat, relances, titres de séjour qui expirent. |
| **Conservation RGPD** | Échéances des candidats et des contacts calculées et signalées ; l'administrateur renouvelle (candidats), prolonge avec un motif ou anonymise — jamais automatiquement. |
| **API et assistant IA** | Les mêmes opérations qu'à l'écran, en HTTP et en MCP : un assistant branché sur le CRM agit avec les droits et le périmètre de la personne dont il porte le jeton. |
| **Connexion Microsoft déléguée** | Chacun connecte son propre compte : le CRM ne lit que ce que la personne voit déjà, avec un jeton chiffré qu'elle révoque d'un clic. |
| **Échanges Outlook** | Emails et rendez-vous avec des contacts connus remontés en échanges, sans ressaisie. Un email s'écrit, un rendez-vous se propose : il n'a pas encore eu lieu. |
| **Comptes-rendus Teams** | Une transcription devient un compte rendu, des besoins détectés et des actions — **proposés**, que l'on accepte, corrige ou rejette. La transcription n'est pas conservée. |
| **Radar de prospection** | L'export d'un outil de veille devient des entreprises et des tâches datées, sans doublon même en réimportant la même semaine. |
| **Préparation de rendez-vous** | Une fiche de synthèse sur un client, à la demande : interlocuteurs, besoins, candidats présentés, consultants en poste, derniers échanges, points d'attention. |
| **Garde-fou IA** | Aucun service d'IA n'est autorisé par défaut : le CRM refuse, et rien ne sort. Autorisé, chaque appel laisse une ligne — sans aucun contenu. |
| **CRA et factures lus ailleurs** | Les CRA se saisissent dans Payfit, les factures se font dans Qonto. Le CRM **lit**, rapproche et alerte : aucun connecteur n'expose d'écriture. À défaut d'API, l'export CSV / Excel du mois se dépose, avec la même clé d'idempotence. |
| **Rapprochement financier** | Salarié Payfit ↔ consultant, client Qonto ↔ compte, facture ↔ mission : proposé par SIREN, numéro de TVA, email ou nom, confirmé en un clic, et la décision vaut pour les mois suivants. Ce qui reste orphelin se compte en « Non affecté ». |
| **Cinq contrôles financiers** | CRA du mois manquant, mois travaillé non facturé, écart entre facture et CRA × TJM, facture impayée avec l'âge de la créance, mission sans CRA depuis deux mois. Sur le dernier mois **clos**, calculés à l'affichage, sans aucune tâche créée. |
| **Indicateurs financiers** | CA facturé, réalisé et prévisionnel, marge théorique et réelle, jours produits, taux d'occupation et d'intercontrat, encours, retards et DSO, TJM moyen, durée moyenne, taux de renouvellement — une seule définition, écrite dans `docs/VISION.md` § 4 bis. |
| **Explorateur d'indicateurs** | Vingt indicateurs croisés avec dix dimensions sur la période de son choix, avec comparaison, détail au clic, vues enregistrables partageables par lien et export Excel. |
| **Tableaux de bord financiers** | Trois déclinaisons — direction, agence, ingénieur d'affaires — qui rappellent le même calcul. Ouverts à tout le monde : le périmètre borne ce que chacun voit, le masque garde la marge réelle à la direction. |

### Volontairement absent pour l'instant

L'hébergement en ligne (lot 3b : l'infrastructure est décrite dans `infra/`,
mais aucune ressource Azure n'est créée — en local, l'écran `/connexion`
remplace la connexion Microsoft). Les documents des candidats restent en local
tant que SharePoint n'est pas branché (`docs/EXPLOITATION.md`, étape 7 bis du
jour J).

Depuis le lot 7, le CRA et la facturation ne sont plus absents mais **lus
ailleurs** : le CRM n'en saisit aucun. Tant que `FINANCE_PAIE` et
`FINANCE_FACTURATION` ne sont pas renseignés, la fabrique rend un adaptateur
qui **refuse**, avec un message qui dit quoi renseigner — et non un zéro, parce
que dans un tableau de bord un chiffre d'affaires de zéro euro se croit, là
où une absence de données se corrige.

---

### Le jeu de démonstration

`npm run db:seed` remplit la base de données fictives mais réalistes. Depuis
le lot 5, il reproduit une organisation complète :

```
Louis (administrateur) · Sabine (direction) — aucun responsable, aucune agence
 ├─ Thomas — responsable de l'agence MISTRAL Paris
 │   ├─ Camille, Nour  (ingénieurs d'affaires)
 │   └─ Inès           (recruteuse)
 └─ Sofia  — responsable de l'agence CONSULTING Lyon
     └─ Marc, Elsa     (ingénieurs d'affaires)

Myriam (fonction support) — rattachée à Louis, agence MISTRAL Paris
```

Deux personnes au sommet, et c'est voulu : Louis **administre** l'outil (seul
rôle qui distribue les rôles), Sabine le **dirige**. Sans elle, le rôle
DIRECTION ne serait jamais exercé.

**Ni l'un ni l'autre ne porte de besoin ou de mission.** Ce n'est pas un détail
d'habillage : un besoin porté par quelqu'un sans agence compte dans le total de
son *entité* mais dans *aucune agence*, et la comparaison des agences ne
retomberait plus sur le total du groupe.

Le jeu contient cinq missions — une par statut, réparties sur les deux agences
— trois consultants dont un en intercontrat, des positionnements étalés sur
plusieurs semaines pour que l'entonnoir ait de la matière, et deux alertes de
renouvellement dans « À faire ». Les **candidats**, eux, restent
volontairement en Sourcing et sans CV : c'est en les faisant avancer qu'on
exerce les règles de passage.

Depuis le lot 7, il contient aussi de quoi exercer le pilotage financier : des
CRA mensuels, des coûts employeur, des factures clients, des encaissements et
les règles de rapprochement déjà confirmées, le tout daté par rapport au mois
courant pour que les écrans aient toujours un dernier mois clos à contrôler.

**Ce jeu contient des anomalies, et c'est tout son intérêt.** Un jeu parfait
afficherait cinq écrans verts, et personne ne saurait si les contrôles
fonctionnent. On y trouve donc un CRA saisi mais non validé, un mois travaillé
jamais facturé, une facture échue impayée, un client Qonto et un contrat Payfit
que le CRM ne reconnaît pas — et, délibérément, un écart de facturation
**sous le seuil** : des frais de déplacement gonflent légitimement une facture,
et le contrôle doit se taire. C'est son silence qu'on vérifie.

## Commandes

| Commande | Rôle |
|---|---|
| `npm run dev` | Serveur de développement, rechargement à chaque sauvegarde. |
| `npm run build` | Build de production. |
| `npm run start` | Sert le build de production — en mode `azure` seulement (voir `docs/EXPLOITATION.md`). |
| `npm run typecheck` | Vérifie les types TypeScript sans compiler. |
| `npm run lint` | Analyse statique du code. |
| `npm test` | Tests Vitest de la couche de services, sur une base de test jetable. |
| `npm run test:watch` | Idem, relancés à chaque sauvegarde. |
| `npm run test:couverture` | Idem, avec la part du code de `src/lib` exécutée par les tests. |
| `npm run test:import` | Test de bout en bout du moteur d'import (9 contrôles). |
| `npm run test:ecrans` | Ouvre chaque écran de l'application réelle et vérifie ses invariants. |
| `npm run creer-fondateur` | Ouvre le **premier** accès d'une base qui n'a aucun utilisateur, rattaché au Groupe. Refuse dès qu'un accès fondateur existe ; relancé sur le fondateur en place, ne fait que compléter son rattachement au Groupe. |
| `npm run db:local` | Démarre la base PostgreSQL de développement (Docker). |
| `npm run db:local:arret` | L'arrête, sans perdre les données. |
| `npm run db:migrate` | Applique les changements de `schema.prisma` à la base, puis régénère le client Prisma. |
| `npm run db:generate` | Régénère le client Prisma seul (sans toucher à la base). |
| `npm run db:seed` | (Re)charge le jeu de démonstration. |
| `npm run db:studio` | Ouvre une interface web pour inspecter la base. |
| `npm run db:apercu` | Affiche en une ligne le contenu de la base (diagnostic). |
| `npm run db:vider` | **Vide toutes les données**, archives comprises (confirmation demandée), structure conservée. Seul moyen de supprimer une donnée métier. |
| `npm run db:reset` | **Efface tout**, rejoue les migrations, puis recharge le jeu de démonstration. |
| `npm run db:mettre-a-jour` | Applique les nouvelles migrations à la démo ET à la base réelle, sans rien effacer. |
| `npm run base` | Quelle base est active (démo ou réelle), et ce qu'elle contient. |
| `npm run base:demo` / `base:reelle` | Bascule de base (puis relancer `npm run dev`). |
| `npm run base:creer-reelle` | Crée la base réelle — une fois, sur le Mac de Louis seulement. |
| `npm run sauvegarde` | Sauvegarde chiffrée de la base réelle vers OneDrive (`sauvegarde:etat`, `sauvegarde:installer`, `sauvegarde:cle`). |
| `npm run restaurer` | Restaure une sauvegarde dans une base NEUVE du poste. |

> Les commandes destructrices — `db:vider`, `db:reset`, `db:seed` —
> refusent de s'exécuter si `DATABASE_URL` ne désigne pas une base **locale**,
> ou si elle désigne la **base réelle** du poste, sous aucune option. Un `.env`
> mal rempli ne peut donc effacer ni la base du groupe ni les vraies données.
> Le détail est dans `src/lib/garde-base-locale.ts` et `garde-base-reelle.ts` ;
> les deux bases et la sauvegarde, dans `docs/EXPLOITATION.md`, section
> 2 quinquies.

### Passer en conditions réelles

On ne vide plus la démo pour y mettre de vraies données : les vraies données
ont leur propre base, sauvegardée chaque jour et restaurée dans Azure le jour
de la mise en ligne.

```bash
npm run base:reelle
```

Puis relancer `npm run dev`. Le badge en bas à droite dit « Base réelle ».
Tout est dans `docs/EXPLOITATION.md`, section 2 quinquies.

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
    db.ts              Connexion à la base (l'application)
    client-prisma.ts   Réglage du client Prisma (moteur, pool, TLS) — un seul endroit
    garde-base-locale.ts  Interdit les commandes destructrices hors du poste
    referentiels.ts    Vocabulaire métier (statuts, séniorités…)
    validations.ts     Schémas Zod
    utils.ts           Fonctions utilitaires
    import/            Moteur d'import (dédoublonnage, non-écrasement)
  generated/prisma/    Code généré — ne pas modifier, ne pas versionner
tests/
  services/            Tests Vitest de la couche de services
scripts/
  tester-import.ts     Test du moteur d'import
  tester-ecrans.ts     Contrôle des écrans de l'application réelle
docker-compose.yml     Base PostgreSQL de développement
infra/                 Hébergement Azure décrit en Bicep (non déployé, lot 3b)
.github/workflows/     Intégration continue et déploiement
docs/VISION.md         Ce qu'on veut : métier, indicateurs, feuille de route
docs/EXPLOITATION.md   Guide d'exploitation, pour qui ne code pas
docs/DECISIONS.md      Ce qui n'est pas tranché, et ce qui reste à vérifier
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

### La connexion, et qui agit

L'identité est **toujours** lue dans l'en-tête `X-MS-CLIENT-PRINCIPAL`, celui
d'Azure App Service :

- **en ligne**, c'est la plate-forme qui le pose, après avoir authentifié la
  personne auprès de Microsoft Entra ID, avec MFA. Un appelant ne peut pas le
  falsifier ;
- **en local**, l'écran `/connexion` fabrique **le même en-tête** à partir de
  la fiche choisie, et `src/middleware.ts` le replace dans la requête.

C'est le point important : le code qui lit l'identité
(`src/lib/utilisateur-courant.ts`) est identique dans les deux cas. Celui qui
tournera en production est donc exercé tous les jours en développement — il n'y
a pas de chemin inédit à découvrir le jour de la mise en ligne. Seule la source
de l'en-tête change.

⚠️ **En local, ce n'est pas une authentification** : rien n'empêche de se
déclarer comme un collègue. Le menu disparaît, et l'action qui l'alimente
refuse de s'exécuter, dès que `AUTHENTIFICATION=azure`.

**Le mode s'écrit, il ne se devine pas** (audit du 16/11/2026) :
`AUTHENTIFICATION="locale"` doit figurer dans `.env`. Absente ou mal écrite,
la variable arrête l'application au démarrage ; et une version de production
(`npm run start`) refuse le mode local — voir `docs/EXPLOITATION.md`,
« Tester la version construite ».

**L'ACCÈS SE DONNE SUR INVITATION** (lot 8). Microsoft prouve QUI est là ; le
CRM décide si cette personne entre. Une identité valide sans fiche active et
sans habilitation reçoit « Accès non autorisé » — le même message dans tous les
cas, parce qu'un refus qui distinguerait « inconnue » de « désactivée »
apprendrait à un inconnu qui travaille ici. Il n'y a plus de création
automatique à la première connexion : le groupe partage son annuaire Microsoft
avec des sociétés qui n'ont rien à voir avec le CRM, et « qui peut se
connecter » n'est pas « qui travaille ici ».

La fiche est donc créée AVANT la première connexion, depuis
*Administration → Utilisateurs*. Le rattachement se fait ensuite sur
l'identifiant Microsoft (`entraOid`), qui survit à un changement d'adresse, et
à défaut sur l'adresse e-mail — ce qui permet à la fiche invitée de se
reconnaître au premier passage.

Reste le cas de la toute première personne, qui n'a personne pour l'inviter :
`npm run creer-fondateur` ouvre l'accès d'une base qui n'en a aucun, et refuse
dès qu'il y en a un (`src/lib/services/premier-acces.ts`, procédure dans
`docs/EXPLOITATION.md` section 5).

L'utilisateur courant sert d'auteur au journal des modifications, et de
propriétaire par défaut à tout compte, contact ou besoin créé, d'auteur à tout
échange, d'assigné à toute tâche, de créateur aux listes et de responsable aux
imports. Choisir explicitement quelqu'un d'autre dans un formulaire reste
possible ; laisser vide signifie « moi ».

### Les habilitations et les droits

**Depuis le lot 8, il n'y a plus de rôles.** Un rôle était un mot dont le code
seul connaissait le sens ; une **habilitation** est une DONNÉE — un nom, une
portée (`SOI` / `EQUIPE` / `GROUPE`) et un jeu de permissions — que le
propriétaire du CRM compose depuis *Administration → Habilitations*, sans
livraison. Sept sont livrées avec le produit
(`src/lib/habilitations-initiales.ts`) : COSMIC FOUNDER, Founder, Directeur,
Responsable, Manager, Recruteur, Alternant. Elles sont un point de départ, pas
la loi — le tableau de ce qu'elles permettent est dans `docs/EXPLOITATION.md`,
section 5.

Le CATALOGUE des permissions, lui, reste dans le code
(`src/lib/permissions.ts`) : chacune est un point de contrôle vérifié dans un
service, et une permission que personne ne vérifie serait une case à cocher qui
ne fait rien. Le contexte porte la LISTE des permissions, jamais le nom de
l'habilitation : un service qui déciderait d'après ce nom rendrait le
paramétrage inopérant le jour où l'on en crée une huitième.

Les droits sont vérifiés **dans la couche de services**, pas dans l'interface
(`src/lib/services/droits.ts`) : cacher un bouton ne protège rien, une action
de formulaire étant une simple requête POST, et au lot 6 l'API et le serveur
MCP appellent les mêmes services. `tests/architecture.test.ts` vérifie
mécaniquement qu'aucun service n'écrit sans contrôler.

Deux écrans d'administration en découlent, chacun derrière sa propre
permission : *Utilisateurs* (inviter, modifier, désactiver, réactiver) et
*Habilitations* (composer, dupliquer, modifier, archiver, et voir qui porte
chacune). Toute écriture y est journalisée. Cinq garde-fous vivent dans les
services : on ne donne pas une permission ni une portée qu'on n'a pas soi-même,
on ne modifie pas une habilitation qu'on n'aurait pas pu composer, on ne change
pas sa propre habilitation ni ne se désactive, le dernier accès COSMIC FOUNDER
actif ne se retire pas, et une habilitation portée ne s'archive pas.

### L'organisation en pyramide, et qui voit quoi

Depuis le lot 5, l'organisation commerciale est une **pyramide** : chaque
collaborateur a un **responsable** — sauf la direction — et appartient à une
**agence**, elle-même rattachée à une entité. Le **périmètre** de quelqu'un,
c'est lui plus tous ceux qui sont sous lui, **à n'importe quelle profondeur**.
Ajouter un niveau (directeur régional, par exemple) ne demande aucun code : on
renseigne un responsable, dans *Administration → Organigramme*.

Ce qui en découle :

- **Cloisonnés par périmètre** — besoins et positionnements (et demain
  missions, CA, marges, tableaux de bord). Un ingénieur d'affaires ne voit pas
  les affaires d'un collègue, **même de sa propre agence** ; son responsable
  voit celles de toute son équipe ; la direction voit tout.
- **Partagés en lecture par tout le monde** — comptes, contacts, candidats.
  C'est volontaire : le dédoublonnage et l'alerte « ce contact a déjà été
  appelé le 12/09 par Camille » supposent de voir le portefeuille des autres.
  Un CRM qui cache les contacts des collègues fabrique des doublons et des
  appels en double chez le client. Chaque fiche affiche qui la suit.
- **L'écriture** suit le même périmètre. Un responsable d'agence écrivait
  partout jusqu'au lot 4 ; il écrit désormais dans son équipe.
- Le cloisonnement vit **dans les services**, pas dans les écrans : au lot 6,
  l'API et le serveur MCP appelleront les mêmes fonctions, sans écran. Aucune
  page ne lit un besoin directement en base, et un test d'architecture
  l'interdit.
- Une fiche **sans porteur** (départ d'un collaborateur) n'apparaît dans aucun
  périmètre restreint : seule la direction la voit, et la réattribue.
- Un **cycle** dans l'organigramme est refusé : il donnerait à deux personnes
  le périmètre l'une de l'autre, ce qui est un trou de cloisonnement et non
  une simple incohérence d'affichage.

### Les missions, et la marge

Une mission, c'est un consultant placé chez un client : le bout de la chaîne
de valeur (Compte → Besoin → Positionnement → **Mission** → CRA → Facture), et
la seule source de la marge.

- **Elle naît toujours d'un besoin**, au R+ — jamais d'une saisie à part. Le
  service ne propose d'ailleurs aucune fonction de création : une mission sans
  RT ni R+ serait invisible des entonnoirs.
- **Deux jeux de dates** : les dates *prévues* alimentent le prévisionnel (le
  CA à venir inclut les missions « À démarrer »), les dates *réelles*
  constatent ce qui a eu lieu. Le D+ est le passage de l'une à l'autre.
- **La marge** = TJM vendu − coût journalier complet. Elle est calculée à un
  seul endroit (`src/lib/missions.ts`), pour que l'écran, l'API et
  l'assistant IA annoncent le même chiffre. Un coût non renseigné est signalé
  comme tel, jamais compté comme une marge nulle — cela donnerait un total
  flatteur et faux. Une marge négative reste négative : cela arrive, et c'est
  ce qu'un tableau de bord doit montrer.
- **Les renouvellements s'empilent** au lieu d'écraser la date de fin :
  « prolongée trois fois, six mois à chaque fois » dit la solidité d'un
  placement, et une date écrasée l'efface. Seuls les avenants **signés**
  repoussent l'échéance — un avenant en discussion ne doit pas faire taire
  l'alerte de fin de mission.
- Comme les besoins, **les missions sont cloisonnées par périmètre**.

### L'accueil mène chacun là où il agit

Principe 4 de la vision : un écran d'accueil par rôle. L'adresse `/` n'affiche
donc pas la même chose pour tout le monde.

- **Par défaut** → **Ma journée** (lot 10b ; depuis le lot 10h, premier
  onglet du tableau de bord, `/tableau-de-bord?onglet=journee`) : la charge business et son état
  (équilibré, agenda à remplir, focus besoins), les rendez-vous des trois
  semaines, les objectifs de la semaine, le D+ de la semaine avec sa
  checklist, puis quatre files dans l'ordre — RT à closer, besoins à staffer,
  rendez-vous à préparer, prospection du jour.
- **Accueil « pilotage »** (habilitation ou « Mon profil ») → l'onglet
  l'onglet **Tableau de bord** (anciennement « Activité & objectifs ») : jauges d'objectifs et grille
  d'activité, pour soi et ses n-1 en cascade. **Accueil « pipeline »** → la
  page Candidats en colonnes.

Le menu, les onglets, les tuiles de l'administration, ⌘K et les redirections
des anciennes adresses sont décrits dans `src/lib/plan-du-site.ts` (lot 10h).

L'accueil se lit dans « Mon profil », sinon dans l'habilitation (`src/app/page.tsx`) ; le contenu de Ma journée vient de `lireMaJournee`
(`src/lib/services/ma-journee.ts`), et nulle part ailleurs : deux listes de rôles
finiraient par diverger, et quelqu'un arriverait sur un écran vide.

### Le pilotage : trois tableaux de bord, un seul calcul

L'écran *Pilotage* propose trois vues, et la vue par défaut suit le rôle :

| Vue | Pour qui | Ce qu'elle ajoute |
|---|---|---|
| **Mes affaires** | Ingénieur d'affaires | Ses actions du jour, ses RT en attente |
| **Mon équipe** | Responsable d'agence | Les mêmes chiffres, par ingénieur d'affaires |
| **Direction** | Direction, administrateur, support | La comparaison des agences et des deux entités |

Les trois affichent les **mêmes indicateurs**, calculés une seule fois par
`src/lib/services/pilotage.ts` : trois écrans qui recalculeraient chacun leur
CA finiraient par en afficher trois différents. Chacun tient sur un seul écran
(principe 4) ; ce qui n'y tient pas n'y a pas sa place.

Les filtres — période, ingénieur d'affaires, agence, portée — **s'ajoutent au
périmètre, ils ne l'élargissent jamais** : demander le tableau d'un collègue
hors de son équipe ne montre rien, surtout pas tout.

**L'entonnoir** Cold call → P+ → RDV → RT → R+ → D+ se lit par semaine, avec
le taux entre chaque marche. Attention à son interprétation : chaque marche
compte des objets différents (des appels, des positionnements, des
démarrages), et le taux rapproche **deux volumes de la même période** — ce
n'est pas un suivi de cohorte. Un R+ de cette semaine peut venir d'un cold
call du trimestre dernier, et un taux supérieur à 100 % n'est donc pas une
anomalie.

Le **pipeline pondéré** applique une probabilité par étape de besoin (10 %
ouvert, 25 % shooté, 50 % RT, 90 % R+ par défaut). C'est le seul chiffre du
CRM qui soit une estimation : le COSMIC FOUNDER l'ajuste dans
Administration › Charge et point hebdo.

### Les alertes, sans rien d'automatique

L'outil **signale** ; il ne se réveille jamais tout seul. Aucune tâche
planifiée, aucun minuteur — c'est la même décision que pour la conservation
RGPD.

- **Les trois tâches de renouvellement** (à 90, 60 et 30 jours de la fin)
  sont créées au moment du **D+**, pour le porteur de la mission, et
  apparaissent dans « À faire » comme n'importe quelle tâche. Elles se
  redatent si la fin bouge — une correction, un avenant signé — sans jamais
  se dupliquer, et sont archivées quand la mission se clôt.
- **Le reste est calculé à l'affichage** : une mission « À démarrer » dont la
  date est passée sans D+, une fin qui approche, un consultant en
  intercontrat. Rien n'est stocké, donc rien ne peut être périmé. Le bloc
  « Ce qui appelle une action » disparaît quand il n'y a rien à signaler :
  un encart vide qu'on finit par ne plus regarder est pire qu'un encart
  absent.

### Le pilotage financier : lu ailleurs, rapproché ici

Le CRM **ne saisit ni CRA ni facture** (principe 9). Les consultants remplissent
leurs CRA dans Payfit, les factures clients se font dans Qonto. Le CRM lit ces
outils, rapproche ce qu'ils remontent avec ses missions, calcule et alerte.

**Aucun connecteur n'expose d'écriture**, et pas par discipline : la méthode
n'existe pas, et `tests/architecture.test.ts` le vérifie. Une correction se
fait dans l'outil source — deux vérités sur un même montant, et c'est la
comptabilité qui tranche contre nous.

| Étage | Où | Ce qu'il fait |
|---|---|---|
| Connecteurs | `src/lib/finance/` | Deux interfaces, `SourcePaie` et `SourceFacturation` : Payfit ne connaît aucune facture, Qonto aucun salarié. Un connecteur « fichier » lit les exports CSV / Excel pour chacune. |
| Miroirs | `prisma/schema.prisma` | Six tables en lecture seule — CRA, coûts, factures, lignes, encaissements, synchronisations — chacune portant sa source et sa date de lecture. |
| Synchronisation | `src/lib/services/finance-synchro.ts` | Le **seul** service qui écrit dans les miroirs. N'écrit que ce qui a changé, et ne touche jamais aux colonnes de rapprochement. |
| Rapprochement | `src/lib/services/rapprochements.ts` | Propose, puis mémorise la décision d'une personne. |
| Chiffres | `src/lib/finance.ts`, `lireChiffresFinanciers` | Les calculs purs d'un côté, la lecture de l'autre. Aucune page n'importe `@/lib/finance`. |
| Écrans | `/tableau-de-bord?onglet=finance`, `/pilotage/explorateur`, `/pilotage/rapprochement` | Trois tableaux de bord, l'explorateur, l'écran « À rapprocher ». |

Quelques décisions qui expliquent ce qu'on voit à l'écran :

- **Un montant est un entier de centimes, une quantité un entier de
  centièmes.** Aucun flottant dans la couche financière : un chiffre qu'on
  additionne mille fois ne doit pas dépendre d'un arrondi binaire. La division
  n'arrive qu'à l'affichage, et les noms portent la contrainte
  (`…Centimes`, `…Centiemes`).
- **L'idempotence vient de la base**, pas d'une promesse du code : chaque
  ligne porte un `sourceExterneId` unique, construit au seul endroit qui sache
  le faire. Resynchroniser le même mois met à jour, il ne duplique pas — et
  l'export CSV de Qonto porte la même source que son API, pour que brancher
  l'API plus tard ne crée pas une seconde série de lignes.
- **Payfit ne sait pas pour quel client un jour a été travaillé** : son
  endpoint rend un total par contrat et par mois. La ventilation d'un CRA par
  mission est donc un **rapprochement fait dans le CRM** ; quand un consultant
  a plusieurs missions le même mois, les jours restent « non ventilés », avec
  le motif, plutôt que d'être répartis au hasard.
- **Rien ne se supprime**, là non plus : une facture retirée chez le
  fournisseur reçoit une date d'absence et sort des totaux. L'effacer ferait
  changer un chiffre d'affaires passé sans que rien ne l'explique.
- **Les trois tableaux de bord sont ouverts à tout le monde.** C'est voulu :
  un ingénieur d'affaires doit voir ses CRA manquants et ses factures en
  retard, sinon les contrôles ne servent qu'à faire des reproches en réunion.
  Le périmètre borne ce qu'il voit, et la marge réelle lui reste masquée. Le
  masque tient dans **chaque ligne** de comparaison, pas seulement dans le
  total : sinon il suffirait d'ouvrir « Mon équipe » pour le contourner.
- **L'explorateur n'agrège rien lui-même** : pour chaque valeur de la
  dimension, il rappelle le même calcul avec un filtre de plus. C'est plus
  lent qu'une requête groupée, et c'est assumé — une agrégation réécrite
  donnerait un total différent de celui du tableau de bord. Au-delà de
  soixante lignes il **refuse** plutôt que de tronquer en silence.
- **Une variation se lit dans l'unité de l'indicateur** : une marge qui passe
  de 30 % à 33 % gagne trois **points**, pas 10 %. Et un mois entier se compare
  au mois entier précédent, pas aux trente et un jours qui précèdent.

Les **définitions** de chaque indicateur sont écrites dans `docs/VISION.md`,
section 4 bis. Quand un chiffre surprend, c'est elle qui tranche, et c'est là
qu'on la corrige.

### Les cinq contrôles financiers

Même principe que les alertes de mission : ils **signalent**, ils ne se
réveillent pas. Tout est calculé à l'affichage, aucune tâche n'est créée, et un
test le vérifie en comptant les tâches avant et après.

| Contrôle | Ce qu'il dit |
|---|---|
| CRA du mois manquant | Un consultant en mission n'a pas de CRA validé sur le dernier mois clos |
| Mois travaillé non facturé | Des jours validés, aucune facture qui les couvre |
| Écart de facturation | La facture ne retombe pas sur jours × TJM |
| Facture impayée | Échue et non encaissée, avec l'âge de la créance |
| Mission sans CRA | Plus de deux mois sans aucun CRA : une mission arrêtée sans clôture, ou un consultant parti |

Trois choses apprises en les écrivant :

- **Le mois contrôlé est le dernier mois clos**, jamais le mois en cours : on
  ne reproche pas un CRA manquant sur un mois qui n'est pas fini. C'est aussi
  ce qui rend l'écran stable — il ne change pas d'avis le 1er.
- **Deux contrôles ne doivent pas dire la même chose.** « Aucun CRA depuis
  deux mois » fait taire « CRA du mois manquant », parce qu'il le dit plus
  gravement.
- **Une alerte qui crie tout le temps ne se lit plus.** Une facture émise le
  mois suivant la prestation est normale, et des frais de déplacement gonflent
  légitimement une facture : le seuil d'écart est un pourcentage **et** un
  plancher en euros — le pourcentage seul crierait sur une petite facture, le
  plancher seul laisserait passer un gros écart.

### Les consultants, et la seule donnée réservée

Un consultant est un **candidat** qui a démarré au moins une mission : il ne
change pas de table, pour que son historique de recrutement reste attaché.
L'écran *Consultants* répond à la question du staffing — qui est placé,
jusqu'à quand, qui est libre — et affiche le **taux d'intercontrat**.

- **L'occupation est partagée** : savoir qu'un consultant est pris n'est pas
  une information commerciale, c'est ce qui empêche de le proposer deux fois.
  Ses périodes d'intercontrat sont donc justes même quand une partie de ses
  missions appartient à une autre équipe. Le **détail** de ces missions, lui,
  suit le périmètre, et leur nombre est annoncé plutôt que caché.
- Un consultant déjà réservé pour plus tard s'affiche « disponible, **puis
  pris le** JJ/MM » : sans cela, l'écran de staffing mentirait.
- **La rémunération est la seule donnée réservée du CRM** : direction,
  administrateur et fonction support (paie, RH). Masquée sur la fiche **et
  dans le journal des modifications** — sinon il suffirait d'ouvrir
  l'historique pour la lire. Les prétentions et le montant proposé restent
  visibles de tous : le recrutement en a besoin.

*Administration → Organigramme* réunit les trois opérations : créer et nommer
les agences, rattacher chacun à son responsable, et **réattribuer un
portefeuille entier** d'une personne à une autre (départ, congé,
rééquilibrage). Chaque fiche transférée laisse une ligne dans son journal :
trois mois plus tard, on sait encore qui suivait tel compte le jour où il a été
gagné.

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

`npm test` lance environ 110 tests contre la base `vectio_test` du conteneur
Docker, dont la structure est recréée à chaque lancement, migrations comprises
— jamais contre la base de développement. Deux verrous l'interdisent : Vitest
impose lui-même `DATABASE_URL`, et `tests/preparation.ts` refuse de vider une
base qui ne serait pas locale et nommée `…_test`.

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

### L'API et l'assistant IA

Le CRM a **trois portes**, et une seule logique derrière : l'interface, une API
HTTP, et un serveur MCP auquel un assistant comme Claude se branche. Les trois
appellent la même couche de services — mêmes validations, mêmes droits, même
périmètre, même journal.

Les 58 opérations sont déclarées **une seule fois**, dans
`src/lib/api/catalogue.ts`. La route HTTP, le document OpenAPI et les outils MCP
le parcourent. Trois listes écrites à la main auraient divergé au premier ajout.

| Où | Quoi |
|---|---|
| `/documentation-api` | La liste des opérations, lisible, avec les champs obligatoires de chacune. |
| `/api/v1/openapi.json` | La même, au format OpenAPI 3.1, pour un générateur de code ou un client tiers. |
| `/api/v1/…` | L'API elle-même. |
| `/api/mcp` | Le serveur MCP. |

**S'authentifier.** Chaque appel porte un jeton dans l'en-tête
`Authorization: Bearer …`. En ligne, c'est un jeton Microsoft Entra ID, dont la
signature est vérifiée contre les clés du tenant. En local, c'est l'un de ceux
déclarés dans `JETONS_API_LOCAUX` (voir `.env.example`) — ils n'ouvrent que la
base du poste. L'en-tête `X-Vectio-Entite` choisit l'entité de travail.

```bash
curl -H "Authorization: Bearer jeton-de-dev" http://localhost:3000/api/v1/comptes
```

**Brancher Claude.** Copiez `.mcp.json.exemple` en `.mcp.json` et renseignez
votre jeton. L'assistant n'a **pas de droits propres** : il agit avec ceux de la
personne dont il porte le jeton, périmètre compris. Un ingénieur d'affaires qui
lui demande les besoins du groupe n'obtient que les siens.

**Toute écriture laisse une trace.** Elle apparaît dans l'historique de la fiche
avec la mention « API » ou « Assistant IA », à côté du nom de la personne. On
peut donc toujours répondre à « qui a écrit ça, et par quel chemin ».

**Aucune suppression**, et ce n'est pas un oubli : les données métier
s'archivent (`POST /comptes/{id}/archiver`, réversible). Deux tests
d'architecture interdisent l'ajout d'une opération de suppression, et vérifient
qu'aucune fonction de service *sans* contexte — donc sans contrôle de droits —
n'entre dans le catalogue.

**Le pilotage financier est passé par la même porte** (lot 7), avec les deux
niveaux de droit de l'écran : `GET /finance/chiffres`, `/finance/alertes` et
`/finance/synchronisations` sont ouverts à tout le monde — bornés par le
périmètre, la marge réelle masquée ; l'explorateur, le rapprochement et le
déclenchement d'une synchronisation exigent le droit financier et répondent 403
sans lui. **Aucun chemin de fichier n'entre par l'API** : un export déposé
arrive en octets depuis un écran, et le nom du fichier est reconstruit depuis un
identifiant interne. Un chemin accepté d'un appel d'API serait une lecture
arbitraire du disque.

### Ce qui sort du CRM, et ce qui n'en sort pas

Le lot 6 branche le CRM sur l'extérieur : Microsoft d'un côté, un service d'IA
de l'autre. Les deux obéissent à la même discipline.

**Aucun service d'IA n'est autorisé par défaut.** Tant que `IA_FOURNISSEUR`
est vide, la fabrique rend un adaptateur qui **refuse**, avec un message qui
dit comment autoriser. On n'obtient pas cette garantie en faisant attention,
mais en rendant l'inverse impossible : un seul fichier importe le SDK, et son
import est paresseux — tant que rien n'est autorisé, il n'est même pas chargé.

**Une autorisation qu'on ne peut pas vérifier ne vaut rien.** Tout appel passe
par `src/lib/services/ia.ts` et y laisse une ligne — y compris les refus, car
savoir que quelqu'un a essayé fait partie de ce qu'on veut pouvoir dire.
L'écran *Administration → Appels à l'IA* répond à « qu'est-ce qui est sorti du
CRM, quand, pour quelle fiche, à la demande de qui ». **Aucun contenu n'y
figure** : le volume est dit en jetons, ce qui suffit à suivre l'usage et le
coût sans garder une seconde copie des paroles de qui que ce soit.

**L'IA propose, une personne écrit.** Une analyse de réunion ne produit que des
propositions ; accepter l'une d'elles appelle le service ordinaire, avec ses
validations, ses droits et son journal. L'historique de la fiche indique
« Analyse de réunion » : ce n'est pas l'IA qui a écrit, c'est elle qui a
proposé. La confiance annoncée par le modèle est **affichée, jamais
appliquée** — aucun seuil n'écrit quoi que ce soit tout seul. Et l'on sait
toujours si une proposition a été acceptée telle quelle ou **corrigée** :
c'est la seule façon de juger si elle vaut la peine.

**Microsoft est lu en délégué, et jamais tout seul.** Chacun connecte son
propre compte ; le CRM ne voit que ce que la personne voit déjà, avec un jeton
de rafraîchissement **chiffré** en base (une sauvegarde égarée ne doit pas être
une sauvegarde de vos boîtes mail). Rien ne se synchronise en arrière-plan :
aucune tâche planifiée, aucun minuteur. On remonte ses échanges quand on le
demande. Des emails, le CRM n'enregistre que le sujet, la date, le sens et les
participants connus — **jamais le corps** : un fichier de données personnelles
qu'on ne constitue pas n'est pas à justifier.

**La transcription d'une réunion n'est conservée nulle part.** Elle est lue
chez Microsoft, envoyée au service autorisé, puis jetée ; le CRM garde le
résumé et les propositions, c'est-à-dire le travail, pas la matière première.
Et il **refuse d'analyser** une réunion dont on n'a pas dit comment les
participants ont été informés : une transcription contient les paroles de
personnes qui ne sont pas nos collègues.

**Ce qui remonte d'ailleurs ne remonte qu'une fois.** Échanges Outlook et
tâches du radar portent la clé de leur source, **unique en base** : relancer
une remontée ou réimporter le même export n'écrit rien de plus. La garantie
vient de la base, pas d'une promesse du code.

### Choix techniques

| Brique | Version | Pourquoi |
|---|---|---|
| Next.js | 16.3.8 (figée) | Composants serveur : les requêtes SQL s'écrivent directement dans les pages, sans API REST à maintenir. `eslint-config-next` suit la même version. |
| React | 19.2 | Actions serveur pour les formulaires. |
| Prisma | 7.10.0 (figée) | ORM typé. Version **stable** : `latest` pointait sur une *release candidate* 8.0, écartée volontairement. |
| PostgreSQL | 17 | Même moteur en développement (Docker) et en ligne (Azure). Le projet a démarré en SQLite ; la bascule du lot 3 n'a coûté qu'une ligne de schéma. |
| Tailwind CSS | 4 | Charte VECTIO déclarée en jetons dans `src/app/globals.css`. |
| Zod | 4 | Validation des données entrantes, côté serveur. |
| ExcelJS | 4.4 | Lecture `.xlsx` et `.csv`. |
| jose | 6.2 | Vérification de la signature d'un jeton Microsoft Entra ID. Ne sert qu'à cela. |
| @modelcontextprotocol/server | 2.3 (v2, spéc. 2026-07-28) | Serveur MCP. Le paquet `@modelcontextprotocol/sdk` est l'ancienne ligne v1. |
| @anthropic-ai/sdk | 1.0 | Appels au service d'IA, quand il est autorisé : sorties structurées, comptage des jetons, erreurs typées. Importé dans un seul fichier, et seulement si l'autorisation existe. |
| Vitest | 4.1.11 (figée) | Tests des services contre une vraie base PostgreSQL. La 5.x exige des types Node ≥ 22 ; le projet est en `@types/node` 20. |

---

## Trois principes structurants

**1. Aucune couleur en dur dans les composants.**
Toute la charte vit dans `src/app/globals.css`. Un composant écrit
`bg-surface`, jamais `#0c1526`. Faire évoluer la charte ne touche qu'un fichier.

**2. Le vocabulaire métier est centralisé.**
Le schéma n'emploie aucun `enum` de base de données, pour rester portable d'un
moteur à l'autre. Les statuts, séniorités et sources sont donc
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

### Candidats

L'assistant d'import propose « Des contacts à prospecter » ou « Des
candidats » (lien direct depuis la liste des candidats). Pour un fichier de
suivi du recrutement :

| Cas | Règle |
|---|---|
| **Rapprochement** | Par l'email, puis le profil LinkedIn (quelle que soit la forme de l'adresse), puis le téléphone (06…, +33 6…). La fiche retrouvée est complétée, jamais dupliquée. |
| **Nom seul** | **Ne fusionne jamais** : deux homonymes sont deux personnes. La ligne crée une fiche, et le bilan signale l'homonyme possible. |
| **Étape du fichier** | Non appliquée : chacun entre en Sourcing / Préqual, car les règles de passage (CV, disponibilité…) ne se contournent pas. Elle est recopiée dans les notes. |
| **Statut** | « En veille » par défaut : le vivier importé n'encombre pas le pipeline. Jamais « Consultant ». |
| **RGPD** | Les colonnes « date de collecte » et « dernier contact » rendent l'échéance de conservation juste dès l'import. Un import peut poser une opposition, jamais la lever ; un candidat archivé et opposé n'est jamais réactivé. |
| **Valeurs libres** | « CDI », « Indépendant », « 55k », « 15/03/2026 », « ASAP » sont compris ; ce qui ne l'est pas est laissé vide et compté dans le bilan, jamais inventé. |

### Signaux de prospection (le radar)

L'export d'un outil de veille — « telle entreprise recrute, le 12/10 » —
devient une **entreprise** et une **tâche datée**. Aucun objet nouveau : un
signal n'est pas une fiche à suivre, c'est une raison d'appeler, et « À faire »
est déjà l'endroit où on la lit.

| Cas | Règle |
|---|---|
| **Colonnes obligatoires** | L'entreprise et la date. Sans entreprise, le signal ne se rattache à rien ; sans date, il n'est pas identifiable et un réimport le remonterait deux fois. La ligne est écartée, et le bilan dit laquelle. |
| **Rapprochement** | Comme pour les contacts : nom d'entreprise normalisé, email de l'interlocuteur, puis prénom + nom dans l'entreprise. |
| **Réimport** | Clé = entreprise + jour + type, **unique en base**. Réimporter l'export de la semaine dernière n'écrit rien : le bilan compte les « signaux déjà connus ». |
| **Deux signaux le même jour** | Même entreprise, même type : **une seule tâche**. On appelle l'entreprise une fois ; le détail appartient à l'outil de veille. |
| **Échéance** | Une semaine après le fait, et jamais dans le passé : un fichier vieux de trois mois ne doit pas faire naître des tâches déjà en retard. |
| **Entreprise archivée** | Ignorée, et signalée. Un fichier de contacts est une liste qu'on a choisi de prospecter ; un flux de veille, non : il ne ressort pas des archives une société qu'on a décidé de laisser tomber. |
| **Opposition RGPD** | Un interlocuteur opposé au démarchage n'est jamais rattaché à la tâche. Elle reste sur l'entreprise. |

Pour vérifier qu'un fichier sera bien compris AVANT de l'importer (données
personnelles masquées) :

```bash
npm run fichier:analyser -- "C:\chemin\suivi.xlsx" --candidats
```

---

## RGPD

Le CRM stocke des données personnelles de prospects et de candidats. Ces
dispositifs sont intégrés au modèle et ne doivent pas être retirés :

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
  opposition, avec leur date. Il contient des données personnelles (un
  ancien email, par exemple) : l'anonymisation d'un contact en efface aussi
  les anciennes valeurs.
- **Conservation des contacts, à la main** (lot I6) — 36 mois, réglables,
  après le dernier échange venu du contact, sa collecte, ou la fin d'une
  mission qu'il suivait ; signalée dans *Administration → Conservation RGPD*,
  où un administrateur prolonge avec un motif ou anonymise (aussi depuis la
  fiche, à la demande de la personne). L'opposition d'un contact anonymisé
  survit en empreintes HMAC : aucun import ne le fait revenir. La clé
  `CLE_EMPREINTES_OPPOSITION` va dans le `.env` (voir `.env.example`).

- **Conservation des candidats, à la main** — l'échéance (24 mois après le
  dernier contact, ou après un consentement renouvelé) est calculée et
  signalée ; un administrateur décide, dans *Administration → Conservation
  RGPD*, de renouveler, de prolonger avec un motif, ou d'anonymiser. **Rien
  n'est automatique** (règle 16 d'`AGENTS.md`). L'anonymisation efface
  l'identité, les textes libres, les fichiers et les valeurs du journal, et
  garde ce qui fait les statistiques.
- **Jamais de nationalité** — seule l'autorisation de travailler en France est
  collectée ; la copie du titre de séjour n'est demandée qu'au passage en RH+.

Les fichiers Excel déposés sont supprimés du disque dès l'import terminé.
Les données de la base locale restent dans le volume Docker, jamais dans le
dépôt ; le dossier `.donnees-import/` et toute sauvegarde `.db` sont exclus de
Git : **ils ne doivent jamais être versionnés ni envoyés par email.**

---

## La base de données

Le projet tourne sur **PostgreSQL**, en développement comme en ligne. Avoir le
même moteur partout est le seul moyen d'être sûr qu'une requête qui marche sur
le poste marchera en production.

| Où | Base |
|---|---|
| Développement | Conteneur Docker, `npm run db:local` → `vectio_dev` sur le port 5433 |
| Tests | Même conteneur, base `vectio_test`, structure recréée à chaque `npm test` |
| Test et production | Azure Database for PostgreSQL, France Central (voir `docs/EXPLOITATION.md`) |

Trois points à connaître :

- **Un seul endroit crée le client Prisma** : `src/lib/client-prisma.ts`
  (moteur, taille du pool, TLS). L'application passe par `src/lib/db.ts`, les
  scripts d'administration par la même fabrique.
- **Les commandes destructrices exigent une base locale**
  (`src/lib/garde-base-locale.ts`). Les migrations en ligne passent par
  `prisma migrate deploy`, qui ajoute sans rien effacer.
- **Les recherches passent par `contientTexte()`** (`src/lib/utils.ts`), qui
  porte le `mode: "insensitive"` exigé par PostgreSQL. SQLite ignorait la casse
  des caractères ASCII sans qu'on ait à le demander ; PostgreSQL non, et
  chercher « societe generale » ne retrouvait plus « SOCIETE GENERALE ».

Le schéma reste volontairement portable (pas d'`enum`, pas de tableaux, pas de
`Json` natif) : c'est ce qui a permis à la bascule de ne coûter qu'une ligne de
`schema.prisma`, et ce qui garde la porte ouverte.

### Sans Docker

**Windows seulement.** Sur Mac, Docker Desktop s'installe sans droits
particuliers ni redémarrage : la question ne se pose pas, et l'export de
secours de la base (`docs/EXPLOITATION.md`, section 6) a de toute façon
besoin du conteneur.

Sous Windows, Docker Desktop exige WSL, donc des droits administrateur et un
redémarrage. À défaut, PostgreSQL se lance très bien **sans rien installer** : téléchargez
l'archive officielle « Windows x86-64 binaries » depuis
<https://www.enterprisedb.com/download-postgresql-binaries>, dépliez-la dans
`%USERPROFILE%\.vectio-postgres`, puis :

```bash
"$USERPROFILE/.vectio-postgres/pgsql/bin/pg_ctl.exe" -D "$USERPROFILE/.vectio-postgres/donnees" -o "-p 5433 -c listen_addresses=127.0.0.1" -l "$USERPROFILE/.vectio-postgres/journal.log" start
```

La base s'arrête avec la même commande terminée par `stop`. Le cluster
s'initialise une seule fois, avec `initdb --username=vectio --encoding=UTF8
--locale-provider=icu --icu-locale=en-US`, puis les deux bases `vectio_dev` et
`vectio_test` se créent avec `createdb`. Aucun service Windows, aucune écriture
dans le registre : supprimer le dossier suffit à revenir en arrière.

### Historique des migrations

Les cinq migrations SQLite du socle ont été remplacées par une migration
initiale PostgreSQL unique, au lot 3. Trois d'entre elles utilisaient des
instructions `PRAGMA` propres à SQLite, impossibles à rejouer sur PostgreSQL.
Rien n'a été perdu : elles ne décrivaient que de la structure, et aucune base
n'était encore en service. Voir l'en-tête de
`prisma/migrations/20261015090000_socle_postgresql/migration.sql`.

---

## À propos de `npm audit`

État au 14/10/2026 : `npm audit` remonte **11 vulnérabilités (9 hautes,
2 moyennes), aucune critique**. Aucune n'est exposée en production : elles se
répartissent en trois chaînes, dont deux ne sont jamais déployées.

| Paquet | Gravité | Origine | Analyse |
|---|---|---|---|
| `braces`, `micromatch`, `fast-glob`, `@next/eslint-plugin-next`, `eslint-config-next` (×5, une seule faille) | haute | `eslint-config-next` (ESLint) | Dépendance de **développement**, jamais déployée. La faille (déni de service par motifs `{…}` imbriqués) exige un motif de recherche malveillant ; ici les motifs viennent de notre propre configuration ESLint. Aucune version de `braces` ne la corrige encore. |
| `deepmerge-ts`, `@prisma/config`, `prisma` | haute | `prisma` (CLI) | Dépendance de développement, jamais déployée. La faille exige de fusionner des objets qui se référencent eux-mêmes ; la CLI ne fusionne que notre `prisma.config.ts`. |
| `mysql2` (2 failles) | haute / moyenne | `prisma` (CLI) | Dépendance de développement, et le pilote MySQL n'est jamais chargé : le projet est en PostgreSQL. |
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

npm bloque par défaut les scripts d'installation des paquets — **à partir de
npm 11**, d'où la version fixée dans `packageManager` : un npm 10 (celui
de Node 22) ignore `allowScripts` et les exécute TOUS, sans un mot. Quatre d'entre
eux sont explicitement autorisés dans la section `allowScripts` de
`package.json` (`prisma`, `@prisma/engines`, `esbuild`, `unrs-resolver`) :
tous compilent ou téléchargent un binaire natif indispensable. Toute nouvelle
demande d'autorisation doit être examinée avant d'être accordée ;
`npm install-scripts ls` liste celles qui attendent.

Un refus y figure aussi : `fsevents`, que seul le Mac installe (l'outillage le
tire en option pour surveiller les fichiers). Il est livré déjà compilé, et
son script ne ferait que le recompiler. Le refus explicite évite que chaque
`npm install` sur le Mac le signale.

L'intégration continue et le déploiement installent la même version : leur
première étape lit `packageManager` et l'installe par-dessus le npm de Node 24.
**Changer de version de npm, c'est donc changer `packageManager`** (et
`engines`, qui la recopie pour les postes) — nulle part ailleurs.
L'intégration vérifie ensuite deux choses, et échoue sinon : que npm est bien
à cette version, et que `npm install-scripts ls` ne trouve aucun paquet à
script ni autorisé ni refusé. Un nouveau paquet qui en apporte un bloque donc
l'intégration jusqu'à ce que quelqu'un tranche, par
`npm install-scripts approve <paquet>` ou `npm install-scripts deny <paquet>`.
Son journal (`npm ci --foreground-scripts`) montre les scripts exécutés.

`better-sqlite3` en faisait partie jusqu'au lot 3 ; le pilote PostgreSQL, lui,
est du JavaScript pur et ne demande aucune autorisation.
