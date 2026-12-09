# VECTIO CRM — Passation à Jérémy

> Rédigé le 09/12/2026. Jérémy reprend la gestion et le développement du CRM ;
> Louis garde tous ses accès et reste COSMIC FOUNDER quoi qu'il arrive.
>
> Ce document **ne change rien** : il dit ce qui existe, ce qu'il faut faire, et
> dans quel ordre. Les commandes sont à lancer **par Louis**, dans Cloud Shell
> (portail Azure → icône `>_`), une par une. Claude Code ne touche ni à Azure, ni
> à GitHub, ni à la production (règles 13 et 40 d'`AGENTS.md`).
>
> Ce qui est marqué **« à vérifier »** n'a pas pu être lu dans le dépôt : il
> faut regarder dans l'outil concerné.

---

## Sommaire

1. [Ce qui dépend aujourd'hui de Louis ou de son Mac](#1-ce-qui-dépend-aujourdhui-de-louis-ou-de-son-mac)
2. [Transférer le dépôt vers l'organisation GitHub « Vectio »](#2-transférer-le-dépôt-vers-lorganisation-github--vectio-)
3. [Les accès de Jérémy, outil par outil](#3-les-accès-de-jérémy-outil-par-outil)
4. [Pour développer : quoi lire, comment travailler](#4-pour-développer--quoi-lire-comment-travailler)
5. [Habilitations : une habilitation « Admin CRM » et le verrou du COSMIC FOUNDER](#5-habilitations--une-habilitation--admin-crm--et-le-verrou-du-cosmic-founder)
6. [La liste à cocher](#6-la-liste-à-cocher)

---

## 1. Ce qui dépend aujourd'hui de Louis ou de son Mac

### 1.1 Les comptes

| Outil | À quoi il sert pour le CRM | Qui le détient aujourd'hui | Dépendance |
|---|---|---|---|
| **GitHub** | Le code, l'intégration continue, les deux livraisons (recette, production) | Compte **personnel** de Louis : `888zmwhy22-ctrl`, dépôt `VECTIO-CRM` (privé, offre gratuite) | **Forte** : seul propriétaire du dépôt ; l'identité fédérée Azure porte le nom et l'identifiant numérique de ce compte (1.3) |
| **Azure** | La machine (plan B2), les deux sites `vectio-crm-prod` et `vectio-crm-recette`, les deux coffres, les journaux, les alertes, le stockage des sauvegardes d'avant mise en production `stvectiocrmsauvegardes` — tout dans le groupe `rg-vectio-crm`, France Central | L'abonnement de Louis ; le budget de 100 €/mois est posé par Louis sur l'abonnement | **Forte** : propriétaire de l'abonnement et du moyen de paiement |
| **Microsoft Entra ID** (tenant Microsoft 365) | La connexion au CRM : trois inscriptions d'application — « VECTIO CRM (prod) », « VECTIO CRM (recette) », « VECTIO CRM — Outlook (prod) » | Louis les a créées ; le script `infra/scripts/inscrire-les-applications.sh` a ajouté l'**associé** comme co-propriétaire. **À vérifier** : que l'associé inscrit est bien Jérémy | Moyenne : les secrets clients expirent et se renouvellent (`infra/scripts/renouveler-un-secret-entra.sh`), ce qui exige d'être propriétaire des inscriptions |
| **Supabase** | La base de données (en attendant Azure) : projet `vectio-crm-prod` (offre Pro, organisation payante) et projet `vectio-crm-recette` (offre gratuite, **organisation gratuite séparée**), à Paris | Louis, propriétaire des deux organisations ; Supabase se paie **par carte**, à part d'Azure | **Forte** : propriétaire et carte bancaire |
| **Anthropic** (Claude) | La rédaction des dossiers et documents, la recherche de profils | La clé est au coffre (`anthropic-cle-api`), posée par Louis ; le compte de la console Anthropic est celui de Louis. Plafond dans le CRM : 100 $/mois | Moyenne : la clé, le moyen de paiement, et la case « Activer Claude » (COSMIC FOUNDER seul) |
| **SharePoint** | Le stockage des documents en production (un site dédié, une bibliothèque) | Tenant Microsoft 365 ; le droit d'écrire est donné à l'application par l'administrateur M365 (`docs/ADMINISTRATEUR-M365.md`, section 2) | Faible pour Jérémy : rien n'est au nom de Louis dans le CRM ; l'identifiant de la bibliothèque est un paramètre du site |
| **Flunter** | Import des appels, envoi de campagnes | Une clé (`flunter-cle-api`) au coffre. **À vérifier** : à quel compte Flunter elle appartient (celui de Louis ou un compte d'entreprise) | Moyenne : si la clé est personnelle, elle part avec le compte |
| **Qonto** | Lecture des factures (en sommeil) | Clés `qonto-identifiant`, `qonto-cle-secrete` au coffre si posées. **À vérifier** | Faible tant que la connexion est éteinte |
| **Payfit** | Lecture du journal comptable (en sommeil) | Clés `payfit-cle-api`, `payfit-id-entreprise` au coffre si posées. **À vérifier** | Faible tant que la connexion est éteinte |
| **Evaboot** | Exports de prospection importés en fichier | Comptes des utilisateurs, **aucune clé dans le CRM** : le CRM ne lit que les fichiers qu'on lui donne | Aucune pour le CRM |
| **FullEnrich** | Idem (exports enrichis) | Idem, **aucune clé dans le CRM** | Aucune pour le CRM |
| **Gestionnaire de mots de passe de Louis** | La seule copie hors coffre de deux clés vitales (1.2) | Louis | **Forte** : voir 1.2 |

### 1.2 Les secrets et les coffres

Aucun secret n'est dans le dépôt ni dans GitHub (règle 12) ; tout est dans deux
coffres Azure, lus par l'identité managée de chaque site.

| Coffre | Secrets (noms seulement) |
|---|---|
| `kv-vectio-crm-prod` | `mot-de-passe-admin-postgres`, `mot-de-passe-crm-prod`, `url-base-de-donnees`, `secret-client-entra`, `secret-client-graph`, `cle-chiffrement-jetons`, `cle-empreintes-opposition`, et quand ils sont posés : `anthropic-cle-api`, `flunter-cle-api`, `qonto-identifiant`, `qonto-cle-secrete`, `payfit-cle-api`, `payfit-id-entreprise` |
| `kv-vectio-crm-recette` | `mot-de-passe-crm-recette`, `url-base-de-donnees`, `secret-client-entra`, `cle-empreintes-opposition`, et les mêmes clés de connecteurs si posées |

Qui peut lire et poser les secrets : les **administrateurs** passés au socle
(`infra/socle.bicep`, paramètre `administrateurs`) — « Louis, son associé ».
**À vérifier** : que l'associé inscrit est Jérémy (portail → coffre →
*Contrôle d'accès (IAM)*).

**Deux clés n'existent qu'à deux endroits — le coffre et le gestionnaire de
mots de passe de Louis :**

- `cle-empreintes-opposition` de production : perdue, les personnes opposées au
  démarchage redeviendraient importables (EXPLOITATION, étape 4).
- La clé de chiffrement des sauvegardes de la base réelle du Mac, rangée dans le
  **Trousseau** du Mac (« VECTIO CRM - sauvegardes base reelle »).

👉 **Décision à prendre par Louis** : donner aussi une copie de ces deux clés à
Jérémy (dans son propre gestionnaire), pour qu'elles survivent à la perte d'un
seul d'entre vous. C'est le seul cas où une copie de plus protège.

### 1.3 L'autorisation de livrer : GitHub → Azure

GitHub livre sans aucun secret, par **identité fédérée** :

- Deux identités Azure : `id-deploiement-prod` et `id-deploiement-recette`.
- Chacune porte un **identifiant fédéré** (`github-production`,
  `github-recette`) qui n'accepte qu'un jeton signé par GitHub pour **ce dépôt
  précis et cet environnement précis** :

  ```
  repo:888zmwhy22-ctrl@345951467/VECTIO-CRM@1436942169:environment:production
  ```

  `345951467` est l'identifiant numérique du **compte** GitHub, `1436942169`
  celui du **dépôt**.

⚠️ **C'est la pièce qui casse au transfert** : dans l'organisation, le compte
change (nom ET identifiant), le dépôt garde son identifiant. Tant que l'identité
n'est pas mise à jour, recette et production refusent de livrer
(`AADSTS700213: No matching federated identity record`). Section 2, étape 5.

### 1.4 Les environnements et approbations GitHub

- Deux environnements : `recette` et `production`, chacun limité à la branche
  `main`, chacun avec trois **variables** (pas des secrets) :
  `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`.
- **Aucun secret** dans *Settings → Secrets and variables → Actions*
  (`tests/mise-en-ligne.test.ts` refuse un `secrets.` dans les workflows).
- **Aucune approbation** (« Required reviewers ») : la case n'existe pas sur un
  dépôt privé gratuit. Le verrou de la production est le bouton : *Mise en
  production* ne part que sur un clic (*Run workflow*), et refuse si la
  recette n'est pas verte sur le même commit, ou en heures de bureau sans la
  case « Correction urgente ».
- Trois workflows : `integration.yml` (tests à chaque poussée sur `main`),
  `deploiement.yml` (recette, tout seul après l'intégration),
  `mise-en-production.yml` (le bouton).
- Aujourd'hui, **qui peut cliquer le bouton** = qui a le droit d'écriture sur le
  dépôt, c'est-à-dire Louis seul.

### 1.5 Les alertes et les e-mails

| Ce qui prévient | Qui reçoit |
|---|---|
| Alertes Azure (site en panne, erreurs, disque…, `infra/modules/alertes.bicep`) | Les adresses passées au déploiement dans `EMAILS_ALERTES` — **jamais écrites dans le dépôt**. **À vérifier** : portail → *Moniteur* → *Alertes* → *Groupes d'actions* |
| Budget de l'abonnement (100 €/mois) | Posé par Louis sur l'abonnement — **à vérifier** : *Gestion des coûts* → *Budgets* |
| Factures et alertes Supabase (plafond de dépense, mise en pause de la recette après 7 jours) | Le propriétaire des organisations Supabase (Louis) |
| Alertes Dependabot, échecs des workflows GitHub | Les administrateurs du dépôt (Louis) |
| Facturation Anthropic | Le propriétaire du compte Anthropic (Louis) |
| Expiration des secrets clients Entra | Personne ne prévient automatiquement : la date se lit dans Entra → inscription → *Certificats et secrets* |

### 1.6 Ce qui tourne sur le Mac de Louis

| Quoi | Où | Ce qui se passe si le Mac disparaît |
|---|---|---|
| **La base réelle d'avant la mise en ligne** (`vectio_reelle`) et la base de démonstration (`vectio_dev`) | Docker, conteneur `vectio-postgres` | La production en ligne n'en dépend pas (elle a démarré vide le 25/11/2026). La base réelle est un historique. |
| **La sauvegarde quotidienne de cette base réelle** | Agent **launchd** (`~/Library/LaunchAgents`), lancé à l'ouverture de session puis à 9 h 30, 13 h et 18 h ; fichiers chiffrés vers le dossier `DOSSIER_SAUVEGARDES` (OneDrive) ; clé dans le Trousseau | Les fichiers restent sur OneDrive ; **sans la clé du Trousseau, ils ne se déchiffrent pas** (1.2) |
| **L'export de secours mensuel de la production** (le 1er du mois, EXPLOITATION section 6) | Fait depuis le Mac, dans `.sauvegardes/` | Rien d'automatique : c'est un geste. Il doit être repris par quelqu'un (proposition : Jérémy, depuis son poste) |
| **Le fichier `.env`** | Racine du dépôt, jamais versionné | Contient `AUTHENTIFICATION`, `DATABASE_URL`, `DOSSIER_DOCUMENTS`, `DOSSIER_SAUVEGARDES` — des chemins et adresses **du poste**. Jérémy écrit le sien à partir de `.env.example` |
| **Les documents de démonstration** | `DOSSIER_DOCUMENTS` du Mac | Démonstration seulement |
| **Le clone dans Cloud Shell** | `~/vectio-crm` dans le Cloud Shell de Louis, cloné avec un jeton GitHub | Propre au Cloud Shell de Louis ; Jérémy a le sien |

### 1.7 Les adresses écrites en dur dans le dépôt

Le **code** n'en contient aucune (rien sous `src/`, `infra/`, `.github/` ne
nomme le compte GitHub ni une adresse e-mail réelle ; les workflows lisent
`github.repository`, qui suit le transfert tout seul). Restent des
**documents** et le **jeu de démonstration** :

| Fichier | Ligne(s) | Ce qui y est écrit | Après le transfert |
|---|---|---|---|
| `docs/EXPLOITATION.md` | 412 | `git clone https://github.com/888zmwhy22-ctrl/verctio-crm.git` (ancien nom du dépôt) | À remplacer par la nouvelle adresse |
| `docs/EXPLOITATION.md` | 420 | l'adresse Microsoft de Louis, en exemple de connexion | Peut rester |
| `docs/EXPLOITATION.md` | 856 | `gh repo clone 888zmwhy22-ctrl/…` (Cloud Shell) | À remplacer |
| `docs/EXPLOITATION.md` | 902–907 | le sujet fédéré `repo:888zmwhy22-ctrl@345951467/VECTIO-CRM@1436942169` | À remplacer par le nouveau sujet (étape 5) |
| `docs/ADMINISTRATEUR-M365.md` | 72 | `gh repo clone 888zmwhy22-ctrl/…` | À remplacer |
| `prisma/seed.ts` | 251 et suivantes | les adresses de l'équipe dans le jeu de **démonstration** | Rien à faire : n'écrit que dans des bases jetables |
| `AGENTS.md`, `docs/*.md` | partout | « Louis », « décision de Louis », « lancé par Louis » | Voir 4.3 : quelles règles changent de titulaire |

Ces corrections de documentation se font **après** le transfert, sur une
branche, comme toute modification.

---

## 2. Transférer le dépôt vers l'organisation GitHub « Vectio »

**Ce qui suit le dépôt tout seul** : le code, l'historique, les branches, les
environnements `recette` et `production` et leurs variables, l'historique et
les artefacts des workflows, les réglages Dependabot. GitHub **redirige**
l'ancienne adresse vers la nouvelle (pour `git` comme pour le navigateur).

**Ce qui casse, et qu'il faut refaire** : l'identité fédérée Azure (étape 5),
les jetons GitHub à portée « compte » (étape 6), les applications GitHub
installées sur le compte personnel (étape 7).

Durée : 30 minutes. À faire **hors heures de bureau**, sans rien pousser sur
`main` entre l'étape 4 et l'étape 8 (une livraison de recette lancée entre les
deux échouerait — sans dommage, mais rouge).

### Étape 1 — Créer l'organisation (GitHub, navigateur, Louis)

github.com → **+** → *New organization* → offre **Free** → nom **`Vectio`**
(si le nom est pris, choisir une variante — `vectio-conseil`, `vectio-groupe` —
et la reporter partout où ce document écrit `Vectio`). Propriétaire : le compte
de Louis. Ne rien inviter encore.

> **L'offre Free suffit** et coûte 0 €. Comme aujourd'hui, elle ne donne ni
> « Required reviewers » ni règles de protection de branche sur un dépôt privé
> (offre Team, 4 $ par personne et par mois). Le verrou de la production reste
> le bouton (1.4).

### Étape 2 — Régler l'organisation (navigateur, Louis)

Organisation → *Settings* :

1. *Actions → General* : **Allow all actions and reusable workflows** (les
   workflows utilisent `actions/*`, `azure/*`) ; *Workflow permissions* : laisser
   **Read repository contents** (les workflows demandent eux-mêmes `id-token:
   write`).
2. *Personal access tokens* : **Allow access via fine-grained personal access
   tokens** (sinon le clone de Cloud Shell sera refusé), approbation requise.
3. *Member privileges* : *Base permissions* = **No permission** (chaque accès
   se donne dépôt par dépôt), *Repository creation* décoché pour les membres.

### Étape 3 — Relever les identifiants (Cloud Shell, Louis)

L'identifiant numérique de l'organisation est public. Collez :

```bash
ORG=Vectio && curl -s https://api.github.com/orgs/$ORG | jq -r '"login: \(.login)  id: \(.id)"'
```

✅ Une ligne `login: Vectio  id: 123456789`. **Notez les deux valeurs** —
le `login` exactement, majuscules comprises.

### Étape 4 — Transférer (GitHub, navigateur, Louis)

Dépôt `888zmwhy22-ctrl/VECTIO-CRM` → *Settings* → tout en bas, *Danger Zone* →
**Transfer** → *Specify an organization* → `Vectio` → retaper
`888zmwhy22-ctrl/VECTIO-CRM` → **I understand, transfer this repository**.

✅ Le dépôt s'ouvre à `https://github.com/Vectio/VECTIO-CRM`. Vérifiez :
*Settings → Environments* montre `recette` et `production`, chacun avec ses
trois variables.

### Étape 5 — Remettre à jour l'identité fédérée (Cloud Shell, Louis)

C'est l'étape qui fait remarcher recette et production. Les deux commandes
**modifient** les identifiants fédérés existants (même nom), elles n'en
créent pas d'autres. Remplacez `<ID_ORG>` par le nombre noté à l'étape 3 :

```bash
ORG=Vectio && ID_ORG=<ID_ORG> && SUJET="repo:$ORG@$ID_ORG/VECTIO-CRM@1436942169" && echo "$SUJET"
```

✅ Affiche `repo:Vectio@<ID_ORG>/VECTIO-CRM@1436942169` (l'identifiant du
dépôt, `1436942169`, ne change pas au transfert).

Recette d'abord :

```bash
az identity federated-credential update --resource-group rg-vectio-crm --identity-name id-deploiement-recette --name github-recette --issuer https://token.actions.githubusercontent.com --subject "$SUJET:environment:recette" --audiences api://AzureADTokenExchange --query subject -o tsv
```

puis la production :

```bash
az identity federated-credential update --resource-group rg-vectio-crm --identity-name id-deploiement-prod --name github-production --issuer https://token.actions.githubusercontent.com --subject "$SUJET:environment:production" --audiences api://AzureADTokenExchange --query subject -o tsv
```

✅ Chaque commande répond le nouveau sujet, terminé par `:environment:recette`
puis `:environment:production`.

> **Si un jour le socle est redéployé** (`infra/socle.bicep`, EXPLOITATION
> étape 3), il faut lui passer ce **nouveau** sujet dans `sujetDepotGithub`,
> sinon il remettrait l'ancien et les livraisons casseraient de nouveau.

### Étape 6 — Le clone de Cloud Shell et le dépôt du Mac (Louis)

Les jetons GitHub « fine-grained » ne valent que pour **un propriétaire** :
celui qui servait au clone de Cloud Shell ne vaut plus pour l'organisation.

1. github.com → *Settings* (de Louis) → *Developer settings* → *Fine-grained
   tokens* → **Generate new token** → *Resource owner* : **Vectio** →
   *Only select repositories* : `VECTIO-CRM` → *Contents* : **Read-only** →
   durée 90 jours. Puis, côté organisation, approuver la demande
   (*Settings → Personal access tokens → Pending requests*).
2. Cloud Shell — repointer le clone existant (rien ne s'affiche quand on
   colle le jeton) :

```bash
cd ~/vectio-crm && git remote set-url origin https://github.com/Vectio/VECTIO-CRM.git && read -rsp "Jeton GitHub : " GH_TOKEN && echo && printf "%s" "$GH_TOKEN" | gh auth login --with-token && gh auth setup-git && unset GH_TOKEN && git pull --ff-only
```

3. Sur le Mac, dans le dossier du projet (Terminal) :

```bash
git remote set-url origin https://github.com/Vectio/VECTIO-CRM.git && git fetch origin && git status -sb | head -1
```

✅ `## main...origin/main` (ou la branche en cours).

### Étape 7 — Applications GitHub (navigateur, Louis)

Ce qui était installé sur le compte personnel ne suit pas : compte personnel →
*Settings → Applications → Installed GitHub Apps*. Pour chaque application qui
servait ce dépôt (par exemple l'application GitHub de Claude, si elle est
installée), l'installer sur l'organisation, limitée à `VECTIO-CRM`. Vérifier
aussi *Settings → Code security* du dépôt : Dependabot activé.

### Étape 8 — Vérifier (GitHub, navigateur, Louis)

1. *Actions* → **Déploiement recette** → *Run workflow* sur `main`.
   ✅ Vert, et la dernière étape dit « La recette répond avec ce commit ».
   ❌ `AADSTS700213` : le sujet de l'étape 5 ne correspond pas. Le sujet
   **exact** attendu est écrit dans le journal de l'étape *Azure login*
   (« subject claim ») : le copier dans les deux commandes de l'étape 5.
2. La production n'a pas besoin d'être relancée ce jour-là. À la prochaine
   mise en production (créneau habituel), elle passera par le même chemin ;
   si elle échoue à *Azure login*, même remède.

### Étape 9 — Après coup (sur une branche, comme toute modification)

Mettre à jour les lignes de 1.7 (clone, sujet fédéré) dans
`docs/EXPLOITATION.md` et `docs/ADMINISTRATEUR-M365.md`.

---

## 3. Les accès de Jérémy, outil par outil

Principe : **le moindre droit qui permet de faire le travail**, et pour Louis,
**tout ce qu'il a aujourd'hui**. Jamais de compte partagé : chacun a le sien,
pour que chaque geste soit au nom de quelqu'un.

| Outil | Ce que reçoit Jérémy | Pourquoi pas plus | Ce que Louis garde |
|---|---|---|---|
| **GitHub** — organisation | Membre | — | Propriétaire de l'organisation |
| **GitHub** — dépôt `VECTIO-CRM` | **Write** : créer des branches, fusionner sur `main`, lancer *Mise en production* (*Run workflow*) | *Maintain* et *Admin* ouvrent les réglages des environnements (variables Azure) et le transfert du dépôt | Admin du dépôt |
| **Azure** — groupe `rg-vectio-crm` | **Lecteur** (voir tout, les coûts compris) | *Contributeur* permettrait de supprimer une base ou un site | Propriétaire de l'abonnement |
| **Azure** — les deux sites | **Contributeur de site web** sur `vectio-crm-recette` et `vectio-crm-prod` (redémarrer, lire les journaux, régler une variable) | — | Idem |
| **Azure** — coffre de recette | **Agent des secrets Key Vault** sur `kv-vectio-crm-recette` (poser une clé de recette) | — | Idem |
| **Azure** — coffre de production | Déjà administrateur s'il est « l'associé » du socle (1.2). Sinon : **Utilisateur des secrets Key Vault** (lecture seule) pour les secours (section 7 d'EXPLOITATION) | Poser ou remplacer un secret de production reste un geste de Louis | Agent des secrets |
| **Azure** — Cloud Shell | Le sien, avec son propre compte | — | Le sien |
| **Entra** — inscriptions « VECTIO CRM (prod) », « (recette) », « Outlook (prod) » | **Co-propriétaire** (déjà le cas si c'est l'associé du script) : renouveler un secret client | *Administrateur d'applications cloud* ouvre toutes les applications du tenant | Propriétaire |
| **Entra** — comptes des collaborateurs | Rien de plus : créer un compte Microsoft 365 reste à l'administrateur M365 ; **l'entrée dans le CRM se donne dans le CRM** (règle 10) | — | Selon son rôle M365 |
| **Supabase** — organisation de recette (gratuite) | **Developer** (lire, migrer, relancer après une pause) | *Owner* donne la facturation et la suppression | Owner |
| **Supabase** — organisation de production (Pro) | **Read-only** au départ | Une erreur sur la base de production coupe l'équipe ; les migrations y passent par le bouton, pas à la main | Owner, facturation |
| **Anthropic** (console) | **Developer** dans l'organisation : voir l'usage, créer une clé de **test** | La clé de production reste au coffre ; « Activer Claude » reste au COSMIC FOUNDER | Admin, facturation |
| **SharePoint** — le site dédié du CRM | **Membre** (voir que les documents arrivent) | Le droit d'écrire de l'application se règle par l'administrateur M365 | Propriétaire du site |
| **Flunter, Qonto, Payfit** | Rien dans le CRM. Dans l'outil, le rôle de lecture qu'il propose si besoin | Les clés vivent au coffre, pas chez une personne | Ses comptes |
| **Evaboot, FullEnrich** | Son propre siège s'il prospecte | Aucun lien avec le CRM | Ses comptes |
| **Le CRM lui-même** | L'habilitation **Admin CRM** (section 5, décidé le 09/12/2026), une fois codée ; d'ici là, **Founder** | — | COSMIC FOUNDER (le seul ; il ne s'attribue jamais depuis l'écran) |
| **Les deux clés vitales** (1.2) | Une copie dans **son** gestionnaire de mots de passe — si Louis le décide | — | Sa copie |

Commandes Cloud Shell, à lancer par Louis une fois le compte Microsoft de
Jérémy connu. Remplacez `<adresse-de-jeremy>` :

```bash
ID_JEREMY=$(az ad user show --id <adresse-de-jeremy> --query id -o tsv) && RG=$(az group show --name rg-vectio-crm --query id -o tsv) && echo "$ID_JEREMY"
```

```bash
az role assignment create --assignee-object-id "$ID_JEREMY" --assignee-principal-type User --role "Reader" --scope "$RG" --query roleDefinitionName -o tsv
```

```bash
for SITE in vectio-crm-recette vectio-crm-prod; do az role assignment create --assignee-object-id "$ID_JEREMY" --assignee-principal-type User --role "Website Contributor" --scope "$RG/providers/Microsoft.Web/sites/$SITE" --query roleDefinitionName -o tsv; done
```

```bash
az role assignment create --assignee-object-id "$ID_JEREMY" --assignee-principal-type User --role "Key Vault Secrets Officer" --scope "$RG/providers/Microsoft.KeyVault/vaults/kv-vectio-crm-recette" --query roleDefinitionName -o tsv
```

Vérifier ce qu'il a, avant comme après :

```bash
az role assignment list --assignee "$ID_JEREMY" --all --query "[].{role:roleDefinitionName, sur:scope}" -o table
```

✅ Lecteur sur le groupe, Contributeur de site web sur les deux sites, Agent
des secrets sur le coffre de recette — et, s'il est l'associé du socle, ses
droits sur les coffres posés à l'époque.

---

## 4. Pour développer : quoi lire, comment travailler

### 4.1 À lire, dans cet ordre

1. **`AGENTS.md`** (inclus par `CLAUDE.md`) — les **76 règles** du projet. Ce
   n'est pas une lecture de détail : retenir surtout les règles 1 à 17, 21, 40
   et la section « Pièges connus ». Claude Code les relit à chaque session.
2. **`docs/VISION.md`** — le métier, le glossaire (P+, RT, R+, D+, RH+…), la
   section 3 bis (le cycle de vie) et 4 bis (la définition de chaque chiffre).
3. **`docs/DECISIONS.md`** — ce qui n'est **pas** tranché, et la liste
   « Livré, pas encore vu à l'écran » : c'est le travail de recette en cours.
4. **`docs/EXPLOITATION.md`** — sections 1 (l'architecture), 2 quater
   (installer son poste), 3 bis (Supabase), **4 (déployer une modification)**,
   5 (ajouter un collaborateur), 7 (le site est en panne), 10 (ce que Claude
   Code ne fait jamais).
5. **`docs/ADMINISTRATEUR-M365.md`** — ce qui se fait côté Microsoft 365.
6. Au besoin : `docs/RGPD-REGISTRE.md`, `docs/ISO9001-CORRESPONDANCE.md`,
   `docs/GUIDE_DOCUMENTS.md`.

### 4.2 Comment travailler

- **Installer son poste** : EXPLOITATION, section 2 quater (fnm et Node 24,
  Docker Desktop, `npm install`, `npm run db:local`, `npm run db:reset`). Son
  `.env` vient de `.env.example`, avec **sa propre** clé d'empreintes locale
  (jamais celle de production). Il n'a pas de base réelle : seulement la démo.
- **Une session Claude Code à la fois sur un même chantier.** Une session
  ouverte, une branche, un sujet. Deux sessions qui écrivent les mêmes
  fichiers se marchent dessus. Commencer chaque journée par `/debut-de-session`
  (récupère la dernière version et remet le poste à jour).
- **Une branche par modification**, jamais de travail sur `main`.
- **La suite complète au vert** avant de fusionner :

  ```bash
  npm run typecheck && npm run lint && npm test && npm run test:import && npm run build && npm run test:ecrans
  ```

- **Ouvrir l'écran** après les tests : la suite verte ne dit pas que l'écran dit
  la vérité (AGENTS.md, « Avant de livrer »).
- **Clore par `/fin-de-lot`** : contrôles, docs à jour, résumé. Puis fusion sur
  `main` et poussée.
- **`main` part en recette tout seul.** Vérifier la recette à l'écran.
- **La production ne part que par le bouton** *Mise en production* (GitHub →
  *Actions*), une fois par semaine, hors heures de bureau, après vérification
  de la recette. Une correction urgente coche la case prévue.
- **Ne jamais** : écrire dans la base de production à la main, poser un secret
  dans un `.env` versionné ou dans GitHub, créer une ressource payante sans
  l'accord de Louis (règle 13), lancer `docker compose down -v`.

### 4.3 Ce que la passation change dans les règles — à décider par Louis

`AGENTS.md` nomme Louis comme titulaire de plusieurs gestes. Avant que Jérémy
les fasse, il faut dire **lesquels lui passent**, puis mettre les règles à
jour (sur une branche) :

| Règle | Ce qu'elle réserve à Louis | Proposition |
|---|---|---|
| 13 | Créer une ressource payante ; Claude Code donne les commandes « à Louis » | Louis **ou** Jérémy, l'autre prévenu |
| 34 | Le menu de gauche ne bouge pas sans l'accord écrit de Louis | Inchangé |
| 40 | `main` en fin de lot « avec l'accord de Louis » ; le bouton « lancé par Louis » | Jérémy fusionne et clique ; Louis garde le droit de le faire |
| 10, 12, 40 | `creer-fondateur`, `initialiser-production`, `transferer-la-base.sh`, gestes de secours | Restent à Louis (ils touchent la production directement) |
| 60 | « Activer Claude » : COSMIC FOUNDER seul | **Décidé le 09/12/2026** : ouvert aussi à Admin CRM (section 5.3) |
| 49, 53, 54, 55 | Qualité, modèles, conseils de direction, journal, réservations : COSMIC FOUNDER seul — **vérifié par des tests** | **Décidé le 09/12/2026** : ouverts aussi à Admin CRM ; règles et tests à mettre à jour (section 5.3) |

---

## 5. Habilitations : une habilitation « Admin CRM » et le verrou du COSMIC FOUNDER

> **Décidé par Louis le 09/12/2026, rien n'est codé.** Tout se code comme un
> lot ordinaire, sur une branche, avec ses tests dans les deux sens. Les
> décisions sont cochées en section 6.

### 5.1 Ce qui protège Louis aujourd'hui — et ce qui manque

- Personne ne change **sa propre** habilitation, ni ne se désactive.
- L'habilitation COSMIC FOUNDER est **verrouillée** : elle ne se modifie ni ne
  s'archive.
- **« On ne donne pas ce qu'on n'a pas »** : pour attribuer COSMIC FOUNDER à
  quelqu'un, il faut porter soi-même toutes ses permissions.
- `refusDernierFondateur` : le **dernier** COSMIC FOUNDER actif ne peut être ni
  désactivé, ni changé d'habilitation, ni parti, ni anonymisé.

**Ce qui manque** : dès qu'un **second** COSMIC FOUNDER existe, rien
n'empêche celui-ci — ou quiconque gère les utilisateurs — de **retirer
l'habilitation à Louis ou de le désactiver**, puisque Louis n'est alors plus le
dernier. Aujourd'hui, Louis est protégé parce qu'il est seul.

### 5.2 Le verrou proposé

> **Remplacé par la section 5.4** (demande de Louis du 09/12/2026) : le verrou
> porte désormais sur le compte du **créateur**, pas sur toute fiche qui porte
> l'habilitation verrouillée. Ce qui suit reste pour mémoire ; la limite
> (accès direct à la base) et le geste de secours valent tels quels.

Une règle, écrite une fois (`refusSurLeFondateurVerrouille`, appelée par toutes
les portes qui touchent une fiche d'utilisateur) :

> **Une fiche qui porte l'habilitation verrouillée ne se modifie que par
> elle-même**, et pour elle-même seulement ce que la règle actuelle permet déjà
> (son profil, pas son habilitation).

Concrètement, sur la fiche de Louis, **personne d'autre que Louis** ne peut :
changer l'habilitation, désactiver, organiser un départ, anonymiser,
supprimer, changer l'adresse de connexion, changer les sociétés,
réattribuer son portefeuille d'office. Et :

- **L'habilitation COSMIC FOUNDER ne s'attribue plus à personne depuis
  l'écran** (elle n'est donnée que par `creer-fondateur`, en base, par qui
  détient la production). Ainsi il n'y a jamais de second COSMIC FOUNDER
  « par l'écran ».
- **« Voir comme » Louis** reste impossible (déjà vrai : on n'emprunte pas des
  yeux qui voient plus loin que les siens).
- Le refus vaut aussi pour l'**API** (les mêmes services, règle 22).
- Test dans les deux sens : un Admin CRM, un Founder et un second COSMIC
  FOUNDER posé en base échouent sur chaque geste ; Louis réussit sur son profil.

**Limite à connaître** : ce verrou tient **dans le CRM**. Quiconque peut
écrire directement dans la base de production (propriétaire Supabase, ou qui
lit `url-base-de-donnees` au coffre de production) pourrait tout changer.
D'où, en section 3 : Jérémy **en lecture seule** sur la production Supabase et
le coffre de production. Le filet de Louis, si un jour il était enfermé
dehors, reste `creer-fondateur --rouvrir` (EXPLOITATION, « La procédure de
secours »), qui exige l'accès à la base de production — que Louis garde.

**Le revers** : sans second COSMIC FOUNDER, si Louis perd l'accès à son compte
Microsoft, seul le geste de secours le rétablit. C'est voulu ; le documenter
dans EXPLOITATION avec le lot.

### 5.3 L'habilitation « Admin CRM »

> **Décidé par Louis le 09/12/2026, pas encore codé.** Admin CRM porte
> **TOUTES les permissions du catalogue, sans exception**. Sa seule limite est
> le verrou du compte créateur (5.4.1). Jérémy la reçoit.

**Ce qu'elle porte** : les 63 permissions de `src/lib/permissions.ts`,
c'est-à-dire exactement ce que porte COSMIC FOUNDER :

- utilisateurs, habilitations, organigramme, « voir comme » ;
- réglages, pilotage, animations, sources, origines, phrases d'accroche ;
- modèles de documents, SharePoint ;
- toute la qualité (déclarer, traiter, piloter, indicateurs) ;
- la finance (voir, saisir, coûts, explorer, rapprocher, synchroniser,
  paramètres financiers, Direction) ;
- les salaires et les rémunérations ; le variable (gérer, voir tous, valider) ;
- le journal des modifications et les traces d'accès ;
- le RGPD, l'export d'une personne, la suppression définitive, les exports ;
- les conseils de direction, « Activer Claude » ;
- tout le travail commercial et de recrutement : prospection, imports,
  besoins, candidats, missions, TJM vendu, objectifs, point hebdo,
  réservations, répartition des comptes, accès partagés.

Portée **GROUPE**. Admin CRM doit être **rattachée explicitement au Groupe
VECTIO** dans ses sociétés : contrairement à COSMIC FOUNDER (règle 32), elle
n'y est pas d'office. Sans ce rattachement, elle ne verrait rien.

**À savoir, et accepté par Louis** : avec le journal et les traces d'accès,
Jérémy voit qui a changé quoi, ce que chacun a exporté ou consulté, Louis
compris. Avec la finance, il voit les salaires et le variable de tous. Seul le
**compte** de Louis lui reste fermé : il ne peut ni le modifier, ni le
désactiver, ni « voir comme » lui (5.4.1).

#### En quoi Admin CRM diffère de COSMIC FOUNDER

Sur le **contenu** du CRM, les deux ont les mêmes pouvoirs. La différence est
dans **la façon de l'obtenir, de le perdre et de le protéger** :

| | COSMIC FOUNDER | Admin CRM |
|---|---|---|
| Permissions | Toutes | Toutes (identiques) |
| Nom affiché | « Founder » (voie A) | « Admin CRM » |
| Qui la porte | Louis seul | Jérémy (et qui la recevra) |
| S'attribue depuis l'écran | **Jamais** (décision 3) : seulement en base, par `creer-fondateur`, qui refuse tant qu'un accès fonctionne | **Oui, par Louis seul** (décision du 09/12/2026, ci-dessous) |
| Habilitation verrouillée (ne se modifie ni ne s'archive) | Oui | Non, mais **seul Louis** la modifie ou l'archive |
| Rattachement au Groupe | D'office (règle 32) | À poser dans ses sociétés |
| Modifier ses propres sociétés | Oui (règle 32) | Non, comme toute autre habilitation |
| « Au moins un fondateur actif » | Compte | Ne compte pas : Jérémy n'est pas un « fondateur » pour ce garde-fou |
| Geste de secours | Rouvre ou recrée cet accès | Aucun : un Admin CRM se réinvite depuis l'écran |
| Peut toucher au compte créateur | Le créateur lui-même seulement (Louis) | Jamais |

#### Une habilitation ou deux ? **Deux** (décision de Louis du 09/12/2026)

Louis garde deux habilitations distinctes : Admin CRM ≠ COSMIC FOUNDER. Les raisons :

Fusionner aurait donné COSMIC FOUNDER à Jérémy. Or :

1. **Ta décision 3 l'interdit depuis l'écran**, et la commande de secours
   refuse de créer un second COSMIC FOUNDER tant que le tien fonctionne. Il
   faudrait donc une écriture directe en base.
2. **Les garde-fous comptent COSMIC FOUNDER** : « au moins un fondateur
   actif », le geste de secours, le rattachement d'office au Groupe. Avec deux
   porteurs, ils protégeraient Jérémy autant que toi.
3. **L'écart pourra se creuser.** Deux habilitations te laissent retirer un
   jour une case à Admin CRM (par exemple « Activer Claude » ou la suppression
   définitive) sans toucher à la tienne. Une seule t'obligerait à choisir pour
   vous deux.
4. **Le nom de gestion « COSMIC FOUNDER » reste celui que règles et tests
   connaissent.** Ils désignent le fondateur ; Admin CRM s'y ajoute là où tu
   l'as décidé.

#### Ce que cette décision change dans les règles (à faire dans le lot)

Plusieurs règles et tests réservent aujourd'hui une permission au seul COSMIC
FOUNDER. Ta décision 4 les ouvre à Admin CRM. Le lot met à jour, dans le même
commit, la règle **et** son test, qui doit toujours refuser le Founder et le
Business Manager :

| Règle | Réservé aujourd'hui au COSMIC FOUNDER | Test qui le vérifie |
|---|---|---|
| 49 | Conseils de direction, modèles de documents, pilotage qualité | `tests/conseils-direction.test.ts` |
| 53 | Journal des modifications (`VOIR_JOURNAL`) | `tests/journal-reserve.test.ts` |
| 54 | Libérer une réservation (`LIBERER_RESERVATIONS`) | `tests/services/reservations.test.ts` |
| 55, 76 | Qualité (`QUALITE_PILOTER`) | `tests/services/visibilite-lot15.test.ts`, `reclamations.test.ts` |
| 60 | « Activer Claude » (`ACTIVER_CLAUDE`) | `tests/services/ia-claude.test.ts` |

Deux autres points pour le lot :

- **Toute nouvelle permission devra aller aux deux.** COSMIC FOUNDER reçoit
  chaque nouvelle permission par sa migration. Admin CRM devra la recevoir
  aussi. Un test vérifiera que **Admin CRM porte tout le catalogue**, sinon
  les deux habilitations divergeraient en silence.
- **L'outil de développement** « changer d'identité » est réservé à qui porte
  toutes les permissions (`porteToutesLesPermissions`). Il s'ouvrira donc
  aussi à Jérémy, **sur son poste seulement** (il n'existe pas en ligne).
  C'est cohérent avec son rôle de développeur.

#### Qui donne Admin CRM : Louis seul (décision du 09/12/2026)

Sans règle de plus, « on ne donne pas ce qu'on n'a pas » laisserait un Admin
CRM attribuer Admin CRM à d'autres : n'importe qui nommé par Jérémy aurait
alors tous les pouvoirs, finance et salaires compris. Louis l'a fermé.

**Seul Louis** — le compte créateur, qui est aussi le seul COSMIC FOUNDER —
peut :

- **attribuer** Admin CRM, à l'invitation comme sur une fiche existante ;
- **modifier** l'habilitation Admin CRM (ses permissions, sa portée, son nom),
  la dupliquer ou l'archiver ;
- **retirer** Admin CRM à quelqu'un, c'est-à-dire lui donner une autre
  habilitation.

**Jérémy, en Admin CRM** :

- gère **tous les autres** utilisateurs et habilitations : invite, modifie,
  désactive, organise un départ ; attribue et modifie Founder et Business
  Manager dans les limites de ce qu'ils portent d'origine ; compose,
  modifie et attribue toute habilitation **sans permission réservée**
  (ci-dessous) ;
- **ne peut pas s'auto-attribuer** Admin CRM. C'est déjà vrai pour toute
  habilitation : personne ne change la sienne ;
- **ne peut ni donner ni retirer** Admin CRM à qui que ce soit, ni toucher à
  l'habilitation elle-même ;
- ne touche jamais au compte de Louis (5.4.1).

**Comment le coder** (pour le lot) : une règle écrite une fois,
`refusSurAdminCrm`, dans `src/lib/services/habilitations.ts`. Elle est
appelée par les mêmes portes que `refusDAttribution` :

- composer, modifier, dupliquer, archiver une habilitation ;
- inviter un utilisateur ;
- changer l'habilitation d'une fiche.

Elle refuse tout geste qui **donne, retire ou modifie** Admin CRM si
l'auteur n'est pas le compte créateur. L'habilitation est reconnue par son
**code** (`ADMIN_CRM`), jamais par son nom (règle 14). L'écran grise ces
choix, mais c'est le service qui décide (règle 15), API comprise (règle 22).
Le message dit à qui s'adresser : « Seul le créateur du CRM attribue, modifie
ou retire Admin CRM. »

**Désactiver, faire partir ou anonymiser** une personne qui porte Admin CRM
est réservé à Louis aussi (décision du 09/12/2026) : sinon, ce serait un
moyen détourné de lui retirer l'habilitation.

**Le revers, accepté par Louis le 09/12/2026** : si Louis est indisponible,
personne ne peut retirer Admin CRM à Jérémy depuis l'écran. Seul le geste de
secours, en base, le peut.

**Tests du lot, dans les deux sens** :

- un Admin CRM échoue à donner Admin CRM, à se la donner, à la retirer, à la
  modifier, et à désactiver un autre porteur ;
- il réussit sur un Founder et un Business Manager ;
- Louis réussit sur tout.

#### La faille fermée : les permissions réservées (codé le 09/12/2026)

Protéger le NOM « Admin CRM » ne suffisait pas : Admin CRM porte tout le
catalogue, donc « on ne donne que ce qu'on a » (règle 15) laissait Jérémy
composer une habilitation **renommée** avec les mêmes pouvoirs et
l'attribuer. Décision de Louis du 09/12/2026 : une liste de **permissions
réservées**, et **seul le compte créateur** compose, modifie, duplique ou
attribue une habilitation qui en porte une.

La liste (`PERMISSIONS_RESERVEES`, `src/lib/permissions.ts`), en libellés :

| Famille | Permissions |
|---|---|
| Finance | Voir la finance · Voir la Direction · Saisir CRA, factures et charges · Saisir les coûts et les TJM d'achat · Ouvrir l'explorateur · Rapprocher · Synchroniser · Régler les paramètres financiers |
| Rémunérations et variable | Voir toutes les rémunérations · … en recrutement · … de mes missions · Voir le variable de tout le monde · Gérer les postes et barèmes · Valider le variable |
| Journal et traces | Lire le journal des modifications · Voir le journal complet · Consulter les traces d'accès |
| Données | Supprimer définitivement · Exporter les listes et analyses · Exporter les données d'une personne · Décider des anonymisations RGPD |
| Claude, réservations, direction | Activer Claude · Libérer les réservations · Lire les conseils de direction |
| Les droits eux-mêmes | Gérer les habilitations · Inviter et gérer les utilisateurs · Voir comme un autre utilisateur |

Il n'existe pas encore de permission MCP : elle s'ajoutera à cette liste le
jour où le serveur MCP en aura une.

**L'exception qui laisse Jérémy gérer Founder et Business Manager.** Ces
deux habilitations livrées portent d'origine des permissions de la liste
(finance, rémunérations, export, suppression pour le Founder ; rémunérations
pour le Business Manager). Elles gardent ce **socle**, lu dans le code
(`habilitations-initiales.ts`), jamais en base : Jérémy les attribue, et les
modifie sans dépasser ce socle. En revanche il ne les **duplique** pas (une
copie n'a plus de code, donc plus de socle) et ne leur **ajoute** aucune
autre permission réservée. Si Louis en ajoute une au Founder, le Founder ne
s'attribue plus que par Louis.

Le refus nomme les cases en cause et renvoie vers Louis ; l'écran des
habilitations grise les cases réservées (« Permission réservée : seul le
créateur du CRM l'accorde ») et dit, sur la carte, pourquoi une habilitation
ne s'attribue pas. « On ne donne que ce qu'on a » reste en place, en dessous.

### 5.4 Compte créateur protégé et renommage

> **Décidé par Louis le 09/12/2026, pas encore codé.** Il remplace le verrou
> de la section 5.2. Il se code comme un lot ordinaire, sur une branche, avec
> ses tests dans les deux sens.
>
> **Les trois décisions de Louis** :
> 1. **Renommage : voie A.** Nom d'affichage « Founder », nom en base inchangé
>    (« COSMIC FOUNDER ») ; l'écran d'attribution montre « Founder — COSMIC
>    FOUNDER » (5.4.2).
> 2. **Protection du compte créateur : oui**, telle que décrite en 5.4.1.
> 3. **COSMIC FOUNDER ne s'attribue jamais depuis l'écran** : l'interdiction
>    de la section 5.2 est gardée. Jérémy reçoit **Admin CRM** (5.3).

#### 5.4.1 Le compte créateur protégé

**La marque.** La fiche Utilisateur reçoit une case `createurDuCrm` (oui/non,
fausse par défaut). C'est une colonne ajoutée, donc une migration additive
(règle 2). Un index unique PARTIEL garantit qu'**un seul** compte la porte. Elle
n'est posée sur le compte de Louis qu'**une fois**, par une commande lancée
par Louis avec l'accès à la base, sur le modèle de `creer-fondateur`. Aucune
adresse n'est écrite dans le code (règle 12). **Aucun écran ne la pose sur
quelqu'un d'autre** : sinon, n'importe quel administrateur pourrait se
déclarer créateur.

**Ce que personne d'autre que Louis ne peut faire sur ce compte** — pas même
un autre COSMIC FOUNDER, ni un Admin CRM, ni par l'API (règle 22). Une seule
fonction le refuse, `refusSurLeCreateur`. Elle est appelée par toutes les
portes qui touchent une fiche d'utilisateur, au même endroit que
`refusDernierFondateur` :

- changer ou retirer son habilitation (rétrograder) ;
- le désactiver ;
- organiser son départ, l'anonymiser, le supprimer (règle 31) ;
- changer son adresse de connexion, ses sociétés, son responsable ;
- transférer son portefeuille d'office ;
- « voir comme » lui. C'est déjà impossible aujourd'hui, puisqu'on n'emprunte
  pas des yeux qui voient plus loin que les siens. La règle le redit
  explicitement.

Le refus est un message clair, avec un manque de type REFUS (règle 41) :
« Ce compte est celui du créateur du CRM : lui seul peut le modifier. »
L'écran grise ces gestes, mais c'est le service qui décide (règle 15).

**Lever la protection : Louis seul.**

- Le geste se fait dans Mon profil : « Lever la protection de créateur ».
- Louis le confirme en **retapant son nom**, comparé par le service, comme
  pour un départ.
- Le geste est journalisé (action `DECISION`, motif facultatif, règle 62).
- Il est impossible en « voir comme » (`exigerEcriture`).
- **Remettre** la protection : Louis seul aussi, tant qu'il porte encore
  l'habilitation verrouillée. Sinon, par la commande en base.

**Comment cela s'articule avec « au moins un fondateur actif »**
(`refusDernierFondateur`). Ce sont deux garde-fous **distincts**, vérifiés
l'un après l'autre. Aucun ne remplace l'autre.

| Situation | `refusSurLeCreateur` | `refusDernierFondateur` | Résultat |
|---|---|---|---|
| Un autre COSMIC FOUNDER veut rétrograder Louis (protégé) | refuse | — | **Refusé** |
| Louis veut changer **sa propre** habilitation ou se désactiver | — | — | **Refusé** par la règle qui existe déjà : personne ne change sa propre habilitation ni ne se désactive |
| Louis a levé la protection ; un autre COSMIC FOUNDER le rétrograde, et Louis n'est pas le dernier | ne joue plus | laisse passer | **Permis** (journalisé) |
| Louis a levé la protection, mais il est le dernier COSMIC FOUNDER actif | ne joue plus | refuse | **Refusé** |
| On veut rétrograder un **autre** COSMIC FOUNDER (non créateur), qui n'est pas le dernier | ne joue pas | laisse passer | **Permis** |
| Le même, s'il est le dernier actif | ne joue pas | refuse | **Refusé** |

En clair :

- **La protection du créateur protège une personne** : Louis.
- **« Au moins un fondateur actif » protège le CRM** : il reste toujours
  quelqu'un qui détient toutes les clés.

Tant que Louis est protégé et actif, il est de toute façon un fondateur actif.
Le second garde-fou ne sert donc qu'aux autres porteurs, ou à Louis une fois
la protection levée. Un second COSMIC FOUNDER **peut** désormais exister sans
menacer Louis.

**Décision de Louis : COSMIC FOUNDER ne s'attribue jamais depuis l'écran.**
Dans aucune liste d'attribution, pour personne, quelles que soient ses
permissions (`refusDAttribution` le refuse aussi au service et à l'API).
Conséquence à connaître : `creer-fondateur` refuse tant qu'un accès COSMIC
FOUNDER fonctionne. Il n'y aura donc, en pratique, **qu'un seul COSMIC
FOUNDER : Louis**. Le conseil d'EXPLOITATION, section 5 (« La vraie
protection est d'être deux »), ne s'applique plus. Le lot le corrigera : la
sécurité de l'accès repose désormais sur le geste de secours ci-dessous.

**Limites, inchangées** :

- Le verrou tient **dans le CRM**. Qui écrit directement dans la base de
  production peut tout changer. C'est pourquoi Jérémy reste en lecture seule
  sur la production (section 3).
- Le filet de Louis reste `creer-fondateur --rouvrir`.

> **⚠️ Si Louis perd son compte Microsoft** (compte supprimé, piraté,
> adresse changée), **personne ne peut désactiver ni modifier son compte
> depuis l'écran** : c'est l'effet voulu de la protection. **Seul le geste de
> secours, en base de production, peut agir**, et seul qui détient l'accès à
> cette base peut le lancer, c'est-à-dire Louis.
>
> **Où c'est documenté** : `docs/EXPLOITATION.md`, section 5 « Ajouter ou
> retirer un collaborateur », paragraphe **« La procédure de secours : plus
> personne ne peut entrer »**. La commande est `npm run creer-fondateur`,
> lancée avec l'adresse de la base lue dans le coffre de production :
> - situation 2, `--rouvrir` : rouvrir la fiche ;
> - situation 3, `--rouvrir --ancienne-adresse` : rattacher la fiche à une
>   nouvelle adresse Microsoft.
>
> **Ce que la commande ne fait pas aujourd'hui** : désactiver le compte
> perdu ou lever sa protection. Le lot ajoutera cette option à la même
> commande, pour que le secours n'exige jamais une écriture SQL tapée à la
> main. Il ajoutera aussi ce cas à EXPLOITATION.

#### 5.4.2 Renommer l'affichage : « Founder » et « Founder ★ »

⚠️ **Une contradiction avec l'existant — à trancher par Louis avant de coder.**
En base, le nom d'une habilitation est **unique** (`Habilitation.nom @unique`).
On ne peut donc pas renommer l'habilitation COSMIC FOUNDER en « Founder » :
c'est déjà le nom de l'habilitation de tes associés. Il y a deux voies :

- **A (recommandée) : un nom d'affichage à part.** On ajoute une colonne
  facultative, `nomAffiche`, non unique (migration additive). Elle vaut
  « Founder » pour COSMIC FOUNDER et reste vide pour les autres habilitations.
  - Le code `COSMIC_FOUNDER` ne change pas (règle 14), et le `nom` non plus.
  - Les écrans de gestion gardent donc un nom qui distingue les deux
    habilitations.
  - Les tests et `test:ecrans` qui cherchent « COSMIC FOUNDER » restent
    valables.
- **B : retirer l'unicité du nom.** Deux habilitations s'appelleraient
  « Founder » jusque dans l'écran des habilitations. Personne ne les
  distinguerait au moment d'attribuer, ce qui revient à confier une
  habilitation qui porte toutes les clés en croyant en donner une autre. **À
  éviter.**

Ce qui suit décrit la voie A.

**La règle d'affichage**, écrite une fois (`nomDHabilitationAffiche`, calculée
**côté serveur**, jamais cachée par un écran seul, règle 15) :

1. Le nom montré est `nomAffiche` s'il existe, sinon `nom`. COSMIC FOUNDER
   s'affiche donc « Founder », avec toutes ses permissions et son verrou.
2. Pour le compte créateur, et **seulement si celui qui regarde porte
   `GERER_UTILISATEURS`**, on ajoute « ★ » avec l'info-bulle « Créateur du
   CRM ». Pour tout autre lecteur, le serveur n'envoie ni l'étoile ni
   l'info-bulle : elles ne sont pas dans la page, même cachées.
3. **Écran des habilitations** (`GERER_HABILITATIONS`) : il montre le nom
   d'affichage **et** le nom de gestion. Exemple :
   « Founder — COSMIC FOUNDER · verrouillée · 63 permissions ». Chaque
   permission reste listée et cochée, comme aujourd'hui. Les listes qui
   servent à **attribuer** une habilitation (invitation, fiche utilisateur)
   montrent aussi les deux, pour qu'on ne confonde jamais les deux « Founder ».
4. **Journal** : chaque changement d'habilitation garde le nom de gestion
   (« COSMIC FOUNDER »), et le renommage d'affichage lui-même se journalise.
   Le nom est sobre, les droits ne sont pas masqués.

**Où le nom d'une habilitation s'affiche aujourd'hui.** C'est vérifié dans le
code :

- Mon profil (en haut à droite, sa propre habilitation seulement) ;
- Administration › Utilisateurs (liste et invitation, `GERER_UTILISATEURS`) ;
- Administration › Organigramme (`GERER_ORGANIGRAMME`) ;
- Administration › Habilitations (`GERER_HABILITATIONS`) ;
- et un repli dans les indicateurs qualité : le « pilote » d'un indicateur
  est désigné par son intitulé de poste, sinon par le nom de son habilitation.

**Aucun écran du tableau de bord n'affiche une habilitation.** Le Founder et
le Business Manager n'ont ni `GERER_UTILISATEURS`, ni `GERER_ORGANIGRAMME`, ni
`GERER_HABILITATIONS`. Ils n'ouvrent donc ni l'organigramme ni une fiche
d'utilisateur, aujourd'hui comme demain.

#### 5.4.3 Ce que voit chacun

Admin CRM porte toutes les permissions (section 5.3, décision du
09/12/2026), donc `GERER_UTILISATEURS`, `GERER_HABILITATIONS`,
`GERER_ORGANIGRAMME` et `VOIR_JOURNAL`.

| Écran | Business Manager | Founder associé | Admin CRM (et Louis) |
|---|---|---|---|
| **Organigramme** | N'y a pas accès (tuile absente, adresse « introuvable ») | N'y a pas accès | Louis apparaît « Louis Dubarry — **Founder ★** » ; survol de l'étoile : « Créateur du CRM ». Les gestes sur sa fiche (responsable, sociétés, réattribution) sont grisés, avec la raison |
| **Fiches utilisateur** (Administration › Utilisateurs) | N'y a pas accès | N'y a pas accès | Ligne de Louis : « **Founder ★** », info-bulle « Créateur du CRM ». La liste d'habilitations montre « Founder — COSMIC FOUNDER » et « Founder ». Désactiver, changer l'habilitation, organiser un départ, anonymiser : grisés pour Louis, et refusés par le service si on force |
| **Mon profil** (sa propre fiche) | « Business Manager » | « Founder » | Admin CRM : « Admin CRM ». **Louis** voit « Founder ★ » (il porte `GERER_UTILISATEURS`), et le bouton « Lever la protection de créateur » |
| **Habilitations** | N'y a pas accès | N'y a pas accès | « Founder — COSMIC FOUNDER · verrouillée », toutes ses permissions listées ; et « Founder », celle des associés, à côté |
| **Tableau de bord** (Ma journée, blocs, « Mon équipe », grille) | Aucune habilitation affichée. Louis, s'il apparaît, n'est qu'un nom | Idem. Dans « Mon équipe » (portée groupe), Louis est une ligne à son nom, **sans** « Founder » ni étoile | Idem : le tableau de bord ne montre aucune habilitation, donc pas d'étoile |
| **Indicateurs qualité** (pilote d'un indicateur) | N'y a pas accès | Si Louis pilote un indicateur sans intitulé de poste renseigné : « **Founder** » (aujourd'hui, « COSMIC FOUNDER »), sans étoile | Idem, sans étoile : l'étoile ne vit que dans les écrans de gestion des personnes |
| **« Voir comme »** | — | — | L'Admin CRM ne peut pas « voir comme » Louis. En « voir comme » un Business Manager, il voit ce que voit ce Business Manager, donc pas d'étoile |
| **Journal des modifications** | — | — | Louis et l'Admin CRM (`VOIR_JOURNAL`, règle 53 à mettre à jour). Ils y lisent le nom de gestion « COSMIC FOUNDER » et la levée ou la remise de la protection |

**Ce que montre ce tableau** : pour un Business Manager ou un Founder associé,
Louis est un nom, et « Founder » là où une habilitation apparaît. L'étoile ne
s'affiche qu'à qui gère les personnes, qui a besoin de savoir que ce compte ne
se touche pas.

#### 5.4.4 Ce que le lot devra mettre à jour

- AGENTS.md :
  - règle 15 (le refus du créateur, à côté du verrou de l'habilitation) ;
  - règle 31 (une quatrième garde à côté de `refusDernierFondateur`) ;
  - règle 61 (le nom d'affichage).
  Partout ailleurs, « COSMIC FOUNDER » reste le nom de gestion et ne change
  pas.
- `REFERENCES_A_UN_UTILISATEUR` : n'est pas touché (aucune relation nouvelle).
- Les tests :
  - `tests/services/utilisateurs.test.ts` : chaque geste refusé à un second
    COSMIC FOUNDER posé en base, et permis une fois la protection levée ;
  - le tableau de l'articulation ci-dessus, ligne par ligne ;
  - `test:ecrans` : un nouveau contrôle, où l'étoile est **absente** du HTML
    pour un Business Manager et pour un Founder, et **présente** pour qui
    gère les utilisateurs.

---

## 6. La liste à cocher

**Avant le transfert**
- [ ] Vérifier que l'« associé » du socle et des inscriptions Entra est Jérémy (1.1, 1.2)
- [ ] Relever à qui appartient la clé Flunter (1.1)
- [ ] Relever les destinataires des alertes Azure et le budget (1.5)
- [ ] Décider si Jérémy reçoit une copie des deux clés vitales (1.2)

**Le transfert** (section 2, hors heures de bureau)
- [ ] 1. Organisation `Vectio` créée (Free)
- [ ] 2. Réglages de l'organisation
- [ ] 3. Login et identifiant numérique notés
- [ ] 4. Dépôt transféré ; environnements et variables présents
- [ ] 5. Les deux identifiants fédérés mis à jour
- [ ] 6. Nouveau jeton ; Cloud Shell et Mac repointés
- [ ] 7. Applications GitHub réinstallées sur l'organisation
- [ ] 8. « Déploiement recette » vert
- [ ] 9. Docs corrigées (1.7), sur une branche

**Les accès de Jérémy** (section 3)
- [ ] GitHub : membre de `Vectio`, *Write* sur `VECTIO-CRM`
- [ ] Azure : Lecteur, Contributeur de site web ×2, Agent des secrets (recette)
- [ ] Entra : co-propriétaire des trois inscriptions
- [ ] Supabase : Developer (recette), Read-only (production)
- [ ] Anthropic : Developer
- [ ] SharePoint : Membre du site du CRM
- [ ] CRM : invité, habilitation Founder en attendant Admin CRM
- [ ] Poste installé, suite complète au vert, `/debut-de-session` fait

**Les décisions de Louis**
- [ ] Les règles qui changent de titulaire (4.3)
- [x] Admin CRM : **toutes les permissions**, sans exception (utilisateurs, habilitations, organigramme, réglages, modèles, qualité, finance, salaires, variable, journal et traces, RGPD, travail commercial) ; seule limite, le verrou du compte créateur (5.3) — décidé le 09/12/2026
- [x] **Deux** habilitations distinctes : Admin CRM ≠ COSMIC FOUNDER (5.3) — décidé le 09/12/2026
- [x] Admin CRM s'attribue, se modifie et se retire par **Louis seul** (compte créateur). Jérémy gère tous les autres utilisateurs et habilitations, mais ne peut ni s'attribuer, ni donner, ni retirer Admin CRM (5.3) — décidé le 09/12/2026
- [x] Le verrou du COSMIC FOUNDER : remplacé par le compte créateur protégé (5.4)
- [ ] Qui fait l'export de secours mensuel de la production (1.6)
- [x] Compte créateur protégé : **oui**, tel que décrit (5.4.1) ; si Louis perd son compte Microsoft, seul le geste de secours en base peut le désactiver (EXPLOITATION, section 5, « La procédure de secours ») — décidé le 09/12/2026
- [x] Les deux conséquences sont connues et acceptées : Louis reste le seul COSMIC FOUNDER, et la commande de secours sera complétée — décidé le 09/12/2026
- [x] Renommage : **voie A** — nom d'affichage « Founder », nom en base inchangé, « Founder — COSMIC FOUNDER » à l'attribution (5.4.2) — décidé le 09/12/2026
- [x] COSMIC FOUNDER ne s'attribue **jamais** depuis l'écran : interdiction gardée ; Jérémy reçoit **Admin CRM** (5.4.1, 5.3) — décidé le 09/12/2026

- [x] Désactiver, faire partir ou anonymiser un porteur d'Admin CRM : **Louis seul** (compte créateur), pour qu'on ne puisse pas lui retirer l'habilitation par un détour (5.3) — décidé le 09/12/2026
- [x] Si Louis est indisponible, seul le geste de secours en base peut retirer Admin CRM : accepté (5.3) — décidé le 09/12/2026

**À décider plus tard** (hors de cette passation)
- [ ] La latitude des Founders dans leur métier — reportée par Louis le 09/12/2026, non traitée ici

**À coder ensuite** (un lot, sur une branche, avec ses tests)
- [x] Le compte créateur protégé, le nom d'affichage et l'étoile (5.4) — codé le 09/12/2026, la marque reste à poser en base par Louis (`--marquer-createur`)
- [x] Compléter la commande de secours : désactiver un compte perdu et lever la protection de créateur, en base, sans SQL à la main ; et sa fiche dans EXPLOITATION (5.4.1) — codé le 09/12/2026
- [x] Corriger EXPLOITATION section 5 : Louis est le seul COSMIC FOUNDER, par décision ; « être deux » ne vaut plus (5.4.1) — fait le 09/12/2026
- [x] L'habilitation Admin CRM (toutes les permissions), son test « porte tout le catalogue », `refusSurAdminCrm` (Louis seul la donne, la modifie, la retire, et désactive, fait partir ou anonymise qui la porte), les règles 49, 53, 54, 55, 60, 76 et leurs tests (5.3) — codé le 09/12/2026. Précision de Louis du même jour : PAS rattachée au Groupe d'office, on la rattache à la main
- [x] Fermer la faille d'Admin CRM : les **permissions réservées** (finance, rémunérations, variable, journal et traces, suppression, exports, RGPD, Claude, réservations, conseils de direction, habilitations, utilisateurs, « voir comme ») ne se composent, ne se modifient, ne se dupliquent et ne s'attribuent que par Louis ; Founder et Business Manager livrés restent gérables par un Admin CRM dans leur socle (5.3) — codé le 09/12/2026, **liste validée par Louis le 09/12/2026**, les quatre ajouts compris (RGPD ; utilisateurs ; « voir comme » ; explorateur, rapprochement et synchronisation) ; l'exception Founder / Business Manager est gardée : un Admin CRM les attribue tels qu'ils sont livrés
- [ ] Attribuer Admin CRM à Jérémy — geste de Louis, depuis l'écran, une fois la marque de créateur posée
