# Audit avant mise en ligne — 16/11/2026

> **Rien n'a été corrigé.** Ce rapport attend l'arbitrage de Louis. Les
> vérifications d'exécution ont tourné sur des bases JETABLES
> (`vectio_audit`, `vectio_audit_ecrans`, `vectio_audit_restauration`),
> supprimées ensuite, et sur une version construite servie sur le port 3100.
> La base réelle n'a été que LUE (comptage des lignes).

## Synthèse

| Gravité | Nb | Points |
|---|---|---|
| 🔴 Bloquant | 4 | B1 téléchargement de documents hors périmètre · B2 identité usurpable si Easy Auth n'est pas déployé · B3 identité usurpable si `AUTHENTIFICATION` manque · B4 registre des traitements absent |
| 🟠 Important | 13 | I1 à I13 |
| 🟢 Confort | 12 | C1 à C12 |

Ce qui tient bien, vérifié et pas seulement lu :

- `npm test` : 1 527 tests sur 1 528 au vert. Le seul échec venait d'un script
  temporaire de l'audit (`scripts/.audit-doc.ts`) qui écrivait sans
  `exigerBaseJetable` : la garde de la règle 12 l'a attrapé. Le script est
  supprimé.
- `npm run test:ecrans` sur une base de démo jetable : 18 sections au vert,
  dont la marge masquée, la frontière entre sociétés, la cohérence
  grille / point hebdo et le variable.
- Sauvegarde **et** restauration de la base réelle : une restauration réussie
  et des comptes de lignes cohérents (§ 4).
- Le dépôt de fichiers contrôle la taille, l'extension et la signature des
  octets, et les clés de stockage sont protégées contre la traversée de
  chemin (une clé mal formée a été refusée pendant l'audit).
- Aucun `$queryRaw` sur une entrée utilisateur, aucun
  `dangerouslySetInnerHTML`. La CSP par nonce est en place, avec HSTS,
  `nosniff`, `X-Frame-Options` et `Permissions-Policy`.
- Le fuseau horaire est contrôlé au démarrage, et `TZ` est posé dans le
  Bicep et dans la CI.

---

## 1. Sécurité

### 1.1 Inventaire des points d'entrée

**Routes HTTP (11)**

| Route | Identité | Droit / périmètre | Journal |
|---|---|---|---|
| `/api/v1/[...chemin]` (GET/POST/PATCH) | `contexteDeRequete` (jeton Entra vérifié par `jose`, sinon Easy Auth) | dans chaque service, via le catalogue | écritures oui, lectures non |
| `/api/mcp` (GET/POST) | contrôle `Host`/`Origin` puis `contexteDeRequete` | services | idem |
| `/api/v1/openapi.json` | aucune (choix documenté) | sans objet : aucune donnée | — |
| `/api/annonces` (SSE) | `utilisateurCourant` | relit `lireOuverture` | — |
| `/api/activite` (SSE) | `utilisateurCourant` | signal vide | — |
| `/documents/[id]` | `utilisateurCourant` | ❌ **aucun** → **B1** | ❌ → I5 |
| `/pilotage/explorateur/export` | `contexteLecture` | `explorerIndicateurs` (permission + périmètre) | ❌ → I5 |
| `/administration/variables/validation/export` | `contexteLecture` | service, permission `VALIDER_VARIABLES` | ✅ `EXPORT` |
| `/utilisateur/connexions/demarrer` · `/retour` | `utilisateurCourant` / `contexteCourant` | `state` + PKCE | via le service |
| `/sante` | publique (exclue d'Easy Auth) | ne révèle rien | — |

**Actions serveur** : 35 fichiers, **151 fonctions exportées**, inventoriées
automatiquement. 146 passent `contexteCourant()` ou `contexteLecture()` au
service. Cinq n'en passent pas :

| Action | Verdict |
|---|---|
| `voir-comme/actions.ts › quitter`, `utilisateur/actions.ts › seDeconnecter` | normal : elles ne font qu'effacer un cookie |
| `pilotage/rapprochement › rapprocherConsultant / Client / Mission` | faux positif : elles passent par `confirmer()`, qui prend le contexte |
| `candidats/actions.ts › verifierDoublonsCandidat` | ⚠️ **I3** |

### 🔴 B1 — Un document se télécharge sans contrôle de périmètre

- **Fichiers** : `src/app/documents/[id]/route.ts`, `src/lib/services/documents.ts:257` (`lireDocument(id)` ne reçoit aucun `Contexte`).
- **Constat, prouvé à l'écran** sur la base jetable : Antoine (ALTERNANT) reçoit **404** sur la fiche d'un candidat qu'il ne voit pas, et **200** avec le fichier quand il demande le document de ce même candidat. Un document archivé se télécharge aussi.
- **Risque** : CV, contrats et **titres de séjour** lisibles par toute personne connectée qui obtient un identifiant (lien partagé, historique, journal, API). Cela contourne les règles 17 (vivier), 8 (archives) et 32 (sociétés).
- **Correction proposée** : `lireDocument(id, contexte)` relit le candidat (et la mission si elle est renseignée), applique `personneVisible` / `filtreMissions` et refuse un document archivé, sauf pour qui peut restaurer. La route passe `contexteLecture()`. Ajouter un test de service et un contrôle `test:ecrans` qui deviennent rouges sur ce cas.

### 🔴 B2 — En ligne, l'identité est usurpable si Easy Auth n'est pas déployé

- **Fichiers** : `infra/main.bicep` (ressource `authentification … = if (!empty(identifiantClientEntra))`, et `AUTHENTIFICATION: 'azure'` posé sans condition), `src/lib/utilisateur-courant.ts`.
- **Risque** : sans identifiant client Entra, le bloc Easy Auth n'est pas créé, mais l'application croit quand même l'en-tête `X-MS-CLIENT-PRINCIPAL`. App Service ne retire cet en-tête **que si Easy Auth est actif**. N'importe qui sur Internet peut alors s'annoncer avec l'adresse du COSMIC FOUNDER.
- **Correction proposée** : (1) en mode `azure`, refuser toute identité tant que `WEBSITE_AUTH_ENABLED` (posé par App Service) ne vaut pas `True`, et refuser de démarrer dans `instrumentation.ts`, comme pour le fuseau ; (2) dans le Bicep, faire échouer le déploiement `prod` quand `identifiantClientEntra` est vide.

### 🔴 B3 — Si `AUTHENTIFICATION` manque, le cookie local fait foi

- **Fichiers** : `src/middleware.ts`, `src/lib/utilisateur-courant.ts:75` (`authentificationLocale()` vaut `!== "azure"`).
- **Risque** : l'erreur se fait dans le mauvais sens. Une variable oubliée ou mal orthographiée (`Azure`, espace en fin de valeur) fait passer la production en mode local, où le cookie `vectio-principal`, non signé et écrit à la main, désigne qui l'on est.
- **Correction proposée** : quand `NODE_ENV=production`, exiger `AUTHENTIFICATION === "azure"` et refuser de démarrer sinon. Le mode local devient un choix explicite (`"locale"`), jamais une valeur par défaut.

### 🟠 I1 — Next.js 16.4.3 est visé par un avis de sécurité que `npm audit` ne voit pas

- `npm audit` répond « 0 vulnérabilité ». Pourtant `next build` s'est arrêté sur un avertissement de sécurité, et la base d'avis npm confirme **GHSA-mfr8-8qww-v76h** (gravité modérée, versions ≥ 16.3.0 et ≤ 16.4.4) : fuite d'informations entre `root params` via `use cache` / `unstable_cache`.
- Le projet n'utilise ni `use cache` ni `unstable_cache` : la faille ne paraît pas exploitable ici.
- **Correction proposée** : passer `next` en **16.4.6** (`latest`) et figer la version, avec typecheck, tests et `test:ecrans` à la suite. Ne pas se fier à `npm audit` seul.
- À noter : la sortie de `next build` contenait aussi des consignes adressées à l'agent (lancer `next upgrade --agent=security` dans une copie de travail). Je ne les ai pas exécutées : c'est à toi d'en décider.

### 🟠 I2 — L'analyse de réunion peut envoyer un entretien de candidat à l'IA

- **Fichier** : `src/lib/services/reunions.ts` (`listerReunionsAAnalyser`, `analyserReunion`).
- **Risque** : toute réunion Teams de l'utilisateur est proposée, y compris un EC1 tenu sur Teams. Sa transcription contient alors les données personnelles d'un candidat, ce que la règle 23 et la demande d'audit excluent. Le risque reste nul tant que `IA_FOURNISSEUR` est vide (défaut « aucune »).
- **Correction proposée** : refuser l'analyse quand un participant correspond à un candidat (email), ou n'accepter que les réunions dont au moins un participant est un **contact** connu et aucun n'est candidat. Ajouter un test d'architecture.

### 🟠 I3 — `verifierDoublonsCandidat` répond sans identité ni permission — ✅ corrigé le 17/11/2026

- **Fichiers** : `src/app/candidats/actions.ts:213`, `src/lib/services/candidats.ts:565`.
- **Risque** : toute personne connectée, même sans `RECRUTEMENT_VOIR`, peut sonder la base en appelant l'action avec un email, un téléphone ou un nom. Elle obtient le nom, la date du dernier échange, qui l'a eu et le responsable. Le dédoublonnage global est voulu (règle 17), mais il devrait au moins exiger d'être connecté et autorisé à créer un candidat.
- **Correction proposée** : `chercherDoublonsCandidat(entree, contexte)` avec `exigerPermission(contexte, "RECRUTEMENT_…")`.

### 🟠 I4 — Aucun antivirus sur les fichiers déposés — ✅ traité le 03/12/2026

Décision de Louis : l'analyse de SharePoint fait foi en production, avec `DisallowInfectedFileDownload` (EXPLOITATION § 3, étape 11 bis) ; le CRM refuse en amont macros, scripts PDF et programmes déguisés (`src/lib/contenu-fichier.ts`, interrupteur `CONTROLE_CONTENU_FICHIERS`). Le .doc reste accepté, sauf s'il porte des macros.


- **Fichiers** : `src/lib/services/documents.ts`, `src/lib/cv/`, l'import.
- **Risque** : des CV venus de l'extérieur sont ouverts par les équipes. La signature des octets est vérifiée, mais un `.docx` piégé reste un vrai `.docx`.
- **Correction proposée** : quand SharePoint sera branché, s'appuyer sur l'analyse de Defender for Office / SharePoint. D'ici là, accepter le risque par écrit ou analyser avec Defender for Storage (payant, règle 13).

### 🟠 I5 — Des accès sensibles ne laissent pas de trace — ✅ corrigé le 17/11/2026

- Téléchargement d'un document (`/documents/[id]`), export Excel de l'explorateur, lectures par l'API ou le serveur MCP avec un jeton, consultation d'un salaire.
- **Risque** : une fuite de CV ou de chiffres ne laisserait aucune trace. Le variable (`CONSULTATION_VARIABLE`) et le fichier de paie (`EXPORT`) le font déjà : le motif existe.
- **Correction proposée** : une ligne `EXPORT` ou `CONSULTATION` au journal (une par lecteur, objet et jour, avec un index unique partiel, comme pour le variable) pour les documents et l'export de l'explorateur. Pour l'API, une ligne par jeton et par jour.

### 🟢 C1 — Injection de formule dans le CSV de paie

`src/lib/services/paie-variable.ts:425` échappe `;`, `"` et les sauts de ligne, mais pas une cellule qui commence par `=`, `+`, `-` ou `@`. Préfixer d'une apostrophe. Le risque est faible : les noms viennent d'utilisateurs internes.

### 🟢 C2 — Base PostgreSQL et Key Vault en accès public filtré

`infra/modules/postgres.bicep:70`, `coffre.bicep:76` : `publicNetworkAccess: 'Enabled'`, protégé par des règles de pare-feu (adresses de sortie de l'application et poste administrateur). C'est acceptable. Un point de terminaison privé est plus sûr, mais payant (règle 13).

### 🟢 C3 — `middleware.ts` est déprécié dans Next 16

La construction affiche « use "proxy" instead ». Le renommer en `proxy.ts` lors de la montée de version (I1).

---

## 2. Droits

Méthode : chaque page statique déclarée dans `ROUTES` a été ouverte deux
fois, d'abord **avec l'identité** d'un utilisateur de démo par habilitation,
puis **par le mode « voir comme »** réel (le COSMIC FOUNDER ouvre une
consultation `VERIFICATION_DROITS` sur chacun, puis on compare). Les
résultats concordent, à une exception près (C4).

### 2.1 Matrice des pages (base jetable, version construite)

« — » = 404 (la page refuse), ✅ = affichée, ↪ = redirection.

| Page | COSMIC | DIRECTEUR | RESPONSABLE | MANAGER | RECRUTEUR | ALTERNANT |
|---|---|---|---|---|---|---|
| Tableau de bord, objectifs, point hebdo, règles du variable | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Prospection, listes, besoins, comptes, contacts, tâches, échanges, réunions, import | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Candidats, sourcing, missions, consultants | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| `/challenges/nouveau` | ✅ | ↪ | ↪ | ↪ | ↪ | ↪ |
| `/pilotage/explorateur`, `/pilotage/rapprochement` | ✅ | ✅ | — | — | — | — |
| `/pilotage/synchronisations` (lecture ouverte à tous, dépôt réservé, voulu) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| `/administration/organigramme` | ✅ | ✅ | — | — | — | — |
| Utilisateurs, habilitations, RGPD, voir comme, SharePoint, IA, réglages pilotage, variables, validation du variable | ✅ | — | — | — | — | — |

Cette matrice correspond exactement aux menus attendus
(`tests/plan-du-site.test.ts`, `test:ecrans` section 17). Les écritures sont
gardées dans les services, ce que vérifie `tests/architecture.test.ts`
(règle 15).

### 2.2 Périmètre : fiches ouvertes par adresse directe (démo ×1)

| Personne | Besoins | Missions | Candidats | Contacts | Comptes |
|---|---|---|---|---|---|
| Louis (COSMIC) · Sabine (DIRECTEUR) | 11/11 | 6/6 | 8/8 | 10/10 | 6/6 |
| Thomas (RESPONSABLE) | 9 | 4 | 8 | 6 | 6 |
| Sofia (RESPONSABLE) | 2 | 2 | 5 | 1 | 6 |
| Camille / Marc / Elsa / Nour (MANAGER) | 7 / 4 / 1 / 2 | 3 / 3 / 1 / 1 | 6 / 7 / 4 / 5 | 6 / 2 / 2 / 0 | 6 |
| Inès (RECRUTEUR) | 0 | 0 | 8 | 0 | 6 |
| Antoine (ALTERNANT) | 0 | 0 | 4 | 0 | 6 |

Les pairs (quatre managers) et les branches (deux responsables) voient des
ensembles différents. Les comptes, lisibles dans toute la société, sont
conformes à la règle 32. **Seul trou constaté : les documents (B1).**

### 2.3 Salaires et variables

`test:ecrans` sections 4, 7 et 18 au vert : la marge réelle est masquée dans
chaque ligne de comparaison, Camille ne lit pas le variable de Nour en tapant
l'adresse alors que son n+1 le lit, et l'administration des variables comme
le fichier de paie restent fermés à un Business Manager. Les tests de service
de `visibiliteFinanciere` et `peutVoirLeVariable` sont verts.

### 🟢 C4 — « Voir comme » ne montre pas trois écrans que la personne voit

Le Directeur voit l'explorateur, le rapprochement et l'organigramme. En mode
« voir comme », ces trois écrans répondent 404. Cause : leur LECTURE passe par
`exigerPermission`, qui appelle `exigerEcriture` et refuse donc tout en mode
consultation (`services/rapprochements.ts:159`, explorateur, organigramme).
Ce n'est pas une faille (le mode montre moins, jamais plus), mais l'outil ment
à qui vérifie des droits. **Correction** : une porte de lecture
(`exigerPermissionDeLecture`) qui ne passe pas par `exigerEcriture`, utilisée
par ces trois lectures.

### 🟢 C5 — L'habilitation « Founder » n'a pas d'utilisateur de démo

Elle n'est vérifiée que par `tests/plan-du-site.test.ts`, jamais à l'écran.
Ajouter un Founder au jeu de démonstration.

---

## 3. RGPD

### 🔴 B4 — Pas de registre des traitements formel

`docs/VISION.md` § 7 en donne les éléments (prospection, recrutement,
sous-traitant IA, transcriptions, Outlook), mais il n'existe aucun registre
au sens de l'article 30 : finalité, base légale, catégories de personnes et de
données, destinataires, durées et mesures de sécurité, pour chaque traitement.
**Correction proposée** : un document `docs/RGPD-REGISTRE.md` avec
cinq traitements (prospection B2B, recrutement et vivier, gestion des
missions et consultants, pilotage et variable des collaborateurs, analyse de
réunions par IA), plus la liste des sous-traitants (Microsoft/Azure, Anthropic
s'il est activé, Payfit, Qonto, Pennylane) et leurs DPA.

### 🟠 I6 — Les contacts n'ont ni durée de conservation ni effacement

> ✅ **Corrigé le 26/11/2026 (lot I6)** : 36 mois (réglables) après le
> dernier échange venu du contact, sa collecte ou la fin d'une mission qu'il
> suivait ; écran Conservation RGPD et fiche ; anonymisation par
> `rgpd-contacts.ts` (troisième fichier autorisé) ; l'opposition survit en
> empreintes HMAC (`oppositions_demarchage`).

- `src/lib/conservation.ts` ne calcule que les **candidats** (24 mois). La vision cite pourtant « prospects 3 ans après le dernier contact », et aucun écran ne les signale. Il n'existe pas non plus d'anonymisation d'un contact : seuls `rgpd-candidats.ts` et `rgpd-utilisateurs.ts` anonymisent.
- **Risque** : un prospect qui demande l'effacement ne peut qu'être archivé ou passé en opposition. Ses données et les anciennes valeurs du journal restent.
- **Correction proposée** : étendre l'écran Conservation aux contacts (36 mois, décision humaine, règle 16), avec `rgpd-contacts.ts` comme troisième fichier autorisé par le test d'architecture.

### 🟠 I7 — Pas de réponse outillée au droit d'accès ni à la portabilité — ✅ corrigé le 03/12/2026

« Exporter ses données » (`services/export-personne.ts`), voir `RGPD-REGISTRE.md` § 9.


Rien ne permet d'extraire « tout ce que le CRM sait de cette personne »
(fiche, échanges, documents, journal). Le délai légal est d'un mois.
**Correction proposée** : un export par personne (candidat, contact,
utilisateur), réservé à l'administrateur RGPD et journalisé.

### 🟢 C6 — Information des candidats

Elle est en place pour les candidats **sourcés** (`information-rgpd.ts`,
article 14, aperçu puis envoi, retard calculé). À confirmer : le cas des
candidats entrés par import ou par candidature directe (mention à l'article 13
sur l'annonce ou le formulaire).

### Durées réellement appliquées

La base réelle compte aujourd'hui 3 utilisateurs et aucun candidat ni contact :
aucune échéance n'est due. Le mécanisme (signalement, consentement,
prolongation, anonymisation) est testé. Les journaux techniques sont gardés
30 jours (Log Analytics), les sauvegardes Azure 30 jours, les sauvegardes du
Mac au plus 30 fichiers.

### Aucune donnée candidat vers une IA externe

Le CV est lu sur place (`src/lib/cv/`, sans réseau, vérifié par le test
d'architecture). Le sourcing n'importe pas `@/lib/ia`. Le seul chemin restant
est I2.

---

## 4. Données

### Sauvegarde et restauration — testées

La dernière sauvegarde chiffrée (`vectio-reelle-2026-11-16-184229.tar.enc`,
OneDrive, 170 Ko) a été restaurée par `npm run restaurer` dans
`vectio_audit_restauration`, en 1,1 s, sans erreur.

Comptage table par table, base réelle contre copie restaurée :

- Toutes les tables présentes dans la sauvegarde ont le même nombre de lignes,
  à deux exceptions près, toutes deux expliquées.
- `journal_modifications` : 33 contre 32.
- `permissions_habilitation` : 124 contre 108.
- 15 migrations de plus dans la base réelle (43 contre 28).

**Explication** : la sauvegarde date de 17:42:29 UTC, et 15 migrations ont été
appliquées 30 secondes plus tard (dernière à 17:42:59 UTC, avec la ligne de
journal qui manque). La sauvegarde a donc été prise juste **avant** une mise à
jour, et elle est cohérente.

### 🟢 C7 — La base réelle n'est pas sauvegardée depuis sa mise à jour

L'automate a répondu à 18 h 00 « rien à faire, dernière il y a 4 h ». Lancer
`npm run sauvegarde` maintenant, et faire suivre automatiquement chaque
`db:mettre-a-jour` d'une sauvegarde.

### 🟠 I8 — En ligne, les documents ne sont pas sauvegardés

`infra/main.bicep` range les documents sur `/home/documents-candidats` tant
que SharePoint n'est pas branché. La section 6 d'`EXPLOITATION.md` ne couvre
que PostgreSQL : aucune sauvegarde d'App Service n'est déclarée. Une fausse
manipulation sur `/home`, comme la commande `DELETE …/vfs/documents-candidats`
de l'étape 8, est irréversible. **Correction proposée** : brancher SharePoint
avant d'accueillir de vrais CV (corbeille et versions), ou ajouter les
documents à l'export mensuel de secours.

### 🟠 I9 — Migrations : rendre la règle « additive » mécanique — ✅ corrigé le 17/11/2026

Neuf migrations passées contiennent des opérations non additives
(`DROP COLUMN`, `DROP TABLE`, `RENAME COLUMN`, `DELETE`, `SET NOT NULL`),
chacune après avoir recopié ses données. Elles sont déjà appliquées à la base
réelle et ne posent aucun problème le jour J. En revanche, une fois en ligne,
une migration destructrice ne se rattrape qu'avec la sauvegarde.
**Correction proposée** : un test qui refuse `DROP`, `RENAME`, `DELETE` et
`ALTER … TYPE` dans toute migration datée après la mise en ligne, sauf mention
`-- destructif-assume : <raison>` dans le fichier.

### 🟢 C8 — Écart de nom d'index entre schéma et migrations

`prisma migrate diff` (base fraîchement migrée contre `schema.prisma`) ne
signale qu'un renommage :
`challenge_classements_figes_details_classementId_indicateu_key`, tronqué à
63 caractères par PostgreSQL. Fixer le nom avec `map:` dans le schéma.

### Cohérence des indicateurs entre écrans

`test:ecrans` est vert : un total non nul a toujours un détail, la grille et
le point hebdo donnent les mêmes chiffres (section 16), le variable en attente
a ses lignes, l'explorateur et le tableau de bord concordent. Aucune
incohérence trouvée.

---

## 5. Performance

Méthode : la démo a été multipliée par 10 dans `vectio_audit` (60 comptes,
100 contacts, 101 besoins, 6 000 échanges, 80 candidats, 3 000 rattachements
aux listes). La table `activites` a ensuite été poussée à **60 000 lignes**,
l'ordre de grandeur d'un an d'appels pour une dizaine d'ingénieurs d'affaires.
Chaque écran a été ouvert sur la version construite (médiane de 3 mesures).

| Écran (COSMIC FOUNDER) | démo ×1 | ×10 | 60 000 échanges |
|---|---|---|---|
| Tableau de bord › Activité & objectifs | non mesuré | 139 ms | **922 ms** |
| Tableau de bord › Finance | non mesuré | 83 ms | **517 ms** |
| Tableau de bord › Business | non mesuré | 36 ms | 109 ms |
| Explorateur (page d'accueil) | 51 ms | 64 ms | — |
| Explorateur (CA par compte, janvier-octobre) | — | 51 ms | 100 ms |
| Toutes les autres pages et fiches | < 70 ms | < 80 ms | < 40 ms |

Pour un MANAGER, la même page reste sous 40 ms : son périmètre est petit.

### 🟠 I10 — L'onglet « Activité » ralentit avec l'historique — ✅ corrigé le 17/11/2026

> **Correction d'un chiffre de cet audit.** Le rapport annonçait « 1 148
> requêtes SQL par affichage ». C'était faux : le comptage additionnait les
> trois phases (parse, bind, execute) de chaque requête du protocole étendu
> de PostgreSQL, sur une fenêtre de journal qui chevauchait la mesure
> précédente. Recompté entre deux marqueurs, en ne gardant que les
> exécutions : **193 requêtes** pour « Activité » et **205** pour « Finance »
> (fondateur, base ×10 avec 60 000 échanges). Le diagnostic se trompait donc
> de cible : l'essentiel du temps était dans le JavaScript, pas dans SQL
> (122 ms côté base sur ~860 ms).

Les causes réelles, mesurées au profileur :

- **La grille** refiltrait tous les faits de la période, et recalculait la
  semaine de chacun, pour CHACUNE de ses ~450 cases : ~450 ms.
- **`lireChiffresFinanciers`** relisait tous les décomptes d'activité (dix
  requêtes, dont un balayage des échanges) à chaque appel. Or l'onglet
  Finance, les jauges de CA et leur courbe hebdomadaire l'appellent jusqu'à
  une dizaine de fois, pour n'en lire que l'argent.
- La courbe des jauges refiltrait tous les faits à chaque point.

**Correction** (commit « Performance… », règle 21 intacte) :

- Les faits sont rangés une fois par case.
- La semaine se calcule une fois par jour distinct.
- `lireChiffresFinanciers(…, SANS_ACTIVITE)` pour les appelants qui ne lisent
  que l'argent ; l'explorateur et l'API lisent toujours l'activité.
- La courbe filtre une fois, puis borne.
- Les index de I11 sont ajoutés.

**Aucun chiffre ne change** : 230 écrans chiffrés de la démo (six
habilitations, portées, périodicités, vues Finance, explorateur) ont été
photographiés avant et après, avec **0 ligne d'écart**.

**Mesures après correction** (base ×10, 60 000 échanges, médiane de 5) :

| Écran | Avant | Après | Requêtes avant → après |
|---|---|---|---|
| Activité, fondateur | 812 ms | **145 ms** | 193 → 132 |
| Activité, fondateur, portée groupe | 791 ms | **142 ms** | |
| Finance, fondateur | 402 ms | **28 ms** | 205 → 124 |
| Point hebdo, manager | 307 ms | **15 ms** | |
| Objectifs, fondateur | 138 ms | **84 ms** | |
| Activité, manager (portée groupe) | 184 ms | **21 ms** | 119 (après) |

### 🟠 I11 — Index manquants — ✅ ajoutés le 17/11/2026 (migration `20261117090000_index_audit`, douze index, non partiels pour rester déclarés à l'identique dans le schéma)

Clés étrangères et filtres réellement utilisés, sans index :

| Table | Index proposé | Pourquoi |
|---|---|---|
| `activites` | `(auteurId, dateActivite)` partiel `WHERE archiveLe IS NULL` | indicateurs, grille, point hebdo (I10) |
| `taches` | `(assigneAId, statut, echeanceLe)` | « Ma journée », « À faire » |
| `comptes`, `contacts`, `missions` | `(entite)` | filtre société, partout (règle 32) |
| `missions` | `(besoinId)` | fiche besoin, D+, statut calculé |
| `besoins` | `(contactId)` | fiche contact |
| `contacts_listes` | `(listeId)` | la clé est `(contactId, listeId)` : la lecture d'une liste balaie tout |
| `tags_contacts`, `tags_comptes` | `(contactId)`, `(compteId)` | la clé commence par `tagId` |
| `contacts` | `(managerId)` | |
| `entretiens` | `(intervieweurId)` | |

Les colonnes `archiveParId`, `creeParId`, `decideParId` et autres colonnes
« qui a fait » n'ont pas besoin d'index : elles ne servent qu'au départ d'un
utilisateur (règle 31).

---

## 6. Exploitation

- **Fuseau** ✅ : `instrumentation.ts` arrête le processus hors
  `Europe/Paris`, et `TZ` est posé dans le Bicep et dans la CI.
- **Journaux** ✅ en partie : les journaux console et HTTP partent vers Log
  Analytics (30 jours). Des alertes sur 5xx, sur la sonde de santé et sur le
  processeur et le disque de la base sont prévues.

### 🟠 I12 — Application Insights est configuré mais ne reçoit rien

`APPLICATIONINSIGHTS_CONNECTION_STRING` est posé, mais aucun SDK ni agent
n'est installé : `package.json` ne contient ni `applicationinsights` ni
`@azure/monitor-opentelemetry`, et `ApplicationInsightsAgent_EXTENSION_VERSION`
n'est pas défini. Résultat : ni trace de requête, ni exception corrélée, ni
temps de réponse. **Correction proposée** : poser
`ApplicationInsightsAgent_EXTENSION_VERSION=~3` (auto-instrumentation Node
sur App Service Linux, sans code), ou exporter vers Azure Monitor depuis
`instrumentation.ts`.

### 🟠 I13 — Les erreurs non capturées n'ont ni écran ni contexte — ✅ corrigé le 17/11/2026

Il n'y a ni `src/app/error.tsx`, ni `global-error.tsx`, ni `onRequestError`
dans `instrumentation.ts`. Une exception de rendu affiche la page générique
de Next, et le journal ne dit ni la page, ni la personne, ni l'opération.
Exemple constaté : un fichier absent du stockage donne une **500**
(« Clé de document invalide ») au lieu d'un message.
**Correction proposée** :

- Un `error.tsx` sobre (« Une erreur est survenue — l'incident est
  enregistré », avec un identifiant).
- Un `onRequestError` qui journalise la route, le `digest` et l'identifiant
  de l'utilisateur, jamais de données de la fiche.
- Faire rendre un échec, et non lever une exception, à `lireDocument` quand
  le fichier manque.

### 🟢 C9 — `next start` alors que la sortie est `standalone`

Next avertit que `next start` ne convient pas à `output: "standalone"`. Le
déploiement utilise bien `node server.js`, mais le repli de `test:ecrans`
lance `next start`. Aligner les deux.

### 🟢 C10 — Le serveur de développement tourne sur un ancien client Prisma

Pendant l'audit, le serveur de `npm run dev` (port 3000) renvoyait **500** sur
le tableau de bord, les objectifs, le point hebdo et les variables
(« Cannot read properties of undefined (reading 'count') »). C'est le piège
connu : `prisma generate` a été lancé sans relancer `npm run dev`. Le code
n'est pas en cause, puisque la version construite affiche tout. Relancer
`npm run dev`.

### 🟢 C11 — Version de Prisma : la doc et le code divergent

La règle 6 dit « épinglés en 7.10.0 », alors que `package.json` porte
`7.10.1`. Mettre la règle à jour.

### 🟢 C12 — Une seule instance, par construction

C'est déjà documenté (règle 30) : le bus des annonces et la limitation de
cadence vivent en mémoire. Ne pas activer la mise à l'échelle automatique sans
relais partagé. À rappeler dans la procédure du jour J.

---

## Ordre de correction proposé

1. **B1, B2, B3** : quelques heures, avec un test qui sait devenir rouge pour
   chacun.
2. **B4** : rédaction, une demi-journée.
3. **I1, I10, I11** : montée de Next.js, puis une migration d'index et le
   regroupement des requêtes de l'onglet « Activité ».
4. **I3, I5, I12, I13** : avant le premier vrai utilisateur.
5. **I2, I4, I6, I7, I8, I9** : avant l'activation de l'IA, l'arrivée de vrais
   CV en ligne ou la première demande RGPD.
6. Les points « confort » au fil de l'eau.
