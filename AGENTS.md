<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# VECTIO CRM — conventions du projet

> **Avant tout travail, lire `docs/VISION.md`** : vision produit, glossaire
> métier, feuille de route et hébergement cible. Les prompts de chaque lot sont
> dans `docs/PROMPTS-LOTS.md`.
>
> Et `docs/DECISIONS.md` pour ce qui n'est PAS tranché : décisions en attente,
> idées à l'étude, et la liste de ce qui est livré mais pas encore vérifié à
> l'écran. Ne pas y chercher ce qui est décidé — une ligne tranchée quitte ce
> fichier pour celui qui fait autorité sur son sujet.

## Langue

Code, commentaires, noms de variables, messages d'interface et de commit :
**tout est en français**. Le propriétaire du projet a été développeur mais ne
code plus au quotidien : les commentaires doivent expliquer le *pourquoi* d'une
décision, pas paraphraser le *quoi* du code.

## Règles à ne pas enfreindre

1. **Aucune couleur en dur** dans un composant. La charte vit dans
   `src/app/globals.css` sous forme de jetons (`bg-surface`, `text-texte-doux`).
   Seule exception admise : les couleurs choisies par l'utilisateur pour une
   étiquette ou une liste, appliquées en style en ligne — sur la bordure et
   le fond, JAMAIS sur le texte (un pastel tombe sous l'AA sur fond clair).

   **DEPUIS LE LOT 11a, DEUX THÈMES ET DEUX SOCIÉTÉS** : le serveur pose
   `data-theme` (clair par défaut, sombre, `systeme`) et `data-societe` sur
   `<html>`, et chaque jeton porte ses deux valeurs dans `light-dark()`. Les
   jetons se nomment par leur RÔLE (`marque` est un fond de bouton,
   `marque-texte` un texte d'accent, `sur-marque` le texte posé sur un
   bouton, `danger-doux` le fond d'un badge) ; la gamme `marque-50…900`
   n'existe plus. `tests/architecture.test.ts` refuse un `#hex`, un `rgb()`
   ou une classe de palette brute (`bg-white`, `text-red-500`) n'importe où
   dans `src/` hors de `globals.css` — exceptions nommées dans le test —, et
   vérifie le contraste AA de chaque couple texte / fond dans les QUATRE
   combinaisons. Un nouveau jeton qui porte du texte s'ajoute à ses
   `COUPLES`. La seule couleur littérale hors CSS est celle de la barre du
   navigateur (`src/lib/couleur-barre-navigateur.ts`), qu'un test confronte
   au jeton `fond`.

2. **Aucun `enum` Prisma, aucun tableau, aucun `Json` natif** dans le schéma.
   La base tourne sur PostgreSQL depuis le lot 3, mais elle doit rester
   portable : c'est cette discipline qui a réduit la bascule à une ligne. Les
   listes de valeurs vont dans `src/lib/referentiels.ts`. Une recherche
   textuelle passe par `contientTexte()` (`src/lib/utils.ts`), jamais par un
   `{ contains }` écrit à la main : PostgreSQL tient compte de la casse. Une
   saisie de plusieurs mots passe par `clausesRechercheMots` (même fichier,
   16/12/2026) : CHAQUE mot dans au moins un champ, ordre indifférent —
   « Jean Dupont » trouve Jean Dupont. Son résultat se pose sous `AND`.
   `rechercheMultiMots` (21/12/2026) en fait UNE clause (`{ AND }` ou `{}`) :
   Candidats, Consultants, Mode appel, membres d'une liste, Missions (et leur
   résumé de groupe), Utilisateurs et « Positionner un candidat » y passent
   (`tests/services/recherche-multi-mots.test.ts`, contrôle 118).
   **SANS ACCENTS** (18/12/2026) : « Neomi » trouve « Néomi ». PostgreSQL tient
   des colonnes GÉNÉRÉES en minuscules sans accents (`comptes.nomSansAccents`,
   `comptes.rechercheSansAccents`, `contacts.rechercheSansAccents`, migration
   `recherche_sans_accents`, sans extension) ; on les cherche avec
   `contientTexte(mot, SANS_ACCENTS)`, qui passe la saisie par `sansAccents` —
   la même table de correspondance, confrontée lettre par lettre à la base
   (`tests/services/recherche-sans-accents.test.ts`). Comptes & contacts, ⌘K
   et le Mode appel les lisent. **LES CANDIDATS AUSSI** (22/12/2026) :
   `candidats.rechercheSansAccents` (prénom, nom, email, titre, compétences,
   nationalité ; migration `recherche_sans_accents_candidats`), lue par la
   liste Candidats et les colonnes du pipeline — « metrologie » trouve
   « Métrologie » (`tests/services/candidats-recherche-sans-accents.test.ts`). Le code n'écrit JAMAIS ces colonnes ; elles
   sont hors de `CHAMPS_SUIVIS` (calculées depuis des champs journalisés).

3. **Toute donnée entrante est revalidée côté serveur** via Zod
   (`src/lib/validations.ts`), qu'elle vienne d'un formulaire ou d'un fichier.

4. **RGPD** : ne jamais retirer `source`, `dateCollecte` ou `optOut` du modèle
   Contact. Un contact `optOut` ne doit jamais être démarché, ajouté à une liste
   ou réactivé par un import.

   **L'OPPOSITION SURVIT À L'EFFACEMENT** (lot I6) : anonymiser un contact
   opposé garde des EMPREINTES HMAC-SHA256 de ses coordonnées et de son nom
   dans son entreprise (`oppositions_demarchage`,
   `src/lib/empreintes-opposition.ts`, clé `CLE_EMPREINTES_OPPOSITION` au
   coffre de chaque environnement). `chargerListeOpposition` /
   `refusSiOpposee` (`services/oppositions.ts`) les vérifient dans les imports
   de contacts et de signaux et dans `preparerCreationContact`. Une liste non
   vide qu'on ne sait pas lire (clé absente ou changée) fait REFUSER, jamais
   passer : toute nouvelle porte de création d'un contact la consulte. Seule
   sortie : un HOMONYME — le nom seul correspond, dans la même entreprise —,
   qu'un administrateur RGPD crée avec un motif journalisé (action
   `DECISION`, `verifierOpposition`) ; une adresse, un numéro ou un profil
   qui correspond n'a aucun recours. La clé du poste n'est JAMAIS celle de
   la production.

5. **Import non destructif** : une mise à jour par import ne remplit que les
   champs actuellement vides. Ne jamais écraser une saisie manuelle.
   **UN NUMÉRO ILLISIBLE N'EST PAS UNE SAISIE** (correctif du 14/12/2026) :
   pour `telephone`, `mobile` et `mobilePerso`, « à remplir » veut dire vide
   OU illisible — ce que `cleTelephone` rejette (« x » posé par un ancien
   import, numéro tronqué). Il se remplace par un numéro LISIBLE du fichier,
   journalisé et compté au bilan ; un numéro valide reste intouchable. Une
   seule fonction le décide, `champsACompleter` (`noyau-import.ts`), que les
   trois imports appellent.

   **LES PANELS DE PROSPECTION** (correctif du 25/11/2026,
   `src/lib/import/suivi-prospection.ts`, fiche « Importer un panel » de
   `docs/EXPLOITATION.md`, section 5 ter). La colonne « S » prime, la couleur
   de la ligne ne sert que si elle est vide, et le compte rendu compte les
   lignes classées par couleur seule. Un statut ne se pose que sur un contact
   encore « À contacter » ; DANGER pose l'opposition (règle 4) même sur une
   fiche travaillée. **UNE LIGNE « RDV » EST UN RENDEZ-VOUS, PAS UN STATUT**
   (22/12/2026, décision de Louis) : `EFFETS_SUIVI.RDV.rendezVous` fait
   consigner un P+ par `creerActivite` (`consignerRendezVousDuPanel`,
   `moteur-import.ts`) au nom du BM de la ligne — à défaut le porteur de la
   fiche, puis qui importe, compté au bilan —, daté par `dateDuCommentaire`
   (une date COMPLÈTE et unique du commentaire, sinon le jour de l'import),
   compte rendu = le commentaire, SANS relance par défaut
   (`sansRelanceParDefaut`) : le service range le contact dans « Déjà
   rencontré » (règle 79, donc hors du froid, règle 94) et fait « Rencontré »
   s'il a eu lieu (règle 85, sans jamais remplacer un refus). Daté dans le
   FUTUR, il est PRIS (`etatInitialRendezVous`) : ni compté en RDV réalisé, ni
   « Rencontré » tant qu'il n'est pas conclu — mais déjà hors du froid. Un contact qui a
   déjà un P+ non annulé n'en reçoit pas d'autre ; un opposé ou un archivé,
   aucun. ECHANGE et CHAOTIQUE font « Contacté » ; aucun code ne pose plus
   « Intéressé ». `tests/services/import-panel-codes-suivi.test.ts`. Les étiquettes posées par l'import se journalisent comme
   un champ « Étiquettes » (liste triée avant / après, `CHAMPS_SUIVIS`). La
   société se CHOISIT à l'import (le Groupe est refusé). La colonne « BM » se
   lit par `correspondances_responsables_import`, mémorisée à l'écran. CHAQUE
   valeur doit y recevoir un choix — le SERVICE refuse sinon
   (`valeursBmSansChoix`) ; les initiales (`correspondAuxInitiales`) ne sont
   qu'une PROPOSITION, à confirmer, jamais un choix. Une
   valeur « non attribuée », inconnue ou désignant un collaborateur absent ou
   inactif fait naître la fiche SANS PORTEUR. Au réimport, un porteur VIDE
   se remplit (règle 5) par celui que désigne la colonne BM ou l'option
   « Attribuer à », jamais par le repli sur qui importe ; un porteur
   existant ne change jamais. **DEPUIS LE 18/12/2026, C'EST LA RÈGLE DE TOUT
   IMPORT** (contacts, signaux, panels ; décision de Louis) : sans colonne BM
   ni « Attribuer à », la fiche naît SANS PORTEUR — jamais à qui importe. C'est
   la seule exception à la règle 10 (« toute création renseigne son
   propriétaire »), voulue : attribuer à qui importe une fiche qui n'est pas
   la sienne ne se remarque pas, une fiche sans porteur se réattribue depuis
   l'organigramme (règle 17) ou les Porteurs des comptes (règle 87). Seule la
   tâche d'un signal reste assignée à qui importe : il faut quelqu'un pour la
   faire.
   Un compte se cherche d'abord par le nom strict, puis par `cleEntreprise`
   (même clé = même entreprise, comme à la création d'un compte) : un import
   ne recrée pas « Ipsen SA » à côté d'« Ipsen ».
   La colonne GROUPE RATTACHE une filiale (`compteParentId`), elle ne la
   fusionne jamais : maison-mère retrouvée par `cleEntreprise` dans toute
   la base, sinon créée ; jamais un rattachement existant remplacé, jamais
   un compte d'une autre société touché, jamais une boucle ni une
   maison-mère archivée. Le TYPE DE COMPTE ne s'applique qu'à une création ;
   une ESN concurrente n'entre pas dans la liste de prospection.

   **LE NOM SEUL NE FUSIONNE JAMAIS UN CANDIDAT, SAUF « RAPPROCHER PAR NOM »**
   (20/12/2026, décision de Louis, reprise d'un fichier historique sans
   email, LinkedIn ni téléphone). L'import de candidats
   (`moteur-import-candidats.ts`) rapproche par email, LinkedIn puis
   téléphone ; sans l'une de ces clés, il CRÉE et signale l'homonyme. La case
   « Rapprocher par nom » de l'assistant (`rapprocherParNom`, booléen Zod de
   `schemaConfirmationImport`, FAUX par défaut, candidats seulement) est
   l'EXCEPTION explicite et bornée : SEULEMENT après l'échec des trois clés,
   la ligne cherche les fiches ACTIVES (ni archivées, ni supprimées, ni
   anonymisées) de même `cleNom` — la normalisation de la détection
   d'homonyme. UNE seule : COMPLÉTÉE, champs vides seulement (règle 5), sans
   toucher porteur, statut, étape, ni un dernier contact déjà posé, dans une
   transaction, journalisée ; une opposition du fichier se pose (règle 4).
   Plusieurs : RIEN n'est touché, les noms sont listés (« homonymes à
   trancher »). Aucune : RIEN N'EST CRÉÉ, le nom est listé (« non
   trouvées »). Le compte rendu compte « complétées par le nom ». Décochée,
   l'import ne change en rien. `tests/services/import-candidats.test.ts`
   (option « Rapprocher par nom ») ; `npm run test:ecrans` (contrôle 117).

6. **Versions figées** : `prisma` et `@prisma/client` sont épinglés en 7.10.1.
   Ne pas passer à `latest` sans vérifier — au 15/09/2026, ce tag pointait sur
   une *release candidate* 8.0 avec une CLI entièrement différente.
   **`effect` est FORCÉ en 3.22.5** (`overrides`, 25/11/2026, alerte
   Dependabot n° 7, GHSA-7589-6fvf-x4pw) : la CLI de Prisma 7.10.1 tirait
   `effect` 3.20.0, touché par un déni de service par expression régulière.
   Non exploitable dans le CRM — `effect` ne valide que `prisma.config.ts`,
   et n'est pas dans le paquet livré — mais la dépendance est corrigée. Le
   jour où Prisma est mis à jour, retirer ce forçage s'il embarque une
   version ≥ 3.22.1.
   **`minimatch` (sous `@typescript-eslint/typescript-estree`) est forcé en
   ^11.0.8 et `cross-spawn` en ^7.1.0** (`overrides`, 02/12/2026, deux
   alertes Dependabot) : tous deux ne servent qu'à ESLint, sur le poste et
   dans la CI ; le paquet livré n'embarque que `minimatch` 3.1.5, hors de la
   plage touchée, et la faille de `cross-spawn` ne vaut que sous Windows.
   Rien d'exploitable en production, mais les dépendances sont corrigées.
   Retirer ces forçages quand ESLint et `typescript-eslint` embarqueront
   d'eux-mêmes des versions corrigées.
   **`glob` 7.2.3 N'EST PAS FORCÉ** (alerte Dependabot n° 10, 07/12/2026,
   GHSA-c6wh-w8c3-cv3g : un motif `ignore` absolu contourné quand le chemin
   contient des accolades). Il n'arrive que par `exceljs` (archiver,
   unzipper → rimraf), qui écrit ses classeurs depuis la mémoire : le CRM
   n'appelle jamais `glob` avec un motif, un `ignore` ou un chemin venu d'un
   utilisateur. Non exploitable ; le forcer en 14 casserait l'API dont
   archiver et rimraf dépendent. À revoir quand `exceljs` changera ses
   dépendances.
   **`unzipper` 0.10.14 N'EST PAS FORCÉ** (alertes Dependabot n° 11 puis
   n° 12, 10 et 13/12/2026, GHSA-2756-j7rr-9464, élevée : « Zip Slip » —
   `Extract` et `Open.Directory` comparent le chemin de sortie par un simple
   préfixe, donc une entrée `../dest-evil/x` écrit à côté du dossier
   d'extraction). Il n'arrive que par `exceljs`, et le CRM ne l'appelle
   JAMAIS : `classeur.xlsx.readFile` (`src/lib/import/lecteur-fichier.ts`)
   lit l'archive par JSZip, en mémoire, et `src/lib/export-excel.ts` écrit ;
   seul le lecteur EN FLUX d'exceljs (`stream.xlsx.WorkbookReader`, que le
   CRM n'utilise pas) charge `unzipper`, et seulement `Parse`, qui n'écrit
   rien sur le disque. Non exploitable. Le correctif (0.12.5) EXISTE depuis
   le 13/12/2026, mais hors de la plage d'`exceljs` (`^0.10.11`) : forcé,
   il CASSE ce lecteur en flux (« Cannot read properties of undefined
   (reading 'sheets') », essayé le 18/12/2026). Ne pas le forcer ; à revoir
   quand `exceljs` acceptera `unzipper` ≥ 0.12.5, ou si le CRM se met à lire
   en flux.
   **`vite` EST CORRIGÉ DANS LE VERROU, SANS FORÇAGE** (alerte Dependabot
   n° 13, 17/12/2026, GHSA-p4f5-76q4-ffq7, critique : un serveur de
   développement Vite EXPOSÉ au réseau — `--host` ou `server.host` —
   exécute du code venu d'une adresse piégée). `vite` n'arrive que par
   `vitest`, en développement : le CRM n'a ni script `vite`, ni `--ui`, ni
   mode navigateur, `vitest run` n'ouvre aucun port, et Next construit sans
   Vite — rien de cela n'est livré. Non exploitable, mais corrigeable sans
   casse : `npm update vite` l'a monté de 8.3.5 à 8.4.4 (Rolldown 1.5.1),
   dans la plage que `vitest` déclare. Rien dans `overrides`.

7. **Toute la logique métier vit dans `src/lib/services/`** (un fichier par
   objet). Un service valide lui-même son entrée avec Zod, reçoit le contexte
   (qui agit, quelle entité, quel canal) en paramètre, et n'importe jamais
   `next/*` — ESLint le refuse. Une action serveur ne fait que lire le
   formulaire, appeler le service et rafraîchir les écrans (`revalidatePath`).
   L'API et le serveur MCP du lot 6 appelleront les mêmes services.

8. **Aucune suppression des données métier.** Comptes, contacts, besoins,
   activités et tâches s'archivent (`archiveLe`, `archiveParId`) et se
   restaurent ; aucun service n'appelle `delete` sur eux, et leurs relations
   sont en `onDelete: Restrict`. Toute nouvelle lecture filtre les archives par
   défaut avec `ACTIF` (`src/lib/archivage.ts`), compteurs `_count` compris.
   Une fiche archivée est en lecture seule, et rien de nouveau ne s'y
   rattache. Seul `npm run db:vider`, outil d'administration, supprime —
   avec une exception, un UTILISATEUR qui n'a laissé AUCUNE trace (règle 31).
   La « suppression définitive » du lot J n'est PAS un `delete` : elle
   MASQUE (`supprimeLe`, règle 70).

9. **Toute écriture d'une donnée métier est journalisée**, dans la MÊME
   transaction (`db.$transaction`) que l'écriture elle-même, via
   `journaliserCreation`, `journaliserModification` ou `journaliserArchivage`
   (`src/lib/services/journal.ts`). Pour une modification, relire la fiche
   COMPLÈTE avant d'écrire : c'est elle que le journal compare. Ajouter un
   champ au schéma d'un objet journalisé = l'ajouter à `CHAMPS_SUIVIS`
   (`src/lib/journal.ts`), sinon ses changements ne laissent aucune trace.

10. **« Qui agit » ne se décide qu'à un endroit** : `contexteCourant()` et
    `utilisateurCourant()` dans `src/lib/utilisateur-courant.ts`.
    **L'ACCÈS SE DONNE SUR INVITATION** (lot 8) : Microsoft Entra prouve QUI
    est là, le CRM décide si cette personne entre. Sans fiche Utilisateur
    active ET dotée d'une habilitation, la réponse est « Accès non autorisé »
    — le même message dans tous les cas, parce qu'un refus qui distinguerait
    « inconnue » de « désactivée » apprendrait à un inconnu qui travaille ici.
    Il n'y a plus de création automatique à la première connexion.
    **LA PORTE EST LE PROXY** (04/12/2026) : l'application Entra n'exige pas
    d'attribution, donc TOUT compte du tenant passe Easy Auth avec un
    en-tête valide. `src/proxy.ts` appelle `identiteNonAdmise`
    (`utilisateur-courant.ts` → `identiteAdmise`, `services/utilisateurs.ts`,
    même règle `ficheAdmise` que `resoudreUtilisateurConnecte`, SANS
    écriture) sur CHAQUE requête et répond 403 « Accès non autorisé » —
    pages, actions, API, MCP, documents, exports, flux. Seules `/sante` et,
    en local, `/connexion` y échappent (`verifierLAdmission`). Avant cette
    porte, un tel compte ouvrait les pages en « non connecté » et lisait les
    noms du vivier partagé. `tests/authentification.test.ts`,
    `tests/services/utilisateurs.test.ts` et `npm run test:ecrans`
    (contrôle 33) la tiennent. Jusqu'au
    lot 3, c'est un simple choix mémorisé dans un cookie, PAS une
    authentification. Au lot 3, seul ce fichier changera (Entra ID). Toute
    création renseigne son propriétaire, son auteur ou son assigné avec
    `contexte.utilisateurId` quand la saisie le laisse vide.

    **QUI L'ON EST SE LIT EN HAUT À DROITE** (lot 9a), dans « Mon profil » :
    l'habilitation, le responsable, l'agence et l'entité active — c'est-à-dire
    tout ce qui décide de ce qu'un écran montre et refuse. Le menu « Vous
    êtes » a quitté la navigation, où il laissait croire qu'on CHOISIT son
    identité : il est devenu un outil de développement, rangé dans ce même
    menu, en local seulement et pour qui porte TOUTES les permissions du
    catalogue (`porteToutesLesPermissions`, jamais le nom d'une habilitation —
    règle 15). Quand personne n'est connecté, l'écran `/connexion` laisse
    entrer : exiger une habilitation pour entrer serait demander d'être déjà
    entré.

    **UNE SEULE EXCEPTION, ET ELLE EST ENTIÈREMENT DANS UN FICHIER** :
    `ouvrirLePremierAcces` (`src/lib/services/premier-acces.ts`), lancée par
    `npm run creer-fondateur`. Une base fraîchement migrée n'a aucun
    utilisateur, donc personne pour inviter le premier : c'est la conséquence
    directe de l'invitation, et la seule fonction du CRM qui écrive sans
    recevoir de `Contexte`. Son autorisation est de détenir `DATABASE_URL`.
    Trois choses la tiennent, et aucune ne doit être relâchée : elle REFUSE
    tant qu'un accès fondateur actif existe (sinon elle fabriquerait des
    fondateurs à la demande), elle n'écrit sur une fiche existante que si on
    le demande explicitement, et elle est IDEMPOTENTE — une commande
    d'installation se relance toujours, par doute. Elle RATTACHE AU GROUPE
    (lot 10·0), y compris une fiche fondatrice déjà en place qui ne l'était
    pas — sans `rouvrir`, puisque l'habilitation verrouillée y donne déjà
    droit (règle 32). Elle reste HORS du
    catalogue d'API (règle 22) et hors de la vérification mécanique de la
    règle 15 ; `tests/architecture.test.ts` la nomme aux deux endroits, avec
    la raison. C'est aussi le seul script qui n'appelle PAS
    `exigerBaseLocale` (règle 12) : il existe pour ouvrir la base en ligne le
    jour de la mise en service, et nomme la base visée avant d'écrire.

11. **Multi-société** : un besoin, une mission, un compte et une agence
    portent une `entite` — le CODE d'une société de la table `societes`
    depuis le lot 9d (règle 32). UN CONTACT, LUI, APPARTIENT À UNE OU
    PLUSIEURS SOCIÉTÉS depuis le 11/12/2026 (liaison `contacts_societes`,
    règle 81) : sa colonne `entite` est dépréciée et ne décide plus rien. `ENTITES` (`src/lib/entite.ts`) ne
    sert plus qu'aux deux thèmes graphiques. L'ENTITÉ ACTIVE est aussi la
    société qui donne ses couleurs, et elle suit la société de RATTACHEMENT
    (`entiteDAccent`, lot 11a) : le choix du logo ne compte que pour qui est
    au Groupe ou dans plusieurs sociétés. Toute liste ou tout indicateur
    portant sur ces objets filtre par portée (`lirePortee`,
    `filtreBesoinsParPortee`, `filtreTachesParPortee`) : entité active par
    défaut, « groupe » sur demande via `?portee=groupe` — dans les limites
    des sociétés de la personne.

12. **Aucun secret en clair, aucune commande destructrice hors du poste.** Les
    secrets de production vivent dans Azure Key Vault et sont lus par l'identité
    managée de l'application ; aucun mot de passe ne figure dans le dépôt, dans
    un `.env` versionné ni dans GitHub. `db:vider`, `db:reset`, `db:seed`,
    `test:import` et `test:ecrans` appellent `exigerBaseJetable()`
    (`src/lib/garde-base-reelle.ts`) avant toute écriture, et refusent une base
    distante comme la **base RÉELLE** du Mac de Louis (`vectio_reelle`). Deux vérifications, et il faut
    les deux : l'ADRESSE (où qu'y figure le nom — un `?db=` l'emporte sur le
    chemin pour le pilote de Node), puis le SERVEUR, interrogé sur la base
    qu'il sert et la marque `VECTIO-BASE-REELLE` posée dessus. **DEPUIS LE
    LOT 3b, LA BASE DE PRODUCTION EN LIGNE (`vectio_prod`) SE PROTÈGE
    EXACTEMENT COMME ELLE** — par son nom (`BASE_PRODUCTION`,
    `garde-base-locale.ts`) et par la même marque, posée à sa naissance par
    `infra/scripts/creer-les-roles.sh`. **Aucune option
    ne fait céder la garde**, `--force` compris : une option se tape par
    réflexe. `prisma.config.ts` arrête aussi la CLI Prisma tapée à la main :
    sur la base réelle, seules quelques commandes SÛRES passent (une liste
    blanche, pour qu'une commande d'une future version soit refusée par
    défaut). Toute nouvelle commande qui détruit ou fabrique des données
    appelle `exigerBaseJetable` — `tests/garde-base-reelle.test.ts` lit les
    scripts et le vérifie. La sauvegarde de la base réelle vit HORS de
    l'application (launchd, `scripts/sauvegarde/`), conformément aux
    règles 16 et 20.

    **AUCUN SECRET DANS GITHUB** (lot 3b, décision du 18/11/2026). GitHub
    livre par identité fédérée (OIDC, une identité par environnement, aux
    droits limités à SON site et à SON adresse de base) ; chaque mot de passe
    et secret client NAÎT dans un coffre (`infra/scripts/poser-les-secrets.sh`)
    et n'en sort pas, et le mot de passe administrateur de la base arrive au
    déploiement par `getSecret()`. `tests/mise-en-ligne.test.ts` refuse un
    `secrets.` dans les workflows. Une seule commande écrit dans une base en
    ligne depuis le poste : `scripts/transferer-la-base.sh`, qui exige une
    base VIDE, compare le nombre de lignes de chaque table avant et après, et
    refuse toute autre combinaison que démo → recette, ou un environnement
    en ligne vers le même chez l'autre hébergeur.

    **LA PRODUCTION DÉMARRE VIDE** (décision du 25/11/2026) : la base réelle
    du Mac n'est pas copiée en ligne. Les migrations posent les données de
    départ, `npm run initialiser-production`
    (`services/initialisation-production.ts`) les VÉRIFIE sans les réécrire,
    refuse dès qu'un utilisateur existe, et ne crée que le fondateur, par
    `ouvrirLePremierAcces`. Tout le reste se saisit à l'écran.

    **LA BASE EST CHEZ SUPABASE, À PARIS, EN ATTENDANT AZURE** (décision du
    25/11/2026 : Microsoft n'a plus de capacité PostgreSQL Burstable en
    France Central). Un projet par environnement, base `postgres`, rôles
    `crm_prod` et `crm_recette` ; `baseAzure = false` dans `infra/`, et
    « Revenir sur Azure PostgreSQL » (EXPLOITATION, section 3 bis) dit le
    chemin du retour. La production s'y protège par son RÔLE
    (`ROLE_PRODUCTION`, `garde-base-locale.ts`), le nom `postgres` ne la
    distinguant de rien. AUCUNE CLÉ NI BIBLIOTHÈQUE SUPABASE : le CRM ne
    parle qu'à PostgreSQL, et `tests/mise-en-ligne.test.ts` refuse un
    `@supabase/…` ou un jeton d'API dans le dépôt. Les rôles de l'API de
    Supabase (`anon`, `authenticated`) n'ont aucun droit sur le schéma
    `public` : `infra/scripts/verifier-la-base-supabase.sh` le contrôle,
    avec le chiffrement imposé, l'API de données aveugle et Auth, Storage,
    Realtime vides. Le certificat de la base est VÉRIFIÉ : l'autorité de
    Supabase est livrée (`certificats/`) et ajoutée par
    `NODE_EXTRA_CA_CERTS`, jamais `rejectUnauthorized: false`.

13. **Local d'abord, payer ensuite** (principe 10 de `docs/VISION.md`). Tout se
    développe et se teste sur le poste, avec les mêmes réglages qu'en ligne.
    **Aucune ressource payante n'est créée sans accord explicite du
    propriétaire du projet** : `infra/` décrit l'hébergement, personne ne le
    déploie de sa propre initiative. **Depuis le lot 3b, Claude Code ne crée
    AUCUNE ressource Azure** : il écrit le Bicep et les scripts, puis donne à
    Louis les commandes Cloud Shell une par une (`docs/EXPLOITATION.md`,
    section 3). Les garde-fous de coût sont mécaniques
    (`tests/mise-en-ligne.test.ts`) : une instance et aucune mise à l'échelle
    automatique, stockage de base fixe (alerte à 80 %), journaux plafonnés à
    0,5 Go par jour, sauvegardes 7 jours. Les droits Microsoft Graph demandés
    sont écrits UNE fois (`PORTEES_DEMANDEES`, `src/lib/graph/jeton-graph.ts`) :
    quatre au démarrage, et une fonction dont la portée n'est pas demandée se
    déclare fermée (`porteeOuverte`). En PRODUCTION, aucun document ne se
    dépose tant que SharePoint n'est pas branché (`refusDepotSansSharePoint`,
    audit I8). Le code ne doit jamais savoir s'il tourne
    en local ou sur Azure, sauf à UN endroit par sujet — la connexion
    (`src/lib/utilisateur-courant.ts`), la base (`src/lib/client-prisma.ts`),
    les secrets (`.env` ou Key Vault). Le jour de la mise en ligne, on change
    la configuration, pas le code.

14. **Le vocabulaire appartient au métier** (principe 11). Les libellés
    affichés vivent dans `src/lib/referentiels.ts`, `src/lib/entite.ts` et —
    depuis le lot 8 — `src/lib/permissions.ts`, dont les libellés sont lus par
    le propriétaire du CRM quand il compose une habilitation.
    Renommer une étape, c'est changer son `libelle` — **jamais** sa `valeur` :
    celle-ci est stockée en base, recopiée dans le journal des modifications et
    reconnue par le moteur d'import. La changer imposerait une migration de
    données et fausserait l'historique.
    **UNE VALEUR QU'ON NE PROPOSE PLUS RESTE RECONNUE** : elle se retire des
    CHOIX, jamais du référentiel. Ainsi le 14/12/2026 (décision de Louis) : le
    résultat d'appel « Besoin détecté » (`BESOIN`, `retiree`) n'est plus
    proposé ni accepté à la saisie (`ISSUES_APPEL_PROPOSEES`, schémas du
    résultat d'appel et de la création d'un échange), mais `ISSUES_APPEL` le
    garde : un ancien appel s'affiche, se relit et se corrige. Un besoin se
    crée depuis un rendez-vous ou sur le compte. Aucune migration.
    **LES STATUTS DE CONTACT DU 18/12/2026** (décision de Louis, qui remplace
    les libellés du 14/12) : `INTERESSE` se relit « Intéressé » (accent),
    « Rencontré » a sa valeur `RENCONTRE` (succès, posée seulement par un RDV
    effectué, règle 85), « Pas le bon interlocuteur » (`PAS_BON_INTERLOCUTEUR`,
    neutre) se pose à la main et offre « Créer le bon interlocuteur » sur la
    fiche (`creerInterlocuteur`, règle 67). **« INTÉRESSÉ » NE SE POSE PLUS À
    LA MAIN** (22/12/2026, décision de Louis : doublon de « Contacté ») :
    `STATUTS_CONTACT_NON_SAISISSABLES`, `statutContactSaisissable`
    (`referentiels.ts`). Les sélecteurs (fiche, formulaire, ligne d'une liste)
    lisent `statutsContactSaisissables(actuel)` — sans lui, sauf pour GARDER la
    valeur d'un contact qui la porte —, et `creerContact`, `modifierContact`,
    `changerStatutContact` refusent de la POSER. Elle reste dans
    `STATUTS_CONTACT_PROPOSES` (filtres, API en lecture) et au référentiel :
    une fiche historique l'affiche. Flunter ne le pose plus non plus (règle
    25). `npm run
    test:ecrans` (contrôle 130). `EN_DISCUSSION` est RETIRÉ
    (`retiree`, relu « À relancer (ancien statut) ») : `STATUTS_CONTACT_PROPOSES`
    est la seule liste proposée et acceptée (formulaires, filtres, import, API,
    réglages Flunter). C'est une MIGRATION cette fois
    (`20261231390000_statuts_contact_rencontre`, additive, journalisée origine
    `MIGRATION`) : `EN_DISCUSSION` → `CONTACTE` (et les réglages Flunter qui le
    visaient), `INTERESSE` avec un P+ effectué → `RENCONTRE`. Sur l'échelle
    Contacté → Intéressé → Rencontré, un appel (Mode appel ou Flunter) ne fait
    jamais REDESCENDRE (`statutApresIssue`, `business.ts`) ; un refus,
    « Injoignable » ou « Pas le bon interlocuteur » s'appliquent toujours.
    Les états d'un RDV se lisent « RDV planifié / effectué / annulé / non
    honoré (client absent) » ; une carte d'échange RDV montre UN badge d'état
    et sa date en évidence (`rendezVousAffiche`, `src/lib/rendez-vous-affichage.ts`),
    plus « Rendez-vous / P+ / Pris ». Les badges ont des bordures franches
    (`badge.tsx`) : seuls fond et bordure changent, le texte garde ses jetons
    AA. `tests/services/rdv-statuts-couleurs.test.ts` ; `npm run test:ecrans`
    (contrôles 82 et 102).
    `tests/services/statuts-contact-nettoyes.test.ts` ; `npm run test:ecrans`
    (contrôle 82).

15. **Les droits se vérifient dans les services, pas dans l'interface.** Toute
    fonction de service qui écrit appelle `exigerDroitSurFiche`
    (`src/lib/services/perimetre.ts`, qui calcule le périmètre puis délègue à
    `exigerDroit`), après la relecture de la fiche et avant l'écriture. Pour un
    droit qui ne porte sur aucune fiche — explorer, rapprocher, synchroniser —
    c'est `exigerPermission`. Un service ne décide jamais par lui-même.

    **DEPUIS LE LOT 8, IL N'Y A PLUS DE RÔLES.** Une HABILITATION est une
    DONNÉE : un nom, une portée (`SOI` / `EQUIPE` / `GROUPE`) et un jeu de
    PERMISSIONS, que le propriétaire du CRM compose depuis un écran, sans
    livraison. Le CATALOGUE des permissions, lui, reste dans le code
    (`src/lib/permissions.ts`) : chacune est un point de contrôle vérifié dans
    un service, et une permission que personne ne vérifie serait une case à
    cocher qui ne fait rien. Le `Contexte` porte la LISTE des permissions,
    jamais le nom de l'habilitation — un service qui déciderait d'après ce nom
    rendrait le paramétrage inopérant le jour où l'on en crée une huitième.
    Les trois habilitations livrées (`src/lib/habilitations-initiales.ts`,
    règle 61) sont un point de départ, pas la loi. Cacher un bouton ne protège rien :
    une action de formulaire est une simple requête POST, et au lot 6 l'API et
    le serveur MCP appelleront les mêmes services. `tests/architecture.test.ts`
    le vérifie mécaniquement.

    **ON NE DONNE PAS CE QU'ON N'A PAS**, et c'est ce qui empêche « gérer les
    habilitations » d'être la seule permission à obtenir : composer, modifier,
    dupliquer ou ATTRIBUER une habilitation qui porte une permission — ou une
    portée — que l'on n'a pas soi-même est refusé
    (`refusAuDelaDeSesDroits` et `refusDAttribution`, dans
    `src/lib/services/habilitations.ts`). Le refus vaut dans les deux sens :
    vider une habilitation qu'on ne pourrait pas composer de zéro couperait
    l'accès de ceux qui la portent, ce qui est l'image en miroir d'une
    élévation de droits. Trois autres garde-fous s'y ajoutent : l'habilitation
    VERROUILLÉE (COSMIC FOUNDER) ne se modifie ni ne s'archive — elle se
    duplique ; une habilitation encore PORTÉE ne s'archive pas, on réaffecte
    d'abord ; et personne ne change sa propre habilitation ni ne se désactive.
    L'écran grise ce qu'il refuserait, mais c'est le service qui décide.
    Par-dessus, les PERMISSIONS RÉSERVÉES (règle 61) ne se composent et ne
    s'attribuent que par le compte créateur.

    **LE COMPTE CRÉATEUR EST PROTÉGÉ** (09/12/2026, `docs/PASSATION.md`
    5.4, `services/compte-createur.ts`). Une colonne, `createurDuCrm`, une
    seule fiche en base (index unique partiel), posée par la commande
    `creer-fondateur -- --marquer-createur` et par AUCUN écran.
    `refusSurLeCreateur` refuse à TOUT autre — un autre COSMIC FOUNDER, un
    Admin CRM, l'API — de changer son habilitation, son nom, son adresse
    e-mail, son activation, ses sociétés, son responsable ou son agence,
    d'organiser son départ, de
    le supprimer, de l'anonymiser, de transférer son portefeuille, de faire
    partir le responsable dont il dépend, et de l'emprunter en « voir
    comme » : « Ce compte est celui du créateur du CRM : lui seul peut le
    modifier. » (manque `COMPTE_CREATEUR`, nature REFUS). Ce refus et
    `refusDernierFondateur` sont DISTINCTS et se vérifient l'un après
    l'autre : l'un protège une personne, l'autre le CRM.
    Lui seul LÈVE la protection, depuis Mon profil, en retapant son nom
    (`leverProtectionCreateur`, comparé par le service, motif facultatif,
    ligne `DECISION` au journal, jamais en « voir comme ») ; il la REMET tant
    qu'il porte l'habilitation verrouillée (`remettreProtectionCreateur`),
    sinon par la commande. Protection levée, il perd aussi le pouvoir de
    donner Admin CRM (règle 61). Un compte créateur PERDU se désactive par
    `creer-fondateur -- --desactiver-createur` : le secours n'exige jamais
    de SQL à la main (`docs/EXPLOITATION.md`, section 5).

    **LE MODE « VOIR COMME » N'ÉCRIT RIEN**, et cette garantie tient à UNE
    fonction : `exigerEcriture` (`droits.ts`), appelée par `exigerDroit` ET par
    `exigerPermission`, c'est-à-dire par les deux seules portes que traverse
    une écriture de service. Un service qui écrirait sans l'une des deux échoue
    déjà le test de cette règle : le mode ne demande donc aucune vigilance de
    plus. On ne retire PAS les permissions d'écriture de la personne observée —
    il faudrait tenir à part la liste de celles qui écrivent, et la première
    oubliée rouvrirait un chemin silencieux.
    Le `Contexte` d'une consultation est CELUI DE LA PERSONNE REGARDÉE — son
    périmètre, ses écrans — et son champ `observateur` dit qui regarde : c'est
    ce champ, et rien d'autre, qui déclenche le refus.
    Trois garde-fous l'accompagnent (`src/lib/services/voir-comme.ts`) : on
    n'emprunte pas des yeux qui voient plus loin que les siens — même
    `refusAuDelaDeSesDroits` que pour attribuer une habilitation, sans quoi
    « voir comme » serait la seule permission à obtenir ; Microsoft Graph est
    FERMÉ pendant la consultation (`jetonDAccesDe`), car le jeton de l'autre
    ouvrirait sa messagerie, ce que le CRM ne doit jamais voir (règle 25) ; et
    tout est revérifié à CHAQUE requête, de sorte qu'un cookie écrit à la main
    ne donne rien de plus qu'un clic et qu'une désactivation coupe aussi les
    yeux empruntés.
    **UN CLIC, NI MOTIF, NI CONFIRMATION, NI TRACE** (décision de Louis du
    07/12/2026, qui remplace la ligne `VOIR_COMME` du journal posée au lot
    10·0) : Administration › Voir comme liste les personnes, un bouton chacune.
    Le cookie porte « <personne regardée>.<heure d'entrée> » ; à chaque
    requête, `utilisateur-courant.ts` exige la permission `VOIR_COMME` de
    l'observateur et `lireConsultationEnCours` refait `refusAuDelaDeSesDroits`
    avec son habilitation ACTUELLE. Les lignes `VOIR_COMME` écrites avant
    restent lisibles dans les traces d'accès ; il ne s'en écrit plus.
    Quitter le mode n'écrit rien : on efface le cookie, donc rien ne peut
    empêcher de sortir.
    Aucun minuteur (règle 20) : le cookie meurt avec la fenêtre, et le bandeau
    permanent est la vraie garantie — il vit dans `layout.tsx`, donc jusque sur
    la page 404, parce qu'une sortie qu'un écran pourrait ne pas offrir
    n'existe pas.

16. **Aucune anonymisation ni suppression automatique.** Décision du
    propriétaire : l'outil calcule et signale les échéances de conservation
    (`src/lib/conservation.ts`), un ADMIN décide. Ni tâche planifiée, ni
    minuteur, ni route appelée par un robot. L'anonymisation ne vit que dans
    `src/lib/services/rgpd-candidats.ts` ; c'est aussi le seul endroit qui
    efface un fichier de document (hors retrait d'un fichier orphelin quand
    son dépôt échoue — `retirerFichierOrphelin`, `documents.ts`, la seule
    porte, que le sourcing éclair appelle aussi — et la suppression
    définitive d'une fiche archivée, décidée d'un clic, règle 70). Elle n'efface aucune ligne : elle vide l'identité, les
    textes libres, les fichiers et les valeurs du journal, et garde le reste
    pour les statistiques. **LA NATIONALITÉ EST COLLECTÉE DEPUIS LE 18/12/2026**
    (décision de Louis, qui INVERSE l'ancienne interdiction « jamais de colonne
    nationalité »), **EN CHOIX FERMÉ DEPUIS LE 29/12/2026** (décision de
    Louis) : `Candidat.nationaliteCategorie`, Française · UE (hors France) ·
    Hors UE (`NATIONALITES`, `ListeChoix`), plus « À préciser » pour une
    ancienne saisie libre qu'aucune règle ne range — lisible tant que la fiche
    la porte (`nationalitesSaisissables`), JAMAIS posée (`nationaliteAPreciserRefusee`,
    `src/lib/nationalite.ts` : refus du service). L'ancienne colonne
    `nationalite` n'est plus saisie : elle GARDE LE TEXTE D'ORIGINE (anciennes
    fiches, colonne d'un import), affiché « Saisie d'origine » et cherchable
    par la recherche libre — rien n'est perdu (règle 8). La migration
    `20261231500100_reprise_nationalite` a rangé chaque texte par les motifs de
    `categorieDeNationalite`, recopiés MOT POUR MOT (un test le vérifie et
    rejoue la reprise), une ligne `MIGRATION` au journal par fiche. L'import
    range la colonne « Nationalité » de même, garde le texte, et remplit une
    case vide ou « À préciser » seulement (règle 5). Visible de qui voit la
    fiche (aucune permission dédiée), modifiable sur place
    (`modifierChampCandidat`, jamais en « voir comme »), les DEUX colonnes
    VIDÉES à l'anonymisation et RENDUES par l'export du droit d'accès. Elle ne
    remplace pas l'autorisation de travailler en France (`autorisationTravail`,
    `titreSejourJusquau`), qui reste un champ à part, saisi à la main, verrou du
    RH+ et du D+ (règle 63) : AUCUN code ne déduit l'une de l'autre — un UE n'a
    pas besoin de titre, un Hors UE si, mais c'est l'utilisateur qui le dit sur
    la fiche. `tests/services/nationalite-candidat.test.ts` ; `npm run
    test:ecrans` (contrôles 94 et 142). Depuis le départ des utilisateurs
    (règle 31), un SECOND fichier anonymise :
    `src/lib/services/rgpd-utilisateurs.ts`, pour un collaborateur désactivé.
    Depuis le lot I6, un TROISIÈME, et le dernier :
    `src/lib/services/rgpd-contacts.ts`. Un contact se conserve 36 mois
    (réglables, `parametres_rgpd`) après le plus récent de son dernier échange
    VENU DE LUI, de sa collecte d'origine et de la fin d'une mission qu'il
    suivait — jamais d'une relance sans réponse (`src/lib/conservation-contacts.ts`,
    fonctions pures ET clause Prisma, confrontées par un test). Un
    administrateur (GERER_RGPD) prolonge avec un motif ou anonymise — à
    l'échéance ou à la demande de la personne, depuis sa fiche ; la fiche
    anonymisée est archivée et ne se restaure pas.
    `tests/architecture.test.ts` le vérifie mécaniquement.

    **LE DROIT D'ACCÈS A UNE SEULE PORTE** (audit I7) :
    `services/export-personne.ts` rassemble ce que le CRM détient sur un
    candidat, un contact ou un collaborateur ; `src/lib/export-personne.ts`
    le range (page lisible, JSON, documents). Permission
    `EXPORTER_DONNEES_PERSONNE`, périmètre de la fiche, salaire selon la
    règle 19 — et ce qui manque est DIT dans l'archive, jamais tu. Une ligne
    `EXPORT` est écrite avant le fichier. Un nouveau modèle qui porte une
    donnée personnelle s'ajoute à cet export comme à l'anonymisation.

17. **Le périmètre cloisonne les affaires, pas les personnes** (lot 5,
    section 3 ter de `docs/VISION.md`). L'organisation est une pyramide :
    chaque utilisateur a un `responsableId` (vide pour la direction) et une
    `agenceId`. Le **périmètre** de quelqu'un, c'est lui plus tous ceux qui
    sont sous lui, à n'importe quelle profondeur — calculé par
    `perimetreDe()` (`src/lib/services/perimetre.ts`), jamais stocké.

    - **CLOISONNÉS** (`OBJETS_CLOISONNES` dans `droits.ts`) : besoins,
      positionnements, missions, renouvellements, et demain CA et marges. Leur **lecture** vit
      dans les services (`listerBesoins`, `lireFicheBesoin`,
      `listerPositionnements`…), qui appliquent le filtre de l'objet —
      `filtreBesoins`, `filtreMissions`, `filtreContacts`, `filtreComptes`,
      `filtrePerimetrePositionnement` (`src/lib/perimetre.ts`). **Aucune page ne lit `db.besoin` ni
      `db.positionnement` en direct** : au lot 6, l'API et le serveur MCP
      n'auront pas d'écran, et un cloisonnement posé dans une page ne vaudrait
      que pour cette page. `tests/architecture.test.ts` le vérifie.
    - **LES COMPTES SE LISENT DANS TOUTE LEUR SOCIÉTÉ** (lot 9d, règle 32 ;
      « par tous » jusqu'au lot 9c). On voit qu'une entreprise existe et QUI
      LA SUIT, ce qui suffit à ne pas la démarcher en double (principe 6).
      Les CONTACTS, eux, suivent le périmètre ET la société
      (`listerContacts`, `lireFicheContact`, et les contacts de
      `lireFicheCompte`, annoncés en nombre comme les besoins) — leurs
      sociétés à EUX, par la liaison `contacts_societes`, jamais celle de leur
      compte (règle 81).
    - **LES COMPTES NON ATTRIBUÉS SONT À TOUS, CEUX D'UN COLLÈGUE À LUI**
      (décision de Louis du 08/12/2026). Un compte LIBRE — sans porteur, non
      archivé, pas client (`CLAUSE_COMPTE_LIBRE`, `src/lib/prospection.ts`) —
      et ses contacts sans porteur (`CLAUSE_CONTACT_LIBRE`) se voient, s'ouvrent
      et s'appellent depuis TOUT le groupe, par toute personne CONNECTÉE
      (`estConnecte`). Les LISTES (Comptes & contacts, Mode appel) ne montrent
      que ses comptes, sa descendance, ses accès partagés et les libres
      (`filtreComptesProspection`, `filtreContactsProspection` et son jumeau en
      mémoire `compteDeProspection`) : jamais le compte d'un collègue ni un
      client d'un autre. La FICHE d'un compte reste lisible dans sa société
      (elle dit qui le suit). Appeler, consigner, créer un contact ou un besoin
      sur un compte libre N'ATTRIBUE RIEN. Le Mode appel offre « Suivis par :
      Non attribués » (`PORTEUR_NON_ATTRIBUES`). L'anti-double-appel et
      l'opposition ne changent pas (règles 4 et 54).
      **DEPUIS LE 18/12/2026, COMPTES & CONTACTS MONTRE TOUTE SA SOCIÉTÉ**
      (décision de Louis) : `listerComptes` (`filtreComptes`) et
      `listerContacts` (`filtreContactsDeSesSocietes`, `src/lib/perimetre.ts`)
      listent tous les comptes et contacts des sociétés de qui regarde ; une
      fiche d'un COLLÈGUE (porteur hors de sa ligne, compte non libre) y est
      GRISÉE (`grise`, `suiviPar`) : nom et entreprise, « Suivi par <BM> »,
      « Demander l'accès » (`decrireCompteAilleurs`, `acces_comptes`, règle
      32), coordonnées VIDÉES par le service (`masquerCoordonnees`) — ni case
      à cocher ni édition sur place. Sa FICHE ne montre que ce résumé
      (`refusCompteDUnCollegue`, `lireResumeContactAilleurs`) ; un besoin, une
      mission ou un contact visible sur le compte rouvre la fiche entière.
      Les opposés et les archivés restent cachés ; le Mode appel ne change
      pas (`filtreComptesProspection`). `tests/services/comptes-contacts-grises.test.ts` ;
      `npm run test:ecrans` (contrôle 95).
    - **LES MISSIONS EN COURS EXISTENT POUR TOUT LE GROUPE** (décision de
      Louis du 18/12/2026) : le DÉTAIL reste borné au périmètre ET à la
      société (`filtreMissions`, `listerMissions`, `lireFicheMission` —
      inchangés, jamais élargis), mais un calcul À PART, en lecture seule,
      `lireMissionsDuGroupe` (`services/missions-groupe.ts`), rend à toute
      personne connectée le NOMBRE de missions en cours et de consultants en
      mission PAR SOCIÉTÉ, et chaque mission en cours qu'elle ne peut pas
      ouvrir en LIGNE RÉSUMÉE — société, client (nom du compte), consultant,
      intitulé (titre du besoin). Rien d'autre : ni TJM, coût, marge, CA, HNO,
      ni date, ni identifiant — le `select` nomme chaque champ
      (`CHAMPS_DU_RESUME`) et l'objet rendu se construit champ par champ, donc
      l'écran n'a rien pour faire un lien. **LE COMPTAGE EST EN TÊTE DE LA
      PAGE MISSIONS** (décision de Louis du 19/12/2026) : en tuiles, à côté de
      « Missions en cours » (les siennes) et « À démarrer » — « Tout le
      groupe » (`groupe`, des MISSIONS, calculé par le service : EXACTEMENT la
      somme des sociétés, chaque mission n'en ayant qu'une) puis une par société, CHACUNE MÊME À ZÉRO (le Groupe excepté,
      qui ne porte rien) —, pour tout le monde, quel que soit le filtre de
      statut ou la portée. Le résumé reste plus bas (`#missions-du-groupe`).
      `tests/services/missions-groupe.test.ts` (chaque champ interdit cassé
      exprès) ; `npm run test:ecrans` (contrôle 105 : tuiles AVANT la liste,
      groupe = somme des sociétés, un BM sans mission en « voir comme »).
    - **LE VIVIER EST ENTRE LES DEUX** : une personne DISPONIBLE est visible de
      tous, une personne EN MISSION (ou à démarrer) ne l'est que de ceux qui
      la SUIVENT — son porteur ET le porteur de sa mission, la ligne de
      chacun, les Founders —, et une mission terminée la rend au vivier.
      **CONSULTANTS COMPRIS depuis le 17/12/2026** (décision de Louis) : la
      liste Consultants (`listerConsultants`, qui reçoit un contexte), la
      fiche et son titre (`refusSurPersonne`, `lireNomConsultant`) la
      suivent, et disent à qui il est rattaché (`rattachementDe`). Les
      fiches sans porteur suivent `clausePyramide` dans les deux expressions
      (orphelins d'une portée groupe). La règle s'écrit
      DEUX FOIS, et il le faut : `filtreVivier` (`src/lib/perimetre.ts`) pour
      une liste, qui ne peut pas charger les missions de deux cents candidats,
      et `personneVisible` (`services/visibilite.ts`) pour une fiche déjà lue.
      Un test les confronte sur les mêmes données — deux expressions d'une
      même règle finissent toujours par diverger
      (`tests/services/visibilite-consultants.test.ts` ; `npm run test:ecrans`,
      contrôle 92).
    - **UN DOCUMENT SE LIT COMME SA FICHE PARENTE** (audit du 16/11/2026) :
      `refusSurDocument` (`services/visibilite.ts`), appelé par `lireDocument`
      ET par la liste de la fiche candidat. Une pièce de mission suit la
      mission, une pièce de la personne suit la personne. Tout refus est un
      « introuvable » (règle 10). Un contrat ou un titre de séjour téléchargé
      laisse une ligne `TELECHARGEMENT` au journal, au nom de qui regarde
      vraiment.
    - **LE DÉDOUBLONNAGE CHERCHE DANS TOUTE LA BASE**, périmètre non compris,
      et c'est lui qui rend le cloisonnement tenable : `verifierCompteExistant`
      (SIREN, puis nom NORMALISÉ comparé EN MÉMOIRE — une présélection SQL
      insensible à la casse laisse passer « GROUPE MERIDIEN » face à « Groupe
      Méridien ») et `verifierEmailLibre` pour les contacts. Les deux messages
      NOMMENT QUI SUIT LA FICHE : sans cela, on envoie chercher une fiche qu'on
      ne peut pas ouvrir. Cloisonner la lecture sans garder le dédoublonnage
      global serait le pire des deux mondes.
      **Les candidats aussi, mais la réponse suit le vivier** (audit I3,
      `chercherDoublonsCandidat`) : il faut pouvoir créer un candidat pour
      poser la question, et une fiche qu'on ne voit pas ne dit que « elle
      existe (même email), suivie par X » — ni nom, ni identifiant, ni date
      (`CorrespondanceMasquee`, `src/lib/dedoublonnage.ts`). Le refus à
      l'enregistrement et le sourcing éclair disent la même chose
      (`messageDoublon`).
    - **UNE OPPOSITION AU DÉMARCHAGE SE COMPTE SUR TOUS LES CONTACTS**, hors
      périmètre compris (`contactsOpposes`). Même raisonnement que l'occupation
      d'un consultant (règle 19) : savoir qu'on ne DOIT PAS appeler n'est pas
      une information commerciale, c'est une protection (règle 4). Le
      cloisonnement des contacts l'avait fait disparaître de la préparation de
      rendez-vous — le défaut le plus coûteux de ce lot, et le seul qu'aucun
      test n'aurait trouvé sans y penser.
    - L'**écriture** suit le périmètre pour tous les objets. Conséquence :
      depuis le lot 5, un MANAGER n'écrit plus partout mais dans son équipe.
    - Le filtre se construit TOUJOURS comme un ensemble à inclure
      (`proprietaireId: { in: … }`), jamais comme une négation : `NOT (… IN …)`
      vaut NULL sur une fiche sans propriétaire, qui disparaîtrait au lieu
      d'être exclue. Une fiche sans porteur n'est visible que de la direction,
      qui la réattribue (`/administration/organigramme`).
    - Un **cycle** dans l'organigramme donnerait à deux personnes le périmètre
      l'une de l'autre : `verifierResponsable` le refuse, et seul ce chemin
      écrit un rattachement.
    - Une **page** prend son contexte avec `contexteLecture()`, jamais avec
      `contexteCourant()` : ce dernier LÈVE quand personne n'est connecté, ce
      qui est juste pour une écriture (l'action serveur en fait un message
      lisible) mais produit une erreur 500 à la place de l'écran « non
      connecté ». Sans identité, le périmètre est vide : aucune affaire n'est
      visible. `tests/architecture.test.ts` le vérifie.

18. **Une mission naît d'un besoin, jamais d'une saisie.** Le service
    `src/lib/services/missions.ts` n'expose VOLONTAIREMENT aucune fonction de
    création : la mission apparaît au R+ (`docs/VISION.md`, section 3 bis).
    Une mission saisie à la main serait une mission sans RT ni R+, donc
    invisible des entonnoirs et des taux de transformation.

    - La **marge** se calcule dans `src/lib/missions.ts`, et nulle part
      ailleurs : recalculée dans un composant, elle finirait par diverger d'un
      arrondi, et personne ne saurait quel chiffre croire. Un coût INCONNU
      n'est jamais compté comme une marge NULLE — l'un appelle une saisie,
      l'autre une négociation.
    - **LE COÛT CALCULÉ D'UN CONSULTANT A UNE TABLE** (point 7, 08/12/2026) :
      `lireTableDesCouts` (`services/couts-consultants.ts`), à deux moments —
      `{ aujourdhui }` (fiches, tableaux de bord, prévu de Finance) et
      `{ mois }` (salaire relu au journal, paramètres du premier jour : marge
      réelle, variable). Aucun service ne rappelle `coutJournalierDe`
      lui-même. `scripts/non-regression-couts.ts` compare les écrans de la
      démo avant / après un changement du calcul.
    - Le `coutJournalier` SAISI sur la mission fait la marge et se voit dans
      le périmètre ; la **rémunération de la personne** relève de la fiche
      consultant et d'un droit à part (`peutVoirSalaire`).
    - **UN COÛT VIDE SE CALCULE** (corrections terrain V1) : salaire et
      paramètres financiers pour un salarié, TJM d'achat pour un freelance ou
      un porté (`coutJournalierDe`, règle 44). Ce coût dit presque le salaire :
      il ne se montre qu'à qui VOIT ce salaire (règle 19) — sur la fiche
      mission (`lireCoutEtMargeMission`, `pilotage.ts`) comme dans les
      tableaux de bord (`coutsCalculesVisibles`, arrondi à l'euro, l'unité
      d'un coût saisi). Les autres lisent « réservé » ou « coût non
      renseigné ». **Le variable prend le MÊME coût** (décision du 02/12/2026) :
      paie, sinon coût saisi du mois, sinon coût saisi sur la mission, sinon
      coût calculé — × les jours du CRA validé (`imputerCoutsReels`). Il ne
      dépend pas de qui regarde, et chaque mois se calcule avec les paramètres
      en vigueur son premier jour (`parametresPourLeMois` : avant la toute
      PREMIÈRE version, c'est elle qui vaut — décision du 02/12/2026) et le
      salaire de ce mois-là, relu au journal (`salaireAuMois` : avant la
      PREMIÈRE augmentation, le salaire qu'elle a remplacé — décision de Louis
      du 08/12/2026 ; un salaire saisi sur une fiche VIDE vaut aussi pour les
      mois d'avant). Les versions
      suivantes ne se datent que dans le futur : une nouvelle version ou une
      augmentation ne refont jamais un mois passé ; un mois VALIDÉ ne bouge
      jamais, une prime devenue due part en régularisation.
    - Un **renouvellement** ne réécrit pas la date de fin de la mission : il
      s'empile. `finQuiFaitFoi()` retient la date la plus lointaine parmi les
      avenants **signés** — un avenant encore en discussion ne doit pas faire
      taire l'alerte de fin de mission, qui sert précisément à déclencher la
      négociation.

19. **L'occupation d'un consultant se calcule sur tout ; sa rémunération ne
    se partage pas.** Deux cloisonnements qui ne se ressemblent pas, et qu'il
    ne faut pas confondre (`src/lib/services/consultants.ts`) :

    - **Pour un consultant que l'on VOIT, l'occupation est entière** : ses
      périodes d'occupation et d'intercontrat sont calculées sur TOUTES ses
      missions, quel que soit le périmètre de qui regarde. Le DÉTAIL
      (client, TJM, marge) reste cloisonné, et le nombre de missions non
      visibles est annoncé plutôt que passé sous silence. **DEPUIS LE
      17/12/2026, L'OCCUPATION NE SE PARTAGE PLUS AVEC L'EXTÉRIEUR**
      (décision de Louis, règle 17) : un consultant en mission hors de ceux
      qui le suivent n'apparaît plus, ligne par ligne. **MAIS LES CHIFFRES
      RH RESTENT GLOBAUX** (ajustement du même jour) : nombre de consultants,
      en mission, en intercontrat et taux d'intercontrat de la page
      Consultants se calculent sur TOUT le groupe, les mêmes pour tous
      (`lireEffectifConsultants`, le même calcul que la liste sans le filtre
      du vivier — `consultantsAvecOccupation`, `effectifDe`) ; seul le filtre
      « Société » les restreint. Des nombres, jamais un nom ni un client.
      **DEPUIS LE 18/12/2026, LE CONSULTANT EN MISSION AILLEURS SE NOMME**
      (décision de Louis, règle 17) : sous la liste, « En mission ailleurs
      dans le groupe » dit « <nom> · en mission chez <client> (<société>) »
      pour chaque consultant en mission que la liste ne montre pas
      (`lireConsultantsEnMissionAilleurs`, `services/missions-groupe.ts`) —
      sans lien vers sa fiche, sans chiffre ni date. Sa fiche reste cloisonnée
      (`personneVisible`), et son salaire comme le TJM de sa mission restent
      sous les règles ci-dessous.
      **LE TAUX D'INTERCONTRAT, LE SIEN, LE GROUPE ET PAR SOCIÉTÉ**
      (décision de Louis du 19/12/2026) : en tête de la page Consultants, une
      carte en POURCENTAGE — « Toi : X % · Groupe : Y % · Mistral : … ·
      Consulting : … » (`TauxIntercontratCarte`). Une donnée RH, sans montant
      ni masque. `lireTauxIntercontrat` (`consultants.ts`) lit les consultants
      UNE fois (`consultantsAvecOccupation`) et applique `effectifDe` à trois
      découpages : ceux qu'on SUIT (pyramide, ou porteur d'une mission en
      cours ou à démarrer, sans accès partagé), TOUT le groupe, chaque société
      (`Candidat.entite`) — groupe et sociétés sont les mêmes pour tous,
      jamais bornés au lecteur. Danger au-delà de 15 %
      (`tonDuTauxIntercontrat`, `src/lib/intercontrat.ts`). Le détail reste la
      liste `?disponibilite=intercontrat`, qui suit le vivier.
      `tests/services/taux-intercontrat.test.ts` ; `npm run test:ecrans`
      (contrôle 106).
      **UN SEUL TAUX D'INTERCONTRAT** (19/12/2026, règle 21) : la tuile
      « Intercontrat » du tableau de bord (`lireChiffres`) lit le MÊME calcul
      — `lireEffectifSuivi` sur `clauseConsultantsSuivis` (`consultants.ts`),
      la clause même de la carte « Toi », la portée et l'agence S'AJOUTANT.
      Définition unique : SALARIÉS seulement (un freelance ou un porté sans
      mission ne coûte rien), et tout salarié sans mission EN COURS
      aujourd'hui est en intercontrat, « à démarrer » compris. La tuile dit
      « X % des N salariés » ; mise en page inchangée (règle 34).
      `tests/services/un-seul-taux.test.ts` ; `npm run test:ecrans`
      (contrôle 107).
    - **`salaireAnnuel` est la donnée réservée du CRM**, et depuis le lot 8 sa
      visibilité tient à DEUX conditions, jamais à une seule : la permission
      « voir les salaires et les TJM d'achat » ET le périmètre. Un responsable
      voit les coûts de son équipe, jamais ceux de l'agence voisine. La règle
      vit dans UNE fonction — `visibiliteFinanciere`
      (`src/lib/services/visibilite.ts`) — qu'appellent `candidats.ts`,
      `consultants.ts`, `pilotage.ts`, `explorateur.ts` et `journal.ts`. La
      recopier ailleurs, c'est la faire diverger : un écart de visibilité ne
      se voit pas, personne ne s'étonne de ne PAS voir un montant.
      `lireJournal` passe par la même fonction — sans quoi il suffirait
      d'ouvrir l'historique pour lire « Rémunération : 48 → 52 ». La liste des
      champs concernés est `CHAMPS_SENSIBLES`, dans `droits.ts`.
      **DEPUIS LES CORRECTIONS TERRAIN V1**, le salaire est
      `salaireAnnuelCentimes` (l'ancienne colonne en k€ ne sort plus), et la
      fiche jugée est `ficheFinanciereDe` : qui suit la personne ET les
      porteurs de ses missions en cours ou à démarrer
      (`porteursDesMissionsActives`) — chacun avec sa ligne. Une mission
      terminée n'ouvre plus rien.
    - **VOIR N'EST PAS SAISIR** (décision du 02/12/2026) : le porteur de la
      mission voit le salaire, il ne le saisit pas. Saisir demande la
      permission des coûts ET le droit sur la fiche du consultant
      (`peutSaisirSalaire`, `renseignerSalaire`). Le RH+ d'un salarié recopie
      le salaire proposé à la Propal dans sa rémunération si elle est vide.
    - **Écrire un coût n'est pas le voir** : deux permissions distinctes. Un
      responsable consulte la marge de son équipe sans négocier les salaires.
      **DEPUIS LE LOT 15, LES PRÉTENTIONS ET LE MONTANT PROPOSÉ SONT RÉSERVÉS
      AUSSI** (règle 55) : décision de Louis, qui remplace celle d'avant.
    - Une mission ANNULÉE avant démarrage n'a occupé personne ; une mission
      « à démarrer » occupe déjà, pour l'avenir. L'écran de staffing dit donc
      « disponible, puis pris le JJ/MM » — sans quoi il mentirait.

20. **Les alertes signalent ; elles ne se réveillent pas.** Corollaire direct
    de la règle 16 : aucune tâche planifiée, aucun minuteur. Deux mécanismes,
    et pas un de plus.

    - **Les trois tâches de renouvellement** (90, 60, 30 jours avant la fin)
      sont ÉCRITES, mais toujours depuis une action humaine : le D+, une
      correction de dates, un avenant signé — `synchroniserAlertesDeFin` dans
      `missions.ts`. L'opération est IDEMPOTENTE, garantie par
      `@@unique([missionId, alerteJours])` : sans cela, déplacer une fin de
      trois semaines ajouterait trois tâches à chaque correction, et
      « À faire » se remplirait de doublons. Un palier déjà passé n'est pas
      créé ; une alerte déjà traitée n'est pas redatée ; à la clôture de la
      mission, celles qui restent sont ARCHIVÉES, jamais supprimées.
    - **Tout le reste se calcule à l'affichage** (`services/alertes.ts`) :
      démarrage en retard, fin qui approche, intercontrat, et depuis le lot 7
      les cinq contrôles financiers (`lireAlertesFinancieres`). Rien n'est
      stocké, donc rien ne peut être périmé — et aucun de ces contrôles ne
      pose de tâche, un test le vérifie en comptant les tâches avant et après.
    - **Un troisième mécanisme, pour une donnée qui doit se figer une fois
      pour toutes** (lot 10g, la clôture d'un challenge à son échéance) :
      ÉCRITE depuis une simple LECTURE — pas un minuteur, mais pas non plus
      une action humaine comme les deux mécanismes ci-dessus — et IDEMPOTENTE
      PAR LA BASE : une mise à jour conditionnelle (`clotureLe IS NULL`) dans
      la même transaction que l'écriture, plus une contrainte d'unicité sur
      ce qui en résulte. Deux lectures concurrentes après l'échéance ne
      figent qu'une fois (`figerChallengeSiEcheance`,
      `services/challenges.ts` ; depuis le 07/12/2026, l'envoi automatique
      d'un point hebdo échu, `envoyerLesPointsEchus`, règle 63). N'étant l'action de personne, elle
      FONCTIONNE MÊME EN MODE « VOIR COMME » — elle ne passe ni par
      `exigerDroit` ni par `exigerPermission` — et se journalise sous
      l'origine dédiée `SYSTEME` plutôt que sous le nom de qui a déclenché la
      lecture.

    Trois choses qu'un contrôle financier doit respecter, apprises en les
    écrivant :

    - **Le mois contrôlé est le dernier mois CLOS**, jamais le mois en cours :
      on ne reproche pas un CRA manquant sur un mois qui n'est pas fini. C'est
      aussi ce qui rend l'écran stable — il ne change pas d'avis le 1er.
    - **Deux contrôles ne doivent pas dire la même chose.** « CRA du mois
      manquant » est un retard de saisie ; « aucun CRA depuis deux mois » est
      une mission arrêtée sans clôture, ou un consultant parti. Le second fait
      taire le premier, parce qu'il le dit plus gravement.
    - **Une alerte qui crie tout le temps ne se lit plus.** Une facture émise
      le mois SUIVANT la prestation est normale (`factureCouvreLeMois`), et
      des frais de déplacement gonflent légitimement une facture : le seuil
      d'écart est un pourcentage ET un plancher en euros, parce que le
      pourcentage seul crierait sur une petite facture et le plancher seul
      laisserait passer un gros écart.

    Le test de la règle 16 cherche les mots `setInterval`, `cron` et
    `node-schedule` dans TOUT le code, commentaires compris : écrire « pas de
    cron » dans un commentaire le fait échouer. C'est volontairement grossier
    — on reformule le commentaire, on ne relâche pas le test.

21. **Un chiffre ne se calcule qu'à un endroit.** CA, marge, taux
    d'intercontrat, entonnoir : tout vient de
    `src/lib/services/pilotage.ts` (et des fonctions pures de
    `src/lib/missions.ts` et `src/lib/business.ts`). Depuis le lot 10a, les
    cold calls, P+, RDV, besoins, CV envoyés, RT, R+ et D+ se comptent dans
    `src/lib/services/indicateurs.ts` (`lireEvenementsActivite`), que
    l'entonnoir, `lireChiffresFinanciers` — donc l'explorateur —, « Ma
    journée », le tableau de bord (lot 10b) et le point hebdo (lot 10f)
    lisent. Trois écrans qui recalculeraient chacun leur CA finiraient par en
    afficher trois différents, et personne ne saurait lequel croire.

    - **Qui ne lit que l'argent le dit** (audit du 16/11/2026) :
      `lireChiffresFinanciers(…, SANS_ACTIVITE)` saute les décomptes
      d'activité — dix requêtes et un balayage des échanges par appel — et
      rend `activite: null`, jamais un zéro. L'explorateur et l'API les
      lisent toujours. Un écran qui l'appelle en boucle (comparaisons, courbe
      hebdomadaire) passe l'option.
    - **Les clauses de chaque indicateur sont écrites UNE fois**
      (`clausesIndicateurs`, `indicateurs.ts`) : le décompte, le détail d'une
      case de la grille (`lireDetailIndicateur`) et ce qui est déjà planifié
      (`lireEvenementsPlanifies`) les relisent. Une case et son détail
      comptent donc la même chose.
    - **Une sélection de prospection aussi** (lot 10c) :
      `selectionnerProspects` (`src/lib/services/prospection.ts`), que la
      base de prospection affiche, que le mode appel parcourt et que « Ma
      journée » compte. Les critères voyagent dans l'adresse et ne se lisent
      et s'écrivent qu'avec `lireFiltresBase` / `versRequete`
      (`src/lib/filtres-prospection.ts`). `npm run test:ecrans` (contrôle 13)
      vérifie que « Appeler cette sélection · N » ouvre une session de N.
      Elle écarte les contacts d'une **ESN concurrente** (`typeCompte`
      `ESN_CONCURRENT`, décision du 26/11/2026), comme le score de compte
      les écarte du classement ; un contact sans entreprise y reste.
    - **Le tarif d'un besoin aussi** (lot 10d) : `tarifDuBesoin`
      (`src/lib/business.ts`) — TJM vendu d'un R+, sinon TJM haut —, lu par
      les colonnes « RT & besoins » (« N sans TJM », `sansTarifDeColonne`).
      Le montant pondéré par la probabilité d'aboutir et ses réglages
      (`probabilite*`, `lirePonderations`) sont RETIRÉS le 23/12/2026 : plus
      aucun écran ne les montrait ; les colonnes dorment en base.
    - **Le jugement aussi a un seul endroit** : « Dans les clous », la
      couleur d'une case se décident dans `src/lib/rythme.ts`
      (fonctions pures, testées sans base). `ma-journee.ts` et
      `tableau-de-bord.ts` assemblent, ils ne comptent ni ne jugent.
      **LA COULEUR D'UNE CASE EST UN DÉGRADÉ** (23/12/2026, `etatCase`,
      `BANDES_CASE`) : réalisé ÷ objectif, au prorata pour la semaine en
      cours — moins de 25 % rouge, 25–50 % orange, 50–75 % ambre, 75–100 %
      vert clair, 100 % et plus vert ; sans objectif, neutre. Jetons
      `case-…` (`globals.css`, `light-dark()`, couples AA). La grille donne
      leur objectif aux semaines À VENIR (le planifié de « RDV planifiés »
      et D+ s'y compare ; le reste montre l'objectif, neutre), et « RDV
      planifiés » lit l'objectif de P+ (`OBJECTIF_DE_LA_LIGNE`,
      `lirePartsDesSemaines`, `tableau-de-bord.ts`) — le point hebdo aussi.

    - **Le recrutement PAR PERSONNE aussi** (09/12/2026) :
      `lireEvenementsRecrutement` (`indicateurs.ts`) compte sourcés
      (« Sourcé par », `sourceParId`, `creeLe` — règle 72), entretiens faits
      (`intervieweurId`, `dateEntretien`), CV envoyés, RT, R+ et D+ (porteur
      du CANDIDAT — côté business, c'est le porteur du positionnement). Aucune
      colonne ne dit qui a fait chaque étape d'un positionnement
      (`etapeParId`, lot I, ne garde que la dernière) : d'où le porteur.
      Chaque fait porte la SOURCE du candidat : le tableau « Par source »
      (`tableauParSource`, pur) les regroupe sans requête à lui. Depuis le
      10/12/2026, « Par source » et « Par origine » ont QUITTÉ le tableau de
      bord pour la page Indicateurs qualité (`lireOriginesEtSources`,
      `services/origines-et-sources.ts`, lecture des indicateurs qualité,
      mois choisi, une ligne par source ou origine). Le bloc Recrutement et le
      tableau « Mon équipe » relisent les mêmes faits ; les « no go »
      passent par `lireMotifsNoGo` (`tableau-recrutement.ts`).

    - Les **filtres de tableau de bord** (ingénieur d'affaires, agence,
      période, portée) s'AJOUTENT au périmètre, ils ne l'élargissent jamais :
      `perimetreRestreint` et `intersection` croisent, ils ne remplacent pas.
    - L'**agence** se filtre de deux façons, et les confondre fausse la
      comparaison : une mission porte son `agenceId` (c'est elle qui facture),
      un besoin et un consultant en héritent par la personne qui les suit.
    - L'**entonnoir business n'est pas cumulé** comme celui du recrutement :
      chaque marche compte un objet différent sur une période. Le taux
      rapproche deux volumes, ce n'est pas un suivi de cohorte, et il peut
      dépasser 100 %.
    - **Les chiffres FINANCIERS suivent la même règle** (lot 7) : les calculs
      purs vivent dans `src/lib/finance.ts`, la lecture dans
      `lireChiffresFinanciers`. Aucune page n'importe `@/lib/finance` — un
      test le vérifie. Les **définitions** de chaque indicateur sont écrites
      dans `docs/VISION.md`, section 4 bis : quand un chiffre surprend, c'est
      elle qui tranche, et c'est là qu'on la corrige.
    - **Deux unités qui ne se mélangent jamais** : les montants venus des
      outils financiers sont en CENTIMES, les TJM et coûts journaliers saisis
      dans le CRM en EUROS entiers. Les deux se rencontrent dans le CA
      réalisé, et la conversion n'est écrite qu'une fois — `caDunJour`. Une
      multiplication par cent de trop fausse un tableau de bord entier sans
      que rien ne proteste.
    - Le **périmètre d'une facture passe par sa MISSION** : elle n'a pas de
      porteur à elle. Conséquence voulue — une facture non rapprochée
      n'appartient à personne, donc seule la direction la voit (comme une
      fiche sans propriétaire).
    - La **ventilation d'un CRA se calcule sur TOUTES les missions du
      consultant**, puis le CA ne retient que celles du périmètre (règle 19).
      Sans cela, un lecteur au périmètre étroit ne verrait qu'une mission,
      croirait la ventilation certaine, et s'attribuerait des jours travaillés
      chez un autre client.
    - **L'EXPLORATEUR N'AGRÈGE RIEN LUI-MÊME** : pour chaque valeur de la
      dimension, il rappelle `lireChiffresFinanciers` avec un filtre de plus.
      C'est plus lent qu'une requête groupée, et c'est assumé — une agrégation
      réécrite donnerait un total différent de celui du tableau de bord. Les
      valeurs de la dimension sont DÉCOUVERTES dans les données de la période
      (pas énumérées depuis la base), et au-delà de soixante lignes il REFUSE
      plutôt que de tronquer : une liste coupée en silence fait que les totaux
      ne retombent plus, sans que rien le dise.
    - **Un total et son détail doivent compter la même chose.** Le filtre des
      missions du détail est EXACTEMENT celui des chiffres, sans borne de
      période : une facture d'octobre règle souvent une mission terminée en
      juin. Borner les missions à la période a produit un total de 12 710 €
      dont le détail affichait « aucune facture » — un défaut que seul l'écran
      révèle. La borne de période ne sert QU'À découvrir les lignes à montrer,
      jamais à décider ce qu'on compte.
    - **Un filtre ne s'écrit qu'une fois.** La clause des factures et celle des
      missions ont d'abord été écrites séparément ; la seconde a oublié les
      restrictions par compte, et l'explorateur affichait le même chiffre
      d'affaires en face de chaque client. Les factures passent désormais par
      `mission: { is: missionsDuPerimetre }`, le même objet.
    - **Une variation se lit dans l'unité de l'indicateur.** Une marge qui
      passe de 30 % à 33 % gagne trois POINTS ; annoncer « +10 % » serait vrai
      arithmétiquement et faux pour tout le monde. Et un mois entier se compare
      au mois entier précédent, pas aux 31 jours qui précèdent — du 31 août au
      30 septembre est juste et incompréhensible.
    - **Les tableaux de bord financiers sont RÉSERVÉS À `VOIR_FINANCE`**
      depuis le lot 15 (règle 55, décision de Louis qui remplace l'ouverture
      à tous) : onglet Finance, explorateur, rapprochement, synchronisation,
      alertes financières, exports financiers. Le périmètre borne ce qu'on voit
      (règle 17), la marge réelle lui reste masquée (règle 19), et les trois
      déclinaisons — entité, agence, personne — rappellent le même
      `lireChiffresFinanciers` plutôt que de regrouper en SQL. **Le masque doit
      tenir dans CHAQUE ligne de comparaison**, pas seulement dans le total :
      sinon il suffirait d'ouvrir « Mon équipe » pour le contourner.
    - **Une vue de tableau de bord se ramène à ce que le rôle permet**
      (`vuePilotageAutorisee`, dans la matrice et non dans l'écran). Retirer
      l'option du sélecteur ne suffit pas : une adresse se tape et un lien se
      partage. Les chiffres restaient justes, mais le titre « Direction »
      au-dessus de son propre portefeuille promettait le groupe — un mensonge
      involontaire, et le défaut existait aussi dans l'écran du lot 5.

22. **Une opération ne se décrit qu'une fois.** Le CRM a trois portes —
    l'interface, l'API HTTP, le serveur MCP — et une seule description des
    opérations : `src/lib/api/catalogue.ts`. La route attrape-tout
    (`/api/v1/[...chemin]`), le document OpenAPI et les outils MCP le
    parcourent ; trois listes écrites à la main auraient divergé au premier
    ajout.

    - Une fonction de service n'entre au catalogue QUE si elle reçoit un
      `Contexte` : sans lui, elle ne vérifie aucun droit et n'applique aucun
      périmètre, et l'exposer ouvrirait tout le CRM à qui détient un jeton.
      `tests/architecture.test.ts` nomme celles qui doivent rester dehors.
    - Le catalogue AIGUILLE, il n'écrit pas : aucune requête Prisma, aucune
      suppression. Un test le vérifie.
    - **Les traces d'accès se lisent dans Administration › Traces d'accès**
      (permission `CONSULTER_TRACES_ACCES`, `services/traces-acces.ts`) :
      exports, lectures par l'API, documents sensibles, consultations de
      variable ou de SALAIRE (une ligne par lecteur, fiche et jour, à
      l'ouverture d'une fiche qui montre le salaire), « voir comme » jusqu'au
      07/12/2026 (règle 15). Ce ne
      sont que des lignes du journal ; la correspondance type → actions est
      `TYPES_TRACE_ACCES` (`referentiels.ts`). Une nouvelle action de trace
      s'y ajoute, sinon elle n'apparaît nulle part. L'export CSV se trace
      lui-même et désamorce les formules (`celluleCsv`).
    - **Une lecture qui rend de l'argent ou des salaires se trace** (audit
      I5) : l'opération porte `trace: "FINANCIERE" | "SALARIALE"`, et
      `executerOperation` — la seule façon d'appeler une opération, pour la
      route comme pour MCP — écrit une ligne `LECTURE_API` par appel réussi,
      avec les paramètres, jamais les valeurs. `tests/architecture.test.ts`
      refuse un `operation.appeler(` hors du catalogue. Une nouvelle lecture
      de ce genre reçoit son `trace`. L'export Excel de l'explorateur écrit de
      même sa ligne `EXPORT` (filtres, nombre de lignes) avant le fichier.
    - Un refus de service devient un statut HTTP à UN seul endroit, par son
      `CodeEchec` (`src/lib/services/contexte.ts`) : VALIDATION → 400,
      DROIT et PERIMETRE → 403, INTROUVABLE → 404, ETAT → 409, sans code →
      422. Un service qui invente son propre code d'erreur fait mentir
      l'API.
    - « Qui agit » reste décidé dans le seul `src/lib/utilisateur-courant.ts`
      (règle 10), que l'identité vienne d'un en-tête de navigateur ou d'un
      jeton d'API.
    - **Deux niveaux de droit peuvent cohabiter derrière la même porte** :
      depuis le lot 7, les chiffres et les contrôles financiers sont ouverts à
      tout le monde (règle 21) tandis que l'explorateur, le rapprochement et la
      synchronisation exigent `SYNCHRO_FINANCE`. Le catalogue n'en décide
      rien : il appelle le service, qui le sait. Une entrée qui trancherait
      elle-même ferait mentir l'écran ou l'API, et un jour les deux.

23. **Rien ne part vers un service d'IA sans autorisation, et tout appel
    laisse une ligne.** Le défaut est « aucun » : tant que `IA_FOURNISSEUR`
    n'est pas renseigné, la fabrique rend un adaptateur qui REFUSE
    (`src/lib/ia/aucune.ts`). On n'obtient pas cette garantie en faisant
    attention, mais en rendant l'inverse impossible.

    - **Un seul fichier importe le SDK** (`src/lib/ia/claude.ts`), et son
      import est paresseux : tant que rien n'est autorisé, il n'est pas même
      chargé.
    - **Un seul service appelle un adaptateur** : `src/lib/services/ia.ts`,
      qui écrit dans `appels_ia` à chaque appel — réussi ou REFUSÉ, car
      savoir que quelqu'un a essayé fait partie de ce qu'on veut pouvoir
      dire. Aucun contenu n'y est consigné : ce qui est parti, pas ce qu'il
      y avait dedans. L'écran `/administration/ia` est la preuve.
    - Ce qui sort est **le minimum** (l'analyse de réunion est supprimée
      depuis le lot 0 bis, ses tables restent) :
      depuis le lot 20, un CV pseudonymisé et un besoin sans client, ou des
      profils numérotés avec leur CV pseudonymisé (règle 60). La recherche
      d'actualités d'une entreprise est SUPPRIMÉE (lot H, 08/12/2026), comme
      l'analyse de réunion : code et case retirés, colonne
      `claudeActualitesActif` et lignes d'`appels_ia` gardées. Jamais un contact ou un
      chiffre « au cas où ».
    - Une sortie de modèle est **revalidée** à l'arrivée (règle 3) : le
      format imposé n'est pas une garantie.
    - **UN CV SE LIT SUR PLACE** (lot 10e) : `src/lib/cv/` extrait le texte
      (`unpdf`, `mammoth`, imports paresseux) et en tire les champs par des
      règles, sans IA. Ni ce dossier ni `services/sourcing.ts` n'importent
      `@/lib/ia`, `@/lib/graph` ou n'appellent le réseau —
      `tests/architecture.test.ts` le vérifie. La lecture N'ÉCRIT RIEN : le
      fichier reste en mémoire jusqu'à la décision, ce qui fait de « Pas de
      réponse : ne rien garder » une absence d'appel, pas un effacement.
    - **UNE SEULE LECTURE POUR TOUT LE CRM** (lot « Pré-remplissage ») : `lireProfil` (`src/lib/cv/profil.ts`)
      reconnaît un export PDF LinkedIn par sa forme fixe (`linkedin.ts`) et
      lit tout autre CV par ses règles et ses périodes (`experiences.ts`,
      toujours « à vérifier »). Sourcing éclair (seule porte de création
      d'un candidat depuis le 09/12/2026, règle 71) et « Nouveau contact »
      l'appellent (`services/pre-remplissage.ts`, sous la
      même vérification « ni IA ni réseau »). Un fichier ne remplit que les
      champs VIDES. Le parcours lu naît avec le candidat, dans sa transaction
      (`preparerExperiencesDuNouveauCandidat`), sans jamais créer de compte.
      Un export LinkedIn ne remplace pas un CV : sans CV il l'est, sinon il
      devient une pièce `PROFIL_LINKEDIN` (`typePieceDuProfil`). Le fichier
      d'un CONTACT n'est pas gardé. LE MÊME PROFIL LINKEDIN ne fait pas deux
      contacts (`verifierLinkedinLibre`, refus qui nomme qui suit la fiche,
      comme l'email). L'opposition au démarchage REFUSE un contact (profil
      LinkedIn compris, par son empreinte) et n'est qu'un AVERTISSEMENT pour
      un candidat (`oppositionCommercialeDe`) — elle vise la prospection, pas
      une candidature. « Créer le compte prospect » depuis un contact passe
      par `preparerCreationCompte` (même clé = refus, nom voisin = filiale ou
      entité distincte), dans la transaction du contact, avec le type (ESN
      concurrente) et le secteur public déclarables comme à l'import.
      **AUSSI EN SAISIE MANUELLE** (décision de Louis du 15/12/2026) : sans
      fichier déposé, le champ « Entreprise » de « Nouveau contact » offre
      « Créer l'entreprise « X » » quand la recherche ne trouve rien, et
      « Créer une nouvelle entreprise » dessous (`NouvelleEntreprise`,
      `formulaire-contact.tsx`) — le MÊME état (`creerCompte`, `nomCompte`),
      les MÊMES champs `nouveauCompte_*` (`ChampsNouveauCompte`, partagés avec
      `CompteLu`) et le MÊME service (`creerContactPrerempli`), donc les mêmes
      refus. Un nom de même clé qu'un compte proposé fait CHOISIR ce compte
      (`compteDeMemeCle`, `src/lib/entreprises.ts`) au lieu d'en créer un. Un
      fichier qui propose déjà la création garde sa case : une seule façon à
      la fois. `npm run test:ecrans` (contrôle 86).

24. **L'IA propose, une personne écrit.** (L'analyse de réunion qui
    produisait des `PropositionIA` est SUPPRIMÉE depuis le lot 0 bis, décision
    de Louis du 08/12/2026 : un outil externe enregistre les réunions. Ses
    tables `reunions_teams` et `propositions_ia` restent, en lecture par
    l'anonymisation et l'export RGPD ; les principes ci-dessous valent pour
    tout usage futur.) Une analyse ne produisait que des `PropositionIA`. Accepter l'une d'elles appelle le service
    ordinaire — `creerActivite`, `creerBesoin`, `creerTache` — avec ses
    validations, ses droits et son journal : l'IA n'a aucun chemin d'écriture
    à elle.

    - L'origine `ANALYSE_IA` dit « proposé par une analyse, accepté par une
      personne ». Ce n'est pas l'IA qui a écrit.
    - **La confiance s'affiche, elle ne s'applique jamais** : aucun seuil
      n'écrit quoi que ce soit tout seul.
    - Une proposition acceptée telle quelle est ACCEPTEE, modifiée elle est
      CORRIGEE. Savoir à quel point on corrige l'IA est la seule façon de
      juger si elle vaut la peine.
    - **La transcription n'est conservée nulle part** : lue chez Microsoft,
      envoyée, jetée. En garder une copie ajouterait une durée de
      conservation à justifier pour les paroles de personnes extérieures au
      groupe. Et **pas d'analyse sans consentement enregistré** : le service
      refuse si l'on ne dit pas comment les participants ont été informés.

25. **Ce qui vient d'un outil extérieur est délégué, déclenché par un humain,
    et idempotent par la base.** Microsoft Graph est lu avec le jeton de
    CHACUN (`src/lib/graph/`), chiffré en base (règle 12) : le CRM ne voit
    que ce que la personne voit déjà, et une réunion organisée par le client
    ne remonte pas.

    - **Rien ne se synchronise tout seul** (règle 20) : on remonte ses
      échanges, on importe un fichier — on le
      demande.
    - **UNE SEULE ÉCRITURE VERS MICROSOFT** (lot 10e) : l'email
      d'information RGPD d'un candidat sourcé (`Mail.Send`,
      `src/lib/graph/envoi.ts`, appelé par le seul
      `services/information-rgpd.ts`). Il part de la boîte de qui clique,
      APRÈS un aperçu, vers l'adresse de la fiche À CET INSTANT — le service
      refuse si elle a changé depuis l'aperçu. Jamais d'envoi automatique :
      l'adresse lue dans un CV peut être fausse. Le retard (un mois, article
      14) se calcule à l'affichage, il ne se réveille pas.
    - Tout ce qui remonte porte `sourceExterne` et `sourceExterneId`, UNIQUE
      en base : échanges Outlook, tâches du radar de prospection. La garantie
      d'idempotence vient de la BASE, pas d'une promesse du code — un outil
      de veille exporte des fenêtres qui se recouvrent, et « À faire » rempli
      de doublons ne se répare pas, il se vide. Ces deux champs sont des clés
      externes, donc techniques : ils ne vont pas dans `CHAMPS_SUIVIS`.
    - **FLUNTER** (lot « Connexions API », `services/flunter.ts`,
      interrupteur `CONNEXION_FLUNTER`) : chacun importe SES appels
      sortants, d'un bouton (Mes connexions), en « Appel sortant » à son nom
      — donc des cold calls comptés comme une saisie. `sourceExterneId`
      « flunter:<uuid> » unique ; contact reconnu par email puis par numéro
      (`cleTelephone`, un numéro partagé n'est pas une clé) ; un contact
      opposé n'est PAS consigné, il est nommé ; un inconnu est gardé
      (ci-dessous). Jamais l'enregistrement.
      **LA TRANSCRIPTION ET SON RÉSUMÉ SONT GARDÉS** (décision de Louis du
      15/12/2026, qui revient sur « ni transcription, ni résumé ») :
      `transcript` et `transcriptResume` de Flunter s'écrivent sur l'échange
      importé (`Activite.transcriptFlunter`, `resumeTranscriptFlunter`, migration
      additive `20261231300000_transcription_flunter`), dans sa transaction, par
      la provenance (`Provenance`, `activites.ts`, hors du schéma Zod : un
      appelant d'API n'écrit pas une « transcription Flunter ») ; jamais
      réécrits au réimport ; ni journalisés (contenu d'un échange remonté, hors
      `CHAMPS_SUIVIS`), ni sur le miroir, ni chez un inconnu gardé. Ce sont les
      paroles d'un tiers : VIDÉS à l'anonymisation d'un contact et d'un candidat
      (règle 16), RENDUS par l'export RGPD (« Transcription Flunter »,
      « Résumé de la transcription »), JAMAIS envoyés à Claude — portés par un
      échange, ils sont rangés avec les commentaires (règle 60). Sur la fiche
      contact, repliés dans l'historique (« Transcription Flunter »), rien sans
      eux, aucun lecteur audio. Pas d'interrupteur ni de réglage.
      `tests/services/transcription-flunter.test.ts`,
      `tests/services/flunter-enrichi.test.ts`, `tests/services/ia-claude.test.ts` ;
      `npm run test:ecrans` (contrôle 84).
      **DEPUIS LE 08/12/2026, LE CRM ÉCRIT CHEZ FLUNTER** (décisions de
      Louis, `services/flunter-envoi.ts`, `src/lib/flunter/ecriture.ts`,
      allumé en RECETTE depuis le 10/12/2026, en PRODUCTION depuis le
      11/12/2026, avec `CONNEXION_FLUNTER` et `RDV_FLUNTER_A_CONFIRMER` ;
      `ENVOI_FLUNTER` et `FLUNTER_AUTO` COUPÉS EN RECETTE depuis le
      18/12/2026 — elle partage l'organisation Flunter de la production, et
      457 contacts d'une campagne live en sont sortis, règle 40) :
      `FLUNTER_AUTO` relit les appels des deux derniers jours à l'ouverture
      de Ma journée et du Mode appel — la TOUTE PREMIÈRE lecture d'une
      personne (aucune ligne `lectures_flunter`) remonte 90 jours, une fois
      (18/12/2026 ; en échec, elle se retentera) — cinq minutes au moins entre deux
      lectures, garanti par la base (`lectures_flunter`, mise à jour
      conditionnelle), jamais en « voir comme », une panne se tait. DEPUIS
      LE 11/12/2026, APRÈS L'AFFICHAGE : la page ne l'attend plus,
      `RelectureFlunter` (`src/components/flunter/`) appelle l'action
      `relireMesAppelsFlunter` au montage et rafraîchit la page si des
      appels ont été lus — mêmes services, seul le moment change ;
      `ENVOI_FLUNTER` fait d'une liste la campagne d'appel de qui l'envoie
      (une liste s'envoie EN ENTIER, décision du 10/12/2026 : tout contact
      visible avec un numéro lisible et non opposé, prospect ou chez un
      client, suivi par un collègue ou non — le tri des contacts déjà
      travaillés se fait en composant la liste, pas à l'envoi ; les
      écartés NOMMÉS ; renvoyer ajoute
      les nouveaux et retire les sortants ; ligne `EXPORT` objet `FLUNTER`
      AVANT l'envoi)
      **PAR LOTS, SANS PLAFOND** (correctif du 14/12/2026, incident
      WJ4N3DHG : un envoi d'une seule requête mourait vers 490 contacts,
      coupé par Azure à ≈ 230 s) : un appel du service = un lot
      (`depuis`, au plus `CONTACTS_PAR_LOT` contacts et `BUDGET_LOT_MS` de
      travail), la liste relue à chaque lot dans un ordre stable ; l'écran
      enchaîne les lots (« 300 sur 1 120… ») et cumule le compte rendu
      (`cumulerLots`, `src/lib/flunter/lots.ts`). Les écartés de la liste et
      la ligne `EXPORT` au premier lot, les retraits au dernier. Une coupure
      ne perd que le lot en cours ; une limite de Flunter (429) arrête avec sa
      raison (`arret`) et « Reprendre l'envoi » repart du rang atteint ; un
      refus d'UN contact ne coûte que lui. **SEULS LES NUMÉROS FRANÇAIS
      PARTENT** (`numeroPourFlunter`, `src/lib/flunter/numero.ts`, pur) : un
      numéro étranger (« Numéro étranger (+49) ») ou non valide reste sur la
      fiche, et le contact est écarté et nommé.
      `tests/services/flunter-lots-numeros.test.ts` et pose « ne pas appeler » (`doNotCall`) sur tout
      contact opposé que Flunter connaît, en le retirant des campagnes. Ce
      rattrapage lit l'ÉTAT (`optOut` et `nePasAppelerLe` vide), pas les
      portes qui posent une opposition : il tourne avant chaque envoi et à
      chaque relecture. Rien d'autre ne s'écrit chez Flunter.
      **LE CRM NE RETIRE PLUS UN CONTACT D'UNE CAMPAGNE POUR UNE
      RÉSERVATION** (décision de Louis du 18/12/2026, qui remplace « pas de
      double appel par Flunter » du 14/12/2026 : c'est la synchro par
      réservation qui a vidé une campagne live de 457 contacts). L'envoi
      part EN ENTIER, réservés par un collègue compris ; ni la relecture
      (`FLUNTER_AUTO`) ni l'envoi ne retirent un contact parce qu'il est
      réservé — `retirerLesReservesDesCampagnes` et
      `motifReserveParUnCollegue` sont supprimés. Trois retraits seulement :
      l'OPPOSÉ (« ne pas appeler » puis retrait, `signalerOppositionsAFlunter`,
      règle 4), le contact SORTI de la liste ou d'une campagne remplacée
      (`retirerLesSortisDesCampagnes`, règle 87) et, au dernier lot d'un
      envoi, celui qui ne part plus (sorti, opposé, sans numéro français).
      Deux BM ne s'appellent pas le même prospect PAR ACCIDENT grâce à la
      COMPOSITION de la liste (règle 80 : la réservation d'un collègue y est
      une case cochée par défaut), jamais par un retrait silencieux.
      `tests/services/flunter-sans-retrait-reservation.test.ts`.
      **L'ISSUE D'UN APPEL** (08/12/2026, `src/lib/flunter/issues.ts`, pur) :
      messagerie → répondeur, sans réponse → NRP, sinon la correspondance
      réglée dans Administration › Aide à l'appel (`issues_flunter`,
      `services/flunter-issues.ts`, `GERER_MODELES_ACCROCHE`, journalisée,
      objet `ISSUE_FLUNTER`), sinon une déduction du libellé. Une issue ne
      vaut que répondeur, NRP, pas intéressé ou à rappeler : un RDV ou un
      besoin se saisissent dans le mode appel, jamais déduits.
      **UN RDV PRIS DANS FLUNTER SE CONFIRME EN P+** (10/12/2026,
      interrupteur `RDV_FLUNTER_A_CONFIRMER`, `services/rdv-flunter.ts`) :
      quand le DERNIER résultat Flunter d'un contact dit « Rendez-vous pris »
      — correspondance réglée (`issues_flunter` → « RDV pris — à confirmer »,
      `ISSUES_REGLABLES`), sinon le libellé exact (`libelleDitRendezVous`,
      résultat ou statut du lead), `resultatDitRendezVous`, pur — et qu'aucun
      P+ n'est consigné depuis cet appel, l'AUTEUR de l'appel (l'échange
      importé à son nom) lit « N rendez-vous pris via Flunter à confirmer »
      dans Ma journée, chaque contact nommé. Calculé à l'affichage (règle 20),
      rien n'est créé à l'import : l'appel reste sans issue. « Consigner le
      P+ » ouvre le P+ prérempli (contact, compte) : DATE obligatoire, compte
      rendu facultatif, par `creerActivite` au nom de qui confirme
      (`confirmerRdvFlunter`, jamais en « voir comme »). Jamais un contact
      opposé ou marqué « ne pas appeler », ni un contact hors de vue
      (règle 17). **UN CHECK MANUEL AVANT DE CONSIGNER** (15/12/2026) :
      chaque ligne offre « Voir la fiche » (`/contacts/[id]#echanges`) et
      « C'est déjà fait » (`marquerRdvFlunterDejaConsigne`), qui l'écarte SANS
      créer de P+ quand le RDV a déjà été saisi à la main — un clic, ni motif
      ni confirmation, jamais en « voir comme », mêmes conditions que la
      confirmation. Un MARQUEUR technique (`rdv_flunter_traites`, contact et
      date du geste, comme `contacts_flunter` : ni archivé ni journalisé
      lui-même, aucune colonne vers Utilisateur) et une ligne `DECISION` au
      journal du contact (champ « RDV Flunter »). Il ne vaut que pour les
      appels qui le PRÉCÈDENT : un appel Flunter « RDV pris » plus récent
      rouvre l'alerte. Le dédoublonnage automatique (un P+ depuis l'appel) ne
      change pas. Hors de l'API, comme la confirmation. Depuis le 19/12/2026,
      un P+ du contact à un jour près de la date saisie fait demander
      « consigner quand même ? », et la carte montre les RDV déjà bookés — la
      MÊME détection que l'agenda Outlook (règle 89, `rdv-deja-bookes.ts`).
      `npm run test:ecrans` (contrôle 73).
      **UN RÉSULTAT CORRIGÉ DANS FLUNTER SUIT** (11/12/2026,
      `resultatsChanges`, `services/flunter.ts`) : un appel DÉJÀ importé,
      actif, à son auteur, DERNIER appel Flunter d'un contact ni opposé ni
      archivé, dont le résultat diffère du miroir (ou donne une autre issue
      déductible) n'est pas recréé : il rejoint `refleterEtatFlunter` avec
      son résultat frais — miroir, statut du contact, donc l'alerte « RDV à
      confirmer ». L'issue de l'APPEL ne suit que vers une issue déductible
      (journalisée, droit de modifier l'échange) ; « RDV pris » n'en pose
      aucune, la date ne bouge jamais. Inchangé, il reste « déjà connu » et
      rien n'est réécrit. Le bilan compte `resultatsMisAJour`.
      `tests/services/flunter-resultat-change.test.ts`.
      **LE CONTEXTE PART, LE STATUT REVIENT** (10/12/2026) : à l'envoi,
      cinq champs personnalisés (`CHAMPS_CRM`, `src/lib/flunter/preferences.ts` ;
      le cinquième, « LinkedIn (CRM) », porte l'adresse du profil ENTIÈRE ou
      rien — une adresse ne se coupe pas, `linkedinEnvoyable`,
      créés chez Flunter s'ils manquent, jamais un autre champ touché — un
      `PUT` remplace TOUS les champs : on relit et on fusionne) portent le
      contexte composé par `src/lib/flunter/contexte.ts` depuis
      `lireAvantAppel` et `lireAideAppel` — jamais un compte rendu, une note,
      un prénom de consultant ni un montant. Au retour
      (`services/flunter-retour.ts`), un MIROIR technique (`contacts_flunter` :
      statut du lead, issue, nombre d'appels COMPTÉ en base, dernier appel)
      et le statut du contact, journalisé : statut du lead par
      `statuts_flunter` (Administration › Aide à l'appel,
      `GERER_MODELES_ACCROCHE`, objet `STATUT_FLUNTER`), sinon l'issue du
      dernier appel — et l'issue PRIME sur un statut de lead qui ne dit
      qu'« on a appelé » (« En cours » → Contacté) : « Pas de réponse » fait
      « Ne répond pas » (décision du 10/12/2026) ; un résultat qui n'est pas
      une issue du Mode appel (« Numéro invalide », « Intéressé ») range par
      son libellé, sauf s'il est réglé. Jamais sur un opposé.
      **UN LEAD CHAUD EST « CONTACTÉ »** (22/12/2026, décision de Louis, qui
      remplace « Intéressé » du 18/12, `statutParDefaut`) : sans réglage,
      « Warm lead », « Hot lead », « Intéressé » et un succès (gagné, qualifié)
      rangent en `CONTACTE`, comme un rappel, une relance, une discussion et un
      rendez-vous PRIS (RDV, meeting). « Intéressé » n'est plus réglable
      (`STATUTS_DEDUCTIBLES`) ; un réglage ancien qui le visait se LIT
      « Contacté » (`ramenerInteresse`). Un tel lead reste PARLANT
      (`leadDitDeLInteret`) : il prime sur l'issue du dernier appel, comme
      quand il faisait « Intéressé » — un « Pas de réponse » ne l'écrase pas.
      Flunter ne pose JAMAIS « Rencontré » (`RENCONTRE`, hors des statuts
      réglables) et ne fait jamais redescendre un contact (`statutApresIssue`) :
      « Rencontré » attend le RDV effectué dans le CRM (règle 85).
      **LE LIBELLÉ EXACT, JAMAIS UN NUMÉRO** (10/12/2026) : résultats et
      statuts de lead sont gardés dans `referentiels_flunter`
      (`services/flunter-referentiels.ts`, copie technique), relus à chaque
      import, et à l'affichage quand le cache a un jour ou ne connaît pas une
      valeur — au plus toutes les cinq minutes, jamais par un minuteur. La
      carte Flunter et la colonne « Dernier résultat » du Mode appel
      affichent le libellé de Flunter tel quel (`libelleResultatFlunter`),
      « Résultat Flunter » en dernier recours ; la correspondance ne sert
      qu'à ranger le contact. Le statut CRM est un badge en tête de la fiche
      contact. `npm run test:ecrans` (contrôle 70). L'AUDIO n'entre jamais :
      `recordingUrl` et `voiceMailMessageUrl` ne sont JAMAIS lus — un test
      refuse ces deux noms dans le code Flunter, et le test d'architecture
      toute colonne d'enregistrement ou de messagerie vocale. `npm run test:ecrans` (contrôle 66).
      **UN APPEL VERS UN INCONNU EST GARDÉ** (`appels_flunter_inconnus`,
      `services/flunter-inconnus.ts`), à son seul auteur, dans Mes
      connexions : « Créer le contact » ouvre « Nouveau contact »
      pré-rempli de ce que Flunter sait (mêmes contrôles : compte proposé,
      email ET numéro dédoublonnés, opposition), puis consigne l'appel sur
      la fiche ; « Ignorer » l'écarte. Une fois traité, l'IDENTITÉ gardée
      est EFFACÉE — seule reste la ligne d'idempotence. Donnée personnelle
      de l'utilisateur (règle 31). Un appel vers un contact OPPOSÉ n'est
      pas gardé ; une empreinte d'opposition (règle 4) refuse la création.
    - **Données minimales** : le sujet, la date, le sens et les participants
      connus d'un email — jamais son corps. Ce qu'on ne reçoit pas ne peut ni
      traîner dans un journal, ni partir par erreur vers un service d'IA.
    - La provenance est posée par le code qui la connaît, **hors du schéma
      Zod** : dans le schéma, un appelant d'API pourrait faire passer une
      saisie pour un email remonté, et l'historique mentirait.

26. **Vers Payfit, Qonto et Pennylane, on ne fait que LIRE** (principe 9 de
    `docs/VISION.md`). Les CRA se saisissent dans Payfit, les factures se font
    dans Qonto ; le CRM rapproche, calcule et alerte. Aucun connecteur de
    `src/lib/finance/` n'expose d'écriture, n'émet de POST, PATCH ou PUT, ni
    ne touche à la base — `tests/architecture.test.ts` le vérifie. Une
    correction se fait dans l'outil source : deux vérités sur un même montant,
    et c'est la comptabilité qui tranche contre nous.

    - **Le défaut est « aucune »**, comme pour le service d'IA (règle 23) :
      tant que `FINANCE_PAIE` et `FINANCE_FACTURATION` ne sont pas
      renseignés, la fabrique (`src/lib/finance/source.ts`) rend un
      adaptateur qui REFUSE, avec un message qui dit quoi renseigner. Pas un
      zéro : dans un tableau de bord, un chiffre d'affaires de zéro euro se
      croit, une absence de données se corrige.
    - **La source nomme l'OUTIL, pas le tuyau.** L'export CSV des factures
      Qonto porte la même source `QONTO` que l'API Qonto, et la même clé
      `sourceExterneId` — construite au seul endroit qui le sache
      (`cleCra`, `cleFacture`… dans `source.ts`). Sans cela, brancher l'API
      plus tard créerait une seconde série de lignes au lieu de mettre à jour
      la première.
    - **Deux interfaces, pas une** : `SourcePaie` et `SourceFacturation`.
      Payfit ne connaît aucune facture, Qonto aucun salarié, et aucun des
      deux ne remplacera l'autre. Une interface unique obligerait chaque
      connecteur à refuser la moitié de ses méthodes — un refus qui n'est pas
      une erreur, donc qu'on ne sait plus distinguer d'une panne.
    - **Une ligne écartée est NOMMÉE**, jamais comptée en silence
      (`LigneEcartee`) : un connecteur qui rend « 47 lignes » sans dire qu'il
      en a jeté trois fait croire à un chiffre complet.
    - **L'API QONTO** (lot « Connexions API », `src/lib/finance/qonto.ts`,
      interrupteur `CONNEXION_QONTO`) : GET seulement, mêmes clés que
      l'export ; HT = total − TVA, reçus en centimes ; un règlement se lit
      sur la facture (aucun endpoint d'encaissements). Les clés
      (`QONTO_IDENTIFIANT`, `QONTO_CLE_SECRETE`) désignent Qonto d'elles-mêmes ;
      absentes ou référence de coffre non résolue (`secretDeLEnvironnement`),
      c'est « non configuré », sans trace de synchronisation.
    - **PAYFIT PAR SON JOURNAL COMPTABLE** (02/12/2026,
      `src/lib/finance/payfit.ts`, interrupteur `CONNEXION_PAYFIT`) : seul
      `accounting-v2` est lu ; coût = débits − crédits des comptes 64 par
      `contractId`, même clé que l'export. Une charge sans contrat est
      écartée ; un journal sans détail par salarié est REFUSÉ. Ni bulletin
      PDF, ni CRA, ni notes de frais par l'API (décision de Louis).
    - **Payfit ne sait pas pour quel client un jour a été travaillé** : son
      endpoint rend un total par contrat et par mois, sans projet ni mission.
      La ventilation d'un CRA par mission est donc un RAPPROCHEMENT fait dans
      le CRM, jamais une donnée qu'on prétendrait avoir reçue.
    - **Les tables miroir sont des modèles TECHNIQUES**, comme `ImportBatch` et
      `ConnexionMicrosoft` : ni archivées, ni journalisées. On ne range pas une
      copie, on la resynchronise ; et les journaliser remplirait l'historique
      du bruit d'une synchronisation — « jours travaillés : 20 → 20,5 », écrit
      par personne. Seules les colonnes de rapprochement
      (`candidatId`, `compteId`, `missionId`) sont des décisions du CRM, et
      c'est le rapprochement qui porte le journal.
      **Depuis le lot 17**, une ligne SAISIE à la main (source `SAISIE`,
      règle 57) n'est pas une copie mais une décision : elle se journalise
      (`CRA_SAISI`, `FACTURE_SAISIE`), et seul `finance-saisie.ts` l'écrit.
    - **Une donnée qu'on ne sait pas rattacher EXISTE quand même** :
      `candidatId`, `compteId` et `missionId` sont facultatifs, et une ligne
      sans eux se compte en « Non affecté ». La refuser la perdrait, et un
      total incomplet qui ne se signale pas est pire qu'une erreur visible.
    - **Rien ne se supprime, là non plus** : une facture retirée chez le
      fournisseur — Qonto permet d'effacer un brouillon — reçoit
      `absenteDepuisLe` et sort des totaux. L'effacer ferait changer un
      chiffre d'affaires passé sans que rien ne l'explique. Et **l'absence ne
      se constate que sur la fenêtre demandée** : synchroniser octobre ne doit
      pas effacer septembre des totaux.
    - **Un seul service écrit dans les miroirs** :
      `src/lib/services/finance-synchro.ts`. Il exige le droit
      `SYNCHRO_FINANCE`, **n'écrit que ce qui a changé** — sinon `modifieLe`
      avancerait partout à chaque passage et ne dirait plus ce qui a bougé —,
      et **ne touche JAMAIS aux colonnes de rapprochement** : elles
      n'apparaissent dans aucune de ses charges de mise à jour, de sorte que le
      code qui les écraserait n'existe pas. Une synchronisation qui perdrait
      chaque nuit le rapprochement de la veille est le défaut le plus coûteux
      que ce lot puisse produire.
    - **La trace survit à l'échec** : la ligne de `synchros_financieres` est
      créée EN ÉCHEC avant la lecture, puis confirmée. Une synchronisation
      interrompue laisse une ligne visible, là où l'absence de ligne se
      confondrait avec « personne n'a essayé ». En revanche, une demande
      refusée faute de configuration ne laisse rien : elle n'a parlé à
      personne.
    - **Aucun chemin de fichier ne vient de l'appelant.** Un export déposé
      arrive en OCTETS et le nom du fichier est reconstruit depuis
      l'identifiant de la synchronisation — même protection que l'import de
      contacts. Un chemin accepté d'un appel d'API serait une lecture
      arbitraire du disque.
    - **Le rapprochement PROPOSE, une personne confirme** (comme l'IA au lot 6,
      règle 24). `src/lib/finance/rapprochement.ts` classe des propositions par
      sûreté — SIREN, numéro de TVA, email, nom — et n'écrit rien. Aucun seuil
      n'affecte tout seul : un rapprochement FAUX déplace du chiffre
      d'affaires d'un client vers un autre et ne se voit qu'à la fin du
      trimestre, tandis qu'un rapprochement MANQUANT se voit tout de suite — il
      s'appelle « Non affecté ».
    - **Une confirmation est une RÈGLE mémorisée**, pas un geste isolé
      (`rapprochements_financiers`, la seule table financière journalisée).
      Elle s'applique à tout ce qui porte sa clé, et aux lignes que les
      synchronisations suivantes apporteront — `appliquerRapprochements` est
      appelé après chaque lecture. Un rapprochement qu'il faudrait refaire
      chaque mois ne serait pas fait.
    - **Il n'y a pas de fonction pour SUPPRIMER une règle** : se tromper de
      cible se répare en confirmant la bonne, ce qui re-pointe du même coup
      tout ce qui était rattaché. Une règle supprimée laisserait des lignes
      rattachées par une décision qui n'existe plus.
    - **Ce qui n'a pas de clé stable ne se mémorise pas.** Une facture sans
      référence de commande reçoit sa mission sur elle-même
      (`affecterMissionAFacture`) : fabriquer une règle sur son numéro, qui
      change à chaque facture, remplirait la table de règles mortes.
    - **Une clé qui se replie sur un NOM se compare en mémoire.** Tous les
      exports ne portent pas d'identifiant de client : la clé devient alors le
      nom normalisé, et la normalisation du CRM (accents, espaces, forme
      juridique) n'est pas celle de PostgreSQL. Un `where` écrit en SQL
      enregistrait la règle sans rattacher une seule facture — l'écran
      annonçait un succès et la ligne revenait.

27. **Un montant est un entier de CENTIMES, une quantité un entier de
    CENTIÈMES.** Extension de la règle 2 : aucun flottant dans la couche
    financière, et la division n'arrive qu'à l'affichage. Même raison que les
    jours civils de la règle « pièges connus » : un chiffre qu'on additionne
    mille fois ne doit pas dépendre d'un arrondi binaire — 0,1 + 0,2 ne fait
    pas 0,3 en flottant. Les noms portent la contrainte (`…Centimes`,
    `…Centiemes`), et `src/lib/finance/valeurs.ts` est le seul endroit qui lit
    un montant écrit par un humain. Il **refuse** ce qu'il ne sait pas lire
    plutôt que de recoller des chiffres : « 12,3,4 » rend `null`, pas 123,40.

    **UN SALAIRE EST UN BRUT ANNUEL EN CENTIMES** (corrections terrain V1) :
    prétention, salaire proposé, rémunération (`…SalaireCentimes`,
    `salaireAnnuelCentimes`). Il se saisit par UN composant, `ChampSalaire`
    (`src/components/ui/champ-salaire.tsx`) : un montant en euros, « / an » ou
    « / mois » (×12, `src/lib/salaires.ts`), l'équivalent affiché dessous, et
    AUCUN minimum ni avertissement (décision de Louis). Ne pas réécrire un
    champ de salaire à la main. Le TJM proposé a sa colonne
    (`propositionTjm`) : un champ ne mêle plus deux unités. Les anciennes
    colonnes en k€ restent en base, sans plus être lues ni écrites.

28. **Aucune liste native. Une seule liste à choix pour tout le CRM**
    (`src/components/ui/liste-choix.tsx`, lot 9a). Le `<select>` du navigateur
    ne montre pas ce qu'on a retenu sans se dérouler, et sa version multiple
    affiche deux lignes et demie d'une liste de quinze : le reste se devine en
    faisant défiler. `ListeChoix` pose les choix en ÉTIQUETTES lisibles,
    cherche au-delà de huit options, se pilote au clavier (motif ARIA
    « select-only combobox »), et dit ce qu'il faut quand la liste est vide
    comme quand rien ne correspond — et, avec `actionSansCorrespondance`
    (15/12/2026), propose quoi faire d'un clic ou d'Entrée (« Créer
    l'entreprise « X » »). `tests/architecture.test.ts` refuse le
    retour d'un `<select>` ou d'un `<optgroup>` dans `src/app` et
    `src/components` — la balise fait dix caractères, c'est le réflexe de
    n'importe qui, et seul un test mécanique tient la règle.

    - **Le formulaire ne voit aucune différence** : chaque valeur retenue est
      écrite dans un `<input type="hidden" name="…">`, donc `FormData.get()`
      et `getAll()` la retrouvent. Aucune action serveur n'a eu à changer.
    - **Mais le `required` du navigateur ne s'applique pas à un champ caché** :
      une liste obligatoire est refusée par le SERVEUR, qui est de toute façon
      le seul à faire autorité (règle 3). Le message arrive dans le bandeau du
      formulaire, qui récapitule déjà les champs manquants.
    - **Un `<label htmlFor>` ne l'ouvre plus** : ce n'est pas un contrôle de
      formulaire natif, et un `<div role="combobox">` n'est pas « étiquetable ».
      Le libellé reste le nom accessible de la liste — les lecteurs d'écran le
      lisent —, mais cliquer dessus ne fait rien. On clique la liste.
    - **Un menu flottant s'ouvre toujours dans le portail partagé, jamais en
      `absolute` dans son conteneur** (`Flottant`,
      `src/components/ui/flottant.tsx`, 13/11/2026). L'en-tête de page, les
      cartes et les tableaux portent `overflow-hidden` pour leur décor : un
      panneau `absolute` y était rogné, sans erreur. `Flottant` rend le
      panneau dans `<body>`, l'accroche à son bouton (au-dessous, au-dessus
      faute de place), règle sa hauteur sur la place disponible et le
      replace au défilement. Liste à choix, menu « Mon profil », panneau
      « Attribuer », bulle d'actions : tous passent par lui, et sa PILE sait
      qu'une liste ouverte dans un menu n'est pas un clic « ailleurs ».
      `tests/architecture.test.ts` refuse `top-full`, `bottom-full` et tout
      autre `createPortal`. On ne retire pas l'`overflow-hidden` d'un
      conteneur : c'est le menu qui sort.
    - **Une liste sans option vide ne retient plus rien toute seule.** Un
      `<select>` sélectionnait sa première ligne par défaut, et deux champs en
      vivaient sans le dire. Une liste obligatoire sans `libelleVide` reçoit
      donc une `valeurInitiale` explicite, sinon elle part vide.

29. **Un compte s'OUVRE à son premier D+, et une ouverture ne se rejoue pas**
    (lot 9b). Le glossaire disait déjà qu'un compte devient client à son
    premier D+ ; depuis le lot 9b, ce passage fait QUATRE choses de plus,
    toutes dans la transaction du D+ (`faireDuCompteUnClient`, `missions.ts`) :
    le compte est ATTRIBUÉ à qui a fait ce D+, lui et tous ses contacts
    QUITTENT les listes de prospection, et l'ouverture est CONSIGNÉE (la
    prime du variable en dépend, règle 39).
    **DEPUIS LE 08/12/2026, L'OUVERTURE SE CÉLÈBRE AU PREMIER R+** (décision
    de Louis) : le D+ ne diffuse plus rien. Un R+ chez un client qui n'a
    encore eu aucune mission NON ANNULÉE (une mission naît au R+, règle 18 ;
    une mission annulée avant démarrage laisse le compte « à ouvrir »,
    `MISSION_QUI_OUVRE_LE_COMPTE`, `indicateurs.ts`), qui n'était pas client
    avant le CRM et sans ouverture consignée, porte `ouverture` dans son
    annonce (`lireAnnonceRPlus`, `ouvertureAuRPlus`,
    `services/annonces-rplus.ts`), jugé à l'INSTANT de ce R+ (un R+ repris
    se juge à sa nouvelle date) ; l'écran montre alors « Nouveau client » à
    la place du R+ « salle de marché ». Son compteur « Comptes ouverts cette
    année » compte les comptes dont la PREMIÈRE mission non annulée est de
    l'année
    (`compterOuverturesAuRPlusDeLaSociete`) ; l'indicateur « Ouvertures »
    des tableaux de bord et la prime restent au D+.

    - **L'idempotence vient de la BASE** : `compteId` est unique dans
      `ouvertures_de_compte`. « L'annonce est émise une seule fois par
      compte » n'est pas une promesse du code mais une contrainte — même
      raisonnement que `sourceExterneId` (règle 25) et que
      `@@unique([missionId, alerteJours])`. Un second D+ chez le même client
      ne réouvre rien et ne change pas le porteur : le compte appartient à qui
      l'a OUVERT.
    - **La sortie des listes ignore le périmètre.** Filtrer y laisserait les
      interlocuteurs suivis par une autre équipe, qui recevraient la campagne
      suivante. Une règle de démarchage n'est pas une information
      commerciale : elle ne se cloisonne pas, exactement comme l'opposition au
      démarchage (règle 17).
    - **Le refus de remise en prospection vit dans UN fichier**,
      `src/lib/prospection.ts`. Il ferme sur l'ouverture OU sur le statut
      client : l'une est le fait, l'autre se saisit à la main. **DEPUIS LE
      18/12/2026, CE N'EST PLUS UN REFUS À L'ENTRÉE D'UNE LISTE** (décision de
      Louis, règle 80) : la case de la fiche, l'ajout en masse et l'import
      passent par la porte commune, où « Exclure les clients » est une CASE,
      décochée par défaut. La sortie des listes au premier D+ ne change pas.
    - **L'ATTRIBUTION EN CASCADE n'est pas codée, elle tombe du périmètre.**
      Un Founder confie une région à un Directeur, qui en confie une part à
      ses Responsables, qui répartissent entre leurs Managers : la chaîne se
      déduit d'une seule condition — « la personne qui reprend est dans mon
      périmètre » (`attribuerComptes`, `comptes.ts`). L'écrire telle quelle
      serait revenir aux rôles que le lot 8 a démontés ; ajouter un niveau à
      l'organigramme ne demande aucune ligne de code. La permission est
      `REPARTIR_SES_COMPTES`, jamais `PROSPECTION_MODIFIER` : attribuer ne
      modifie pas une fiche mais son porteur. La cascade S'ARRÊTE au
      périmètre — les contacts portés par un collègue qu'on ne voit pas
      restent chez lui, et leur nombre est ANNONCÉ.
    - **L'attribution du D+, elle, ne passe PAS par là** : elle est une
      conséquence, pas une décision de répartition. Un ingénieur d'affaires
      qui gagne un client doit le recevoir sans porter la permission de
      répartir.
    - **SEULS LES FOUNDERS ATTRIBUENT** (décision de Louis du 08/12/2026) :
      changer le porteur d'un compte OU d'un contact, à la création comme à la
      modification, demande `REPARTIR_SES_COMPTES` (`refusChangementDePorteur`,
      `droits.ts`) — d'un clic depuis la fiche (« Attribuer »), en masse depuis
      la liste. Le champ « Propriétaire » n'est montré qu'à qui le peut
      (`peutReattribuer`). Un compte créé par un BM reste à son nom ; un
      Founder le réattribue.
    - **« COMPTES À PRENDRE » EST SUPPRIMÉ** (lot 0, 08/12/2026) : personne
      ne s'attribue un compte lui-même ; seuls les Founders attribuent.

30. **Ce qui se diffuse en direct ne se réveille jamais tout seul** (lot 9b).
    L'annonce du R+ (dont le premier d'un client se montre en ouverture de
    compte, règle 29) est le SEUL endroit du CRM où quelque chose atteint
    un écran que personne n'a rafraîchi. Elle tient sans un seul minuteur, et
    c'est ce qui la rend compatible avec les règles 16 et 20.

    - **Un flux SSE** (`/api/annonces`), et aucun « ping » périodique. Azure
      coupe un flux resté silencieux ; `EventSource` SE RECONNECTE de
      lui-même, en renvoyant `Last-Event-ID`, et le serveur rejoue alors ce
      qui est tombé pendant la coupure (`rPlusDepuisLe`, règle 69). Rien ne se
      réveille, rien n'est perdu.
    - **UN PREMIER OCTET À LA CONNEXION, obligatoire** : tant que rien n'est
      écrit, la réponse reste en attente et le navigateur ne considère pas le
      flux ouvert — il rouvrait plusieurs fois par seconde. Une ligne de
      commentaire SSE (`: …`), envoyée UNE fois, vide le tampon. Ce n'est pas
      un ping.
    - **Le bus vit en mémoire** (`src/lib/annonces.ts`), sur `globalThis`
      pour survivre au rechargement à chaud. ⚠️ CELA SUPPOSE UNE SEULE
      INSTANCE, ce qu'est le plan App Service (`capacity: 1`) : passer à deux
      demanderait un relais partagé, et aucune annonce ne franchirait
      l'intervalle en attendant.
    - **L'annonce suit la société du compte** (audit du 16/11/2026) : on
      la reçoit si l'on est d'une des sociétés du compte ou rattaché au
      Groupe, ou si le réglage `annoncerOuverturesAuGroupe`
      (`ParametresPilotage`, FAUX par défaut, Réglages généraux) est
      actif. La règle est écrite une fois (`recoitLOuverture` et
      `clauseOuverturesRecues`, `services/ouvertures.ts`) et le direct, le
      rattrapage et l'historique la suivent tous les trois.
    - **Le bus ne porte qu'un identifiant** : la route relit la base avant
      d'envoyer. Une annonce fabriquée en mémoire pourrait dire autre chose
      que la base, et c'est l'annonce qu'on croirait.
    - **Diffusion APRÈS le commit**, jamais dedans : une transaction qui
      échouerait ensuite aurait annoncé une ouverture qui n'a pas eu lieu.
    - **Elle ne fait perdre aucune saisie** : aucun `router.refresh()`, aucune
      navigation, aucun rendu de la page au-dessous. Elle est montée une fois
      dans `layout.tsx`, donc elle ne remonte jamais. Elle ne vole pas le
      focus (`aria-live="polite"`). Depuis les corrections terrain V1 elle
      est PLEIN ÉCRAN (confettis aux couleurs de la charte), et depuis le
      08/12/2026 elle RESTE JUSQU'AU CLIC ou à Échap (règle 69) — SAUF si une
      saisie est en cours : elle se pose alors en bandeau, en haut, que seul
      un clic ferme. « Réduire les animations » retire les confettis.
    - **L'AUTEUR LA REÇOIT SANS LE FLUX** : l'écran du R+ (fiche besoin,
      tableau des besoins) reçoit l'annonce dans la réponse de son propre
      geste et la remet à l'écran (`annoncerRPlusLocalement`) ; une annonce
      n'est jamais montrée deux fois. Le candidat n'y est nommé qu'à qui voit
      le besoin (règle 17).
      Chaque diffusion écrit une ligne au journal du serveur avec le nombre
      d'écrans connectés. Si, en ligne, le flux ne traverse pas Easy Auth, le
      repli décidé par Louis est un rattrapage simple (une vérification toutes
      les 30 secondes) — à poser seulement si la recette à deux navigateurs
      échoue.

    **Le second flux, `/api/activite` (lot 10b), ne porte AUCUNE donnée** :
    « une activité a bougé », émis par `signalerActivite()`
    (`src/lib/signaux-activite.ts`) APRÈS le commit des services qui changent
    un indicateur, et par `changerArchivage`. Le tableau de bord, qui l'écoute,
    relance son rendu serveur (`router.refresh()`, regroupé sur une seconde) et
    recalcule avec le périmètre de qui regarde — un signal vide n'apprend rien
    à personne. Ce rafraîchissement est réservé aux écrans de LECTURE : il
    ferait perdre une saisie partout ailleurs. Une nouvelle écriture qui
    change un indicateur appelle `signalerActivite()` après sa transaction.

31. **Un utilisateur part, il ne disparaît pas**
    (`src/lib/services/depart-utilisateur.ts`). Trois gestes, et l'écran
    choisit pour qui hésite :

    - **SUPPRIMER** seulement s'il n'a laissé AUCUNE trace — une invitation
      faite par erreur. Presque toutes les tables désignent un utilisateur en
      `onDelete: SetNull` : une suppression mal gardée ne serait PAS refusée
      par la base, elle effacerait en silence l'auteur de chaque geste. D'où
      `REFERENCES_A_UN_UTILISATEUR`, la liste de TOUTES ces colonnes, que
      `tests/services/depart-utilisateur.test.ts` confronte à `schema.prisma`.
      **Ajouter une relation vers Utilisateur = l'ajouter à cette liste**, sinon
      le test devient rouge. Une simple mention au journal (« Propriétaire :
      lui → un autre ») compte aussi ; l'histoire de SA propre fiche, non.
    - **ORGANISER UN DÉPART** dans tous les autres cas : tout ce qu'il porte
      passe à UNE personne, fiche par fiche au journal, puis il est désactivé,
      le tout dans une transaction. Une mission close et une tâche faite
      gardent leur porteur — changer celui d'une mission terminée déplacerait
      son chiffre d'affaires dans tous les tableaux de bord. Le transfert des
      fiches est `transfererPortefeuille` (`perimetre.ts`), le même que la
      réattribution de l'organigramme : écrit deux fois, l'un aurait oublié
      les candidats.
    - **ANONYMISER** une fiche DÉSACTIVÉE (règle 16). Le journal désigne les
      gens par leur identifiant : changer la fiche en « Ancien utilisateur
      n°X » change le nom partout, et l'historique reste cohérent. Une fiche
      anonymisée est figée — `modifierUtilisateur` la refuse.

    Tout se confirme en retapant le nom, comparé par le SERVICE. Le dernier
    COSMIC FOUNDER actif ne part pas (`refusDernierFondateur`, écrit une fois
    pour les trois portes), et personne ne se fait partir soi-même. Depuis le
    09/12/2026, les trois portes refusent aussi le COMPTE CRÉATEUR
    (`refusSurLeCreateur`, règle 15) et, sauf pour lui, une personne qui
    porte Admin CRM (`refusSurAdminCrm`, règle 61) — `refusCommun`, dans cet
    ordre : soi-même, créateur, Admin CRM, dernier fondateur. Les trois
    gestes restent HORS du catalogue d'API : ils ne se défont pas.

    **UNE ADRESSE MAL TAPÉE SE CORRIGE, ELLE NE SE SUPPRIME PAS** (15/12/2026,
    `corrigerAdresseUtilisateur`, `utilisateurs.ts`). L'adresse n'est posée
    qu'à l'invitation et `schemaUtilisateur` ne la porte pas : une faute de
    frappe bloquait la connexion Microsoft et Flunter, et la suppression est
    fermée dès la première trace. Un schéma à part (`schemaCorrectionAdresse`,
    même validation que l'invitation), gérer les utilisateurs, jamais en
    « voir comme », fiche anonymisée figée, `refusSurLeCreateur` puis
    `refusSurAdminCrm`, la même unicité nommée qu'à l'invitation, au journal
    (« Adresse e-mail : ancien → nouveau »), AUCUNE absence de trace exigée.
    HORS de l'API elle aussi : l'adresse décide à qui la fiche s'ouvre.
    Lien « Corriger l'adresse e-mail » sur la ligne (Utilisateurs,
    Organigramme) ; `npm run test:ecrans` (contrôle 83).

    **UN DÉSACTIVÉ QUITTE LES SÉLECTEURS, LES FILTRES ET LES IMPORTS**, mais
    reste dans la pyramide (`descendanceDe`) : ses affaires restent visibles
    de son responsable. Toute nouvelle liste de personnes à CHOISIR filtre
    `actif: true` — un import qui le reconnaissait lui rendait des fiches.

32. **Les données appartiennent au groupe ; les sociétés bornent l'accès**
    (lot 9d, section 3 ter de `docs/VISION.md`). Trois dimensions, et
    `perimetreDe` les tient toutes : la PYRAMIDE, les SOCIÉTÉS de la
    personne (`utilisateurs_societes`, une ou plusieurs), et les ACCÈS
    PARTAGÉS à des comptes d'une autre société.

    - **LES SOCIÉTÉS SONT DES DONNÉES** (table `societes`, service
      `src/lib/services/societes.ts`) : on en ajoute une depuis
      l'organigramme, sans livraison.
      Le `code` est la clé — recopié sur chaque fiche et dans le journal, il
      ne change jamais (règle 14) ; un nouveau code se valide en base, pas
      dans une liste fermée. Le Groupe VECTIO (`couvreLeGroupe`) OUVRE toutes
      les sociétés et n'en PORTE aucune : un besoin, un compte, un contact
      naissent dans l'une des sociétés de leur créateur
      (`choisirSocietePorteuse`), jamais au Groupe.
    - **LE COSMIC FOUNDER EST TOUJOURS AU GROUPE** (lot 10·0), qu'une ligne
      de `utilisateurs_societes` le dise ou non : l'habilitation VERROUILLÉE
      vaut rattachement au Groupe. Sans cela, un fondateur rattaché à rien ne
      voyait rien et ne pouvait rattacher personne, pas même lui — c'était
      l'état de la base réelle. La règle est écrite UNE fois,
      `src/lib/rattachement-groupe.ts`, en fonction (fiche lue) et en clause
      Prisma (liste) : toute question « est-il au Groupe ? » y passe.
      `creer-fondateur` pose aussi le rattachement en données. Et seul le
      COSMIC FOUNDER modifie SES PROPRES sociétés (toujours pas sa propre
      habilitation) ; pour tout autre, c'est la règle de l'habilitation.
    - **UNE FICHE NAÎT AVEC SES SOCIÉTÉS, OU PAS DU TOUT** (lot 10·0) :
      `inviterUtilisateur` vérifie TOUT avant d'écrire — adresse,
      habilitation, responsable, agence, sociétés (`verifierSocietesAttribuables`,
      la même fonction que pour rattacher une fiche existante) — et nomme
      TOUS les blocages d'un coup. Puis fiche, sociétés et journal dans UNE
      transaction. Une société au moins est obligatoire ; l'écran la
      pré-remplit quand c'est évident (sociétés du responsable, sinon l'unique
      société du créateur), jamais le Groupe.
    - **LA PORTÉE « GROUPE » N'OUVRE PLUS TOUT** : elle ouvre toute la
      pyramide, et les sociétés bornent le reste. Seul qui cumule portée
      groupe et rattachement au Groupe a le périmètre `total`. Un raccourci
      « portée groupe = tout voir » écrit ailleurs ferait voir Consulting à un
      Directeur Mistral : c'était le cas à quatre endroits avant ce lot.
    - **UN FILTRE PAR OBJET, et plus de `filtrePerimetre`** : il ignorait la
      société, et un appel oublié l'aurait ignorée en silence. Le retirer a
      fait désigner chaque appel par le compilateur. Ces filtres rendent leur
      clause sous `AND` : beaucoup d'appelants l'étalent dans une clause qui
      porte déjà un `OR`.
    - **UN ACCÈS PARTAGÉ OUVRE LES FICHES, JAMAIS LES CHIFFRES**
      (`acces_comptes`, `src/lib/services/acces-comptes.ts`) : le compte, ses
      contacts, échanges, tâches, besoins, positionnements, missions en cours
      et leurs consultants. TJM vendu, coût, marge, CA restent masqués
      (`masquerChiffres`, `missions.ts` ; le TJM du R+ dans `besoins.ts` et
      `positionnements.ts`), et tout CHIFFRE se calcule avec
      `perimetreDe(contexte, { partages: false })` — pilotage, explorateur,
      alertes. En écriture, on modifie le compte et ses contacts, on consigne,
      on positionne, on y crée un besoin DE SA SOCIÉTÉ ; on ne touche pas aux
      besoins ni aux missions de l'autre.
    - **ON N'OUVRE UN COMPTE QU'EN LE VOYANT PAR SA SOCIÉTÉ** : un accès
      prêté ne se reprête pas. Permission `ACCORDER_ACCES_COMPTES`.
      L'échéance se constate à la lecture (`accesOuverts`), sans minuteur
      (règle 20). Une demande et son accord sont la même ligne ; rien ne se
      supprime, tout se journalise (objet `ACCES_COMPTE`).
    - **CE QU'ON DIT D'UN COMPTE QU'ON NE VOIT PAS** : chez qui, suivi par
      qui, quel Founder référent (`decrireCompteAilleurs`) — rien d'autre. Le
      refus porte `compteDejaOuvert` pour que l'écran offre « Demander
      l'accès » ; la recherche de comptes rend ces cas dans `ailleurs`.
    - **CE QU'ON DIT D'UNE MISSION D'UNE AUTRE SOCIÉTÉ** (18/12/2026) : la
      même idée — elle EXISTE pour tout le groupe, en résumé (société,
      client, consultant, intitulé) et comptée par société
      (`lireMissionsDuGroupe`, règle 17) ; ses chiffres, ses dates et sa fiche
      restent à son rattachement. Un accès partagé au compte ouvre toujours la
      mission elle-même, sans ses chiffres (ci-dessus).
    - **LE JOURNAL ET LES MENUS AUSSI** : `lireJournal` rend vide l'historique
      d'une fiche qu'on ne voit pas, et les listes d'options des formulaires
      prennent le périmètre en premier paramètre, obligatoire.
    - **UN CANDIDAT ET UN CONSULTANT PORTENT UNE SOCIÉTÉ** (11/12/2026,
      `Candidat.entite`, un code de `societes`, jamais le Groupe). Elle
      n'ouvre ni ne ferme rien : le vivier reste ouvert à tous (règle 17).
      À la naissance, `choisirSocieteDuCandidat` (`societes.ts`) : à l'ÉCRAN
      (sourcing éclair), une société unique est posée d'office, plusieurs
      demandent un choix ; l'import la fait choisir ; l'API prend la société
      du contexte. Elle se modifie sur la fiche candidat et consultant
      (`modifierChampCandidat`, champ `entite`, journalisée, jamais en « voir
      comme »). Les listes Candidats et Consultants l'affichent et offrent un
      filtre « Société » FACULTATIF. Les calculs par société (ETP, chiffres)
      passent toujours par `Mission.entite`. La migration
      `20261231250000_entite_candidat` l'a reprise : mission active, sinon la
      plus récente, sinon une société du porteur, sinon « mistral », une ligne
      `MIGRATION` au journal par fiche. `tests/services/entite-candidat.test.ts` ;
      `npm run test:ecrans` (contrôle 75).
    - `tests/services/societes.test.ts` tient la frontière entre deux
      sociétés, et `npm run test:ecrans` (contrôle 10) l'éprouve à l'écran.

33. **Un rendez-vous a une vie, un besoin a un pipeline calculé, un
    objectif se fixe en cascade** (lot 10a, section 3 bis de
    `docs/VISION.md`).

    - **P+ = rendez-vous PRIS, RDV = rendez-vous RÉALISÉ**, chez un prospect
      comme chez un client. L'étape stockée est `P_PLUS` pour tout
      rendez-vous business ; le RDV se lit sur `etatRendezVous` (PRIS,
      REALISE, ANNULE, NON_HONORE). Un P+ se compte à `rendezVousPrisLe`, un
      RDV à `dateActivite` une fois réalisé ; un P+ annulé reste un P+. La
      valeur `RDV` de `ETAPES_BUSINESS` ne sert plus qu'à l'affichage et aux
      filtres.
    - **L'ÉTIQUETTE `natureCompte` EST FIGÉE À LA PRISE**, comme
      `etapeBusiness` l'était : recalculée, elle réécrirait les objectifs
      « prospects » des semaines passées. « Client » = une ouverture (D+) OU
      `dejaClientAvantCrm` — `compteEstClient`, `src/lib/business.ts`, écrit
      une fois. Le STATUT saisi sur le compte n'y entre pas. La case
      `dejaClientAvantCrm` a sa permission (`DECLARER_CLIENT_HISTORIQUE`), y
      compris à l'import, où un « oui » coche et rien ne décoche (règle 5).
    - **LA RELANCE DU LENDEMAIN N'EST PAS UNE TÂCHE** : `listerRendezVousAConclure`
      la calcule à l'affichage (règles 16 et 20). Elle n'est posée qu'à
      l'auteur du rendez-vous. Le seul chemin qui fasse d'un P+ un RDV est
      `conclureRendezVous`, qui exige compte rendu et prochaine action —
      sauf « Business first » allumé (règle 63) : valeurs par défaut.
    - **LE STATUT D'UN BESOIN SE CALCULE** (`statutBesoinCalcule`, pur) et
      s'écrit par `recalculerStatutBesoin`, dans la transaction de
      l'écriture qui le change — CV envoyé, RT, R+, D+, mission annulée,
      positionnement archivé —, journalisé. Seuls PERDU et ANNULE
      (« Abandonné ») se décident, avec un motif de LA BONNE liste, jamais
      après le D+ ; `modifierBesoin` ne touche plus au statut. La migration du
      lot 10a recopie la règle en SQL pour la reprise : c'est la seule autre
      écriture, et elle ne doit pas en avoir de troisième.
    - **LE RETOUR ARRIÈRE** (17/12/2026, décision de Louis) : dans Besoin &
      RT, ← ou le glisser ramène un positionnement d'UNE étape, par les
      services existants — R+ → RT : `annulerMission` (motif de la liste)
      puis `changerEtapePositionnement` ; RT → Shooté : le second seul,
      permis depuis le RT uniquement. Les dates du RT et du R+ restent. Un
      D+ verrouille (`POSITIONNEMENT_MISSION_DEMARREE`).
      `tests/services/retour-arriere-pipeline.test.ts` ; `npm run test:ecrans`
      (contrôle 92).
    - **QUI FIXE UN OBJECTIF SE LIT DANS L'ORGANIGRAMME** (`refusFixation`,
      `objectifs.ts`) : ses n-1 directs avec `FIXER_OBJECTIFS`, et soi-même
      seulement sans responsable. Jamais le nom d'une habilitation (règle 15).
      **LES FOUNDERS AGISSENT À TOUS LES NIVEAUX** (décision de Louis du
      10/12/2026, `fixeATousLesNiveaux` : `FIXER_OBJECTIFS` et
      `VOIR_DIRECTION`) : l'objectif et les taux de TOUTES les sociétés, le
      périmètre de n'importe qui, la part perso de n'importe qui
      (`fixerPartPerso(…, { utilisateurId })`). Les autres répartissent entre
      leur part et leurs N-1, sans changer leur propre total ; le bandeau
      société est en lecture seule pour eux. Le GRAND CHIFFRE de chaque carte
      du bandeau se saisit d'un clic, DANS TOUTES LES VUES (décision de Louis
      du 10/12/2026) : R+ et Calls se tapent, les étapes du milieu restent
      proposées en gris et se reprennent. Tout est journalisé, la période
      comprise ; rien en « voir comme ».
    - **L'OBJECTIF D'UNE SOCIÉTÉ À TOUTES LES ÉCHELLES** : tapé en semaine,
      mois, trimestre ou année, il est l'objectif de CETTE période (le mois :
      `objectifs_societes` ; le reste : `objectifs_societes_periodes`, objet
      `OBJECTIF_SOCIETE_PERIODE`). Un seul calcul, pur,
      `resoudreObjectifSociete` (`src/lib/objectifs-societe-periodes.ts`) :
      vers le bas on DIVISE (arrondi au-dessus, année → trimestres → mois →
      semaines du jeudi), vers le haut on ADDITIONNE, et une valeur TAPÉE
      PRIME toujours — seule en noir, avec la somme d'enfants tous tapés ;
      puis l'entonnoir par les taux à la période affichée. Le service le lit
      par `lireObjectifSociete`, jamais à côté. La DIVISION elle-même
      (`enfantsDe`, `parentDe`, `partDeChaqueEnfant`, `partsDesMois`) vit dans
      `src/lib/periodes-objectifs.ts`, partagé avec l'objectif personnel.
    - **L'OBJECTIF PERSONNEL AUSSI, À TOUTES LES ÉCHELLES** (décision de
      Louis du 18/12/2026) : périmètre et part perso se tapent en semaine,
      mois, trimestre ou année, dans les quatre vues de l'écran Objectifs.
      Tapé au trimestre ou à l'année, il s'ÉCRIT dans ses mois (origine
      `DIVISION` ; `originePartPerso` pour la part perso, migration additive
      `origine_part_perso`) : seulement les mois en cours ou à venir (un mois
      passé — donc validé — ne change plus), jamais un mois tapé POUR LUI-MÊME
      (`SAISIE`, `ARRONDI`), que seule une saisie au mois change. **LA PÉRIODE
      SE RELIT COMME ON L'A TAPÉE** (correctif du 23/12/2026, `moisADiviser`,
      `repartirLeReste`, `periodes-objectifs.ts`) : ce que les autres mois
      comptent déjà À L'ÉCRAN (`valeursDesMois`, la même lecture) est retiré,
      et le RESTE se partage EXACTEMENT entre les mois libres, l'unité de plus
      aux premiers. Le 23 décembre, « 24 » sur l'année met dans décembre ce
      qui manque, et l'année se relit 24 (elle se relisait 2). Moins que les
      mois figés : REFUS, qui le dit ; aucun mois libre : refus aussi. Retaper
      la période remplace ce qu'elle avait divisé ; la vider le retire. Le
      trimestre et l'année restent la SOMME de leurs mois, et toutes les
      lectures (cascade, point hebdo, Ma journée, variable) lisent les mêmes
      lignes mensuelles qu'avant. (La part perso « relue sans périmètre » du
      même jour, `partsSansPerimetre`, est retirée : depuis la somme
      automatique ci-dessous, toute part perso EST un objectif, lu partout.)
      **L'ÉCHELLE SE DIT** : « Objectifs mensuels / trimestriels / annuels »
      (`ECHELLES_OBJECTIFS_AFFICHEES`) et « la somme des 12 mois, de janvier à
      décembre » sur le tableau, l'échelle sur chaque bandeau
      (`data-periodicite-affichee`). Une valeur fixée par quelqu'un, à
      n'importe quelle échelle, est en noir ; grise, seulement ce que le CRM
      propose. `tests/services/objectifs-perso-echelles.test.ts`,
      `tests/services/objectifs-founders-periodes.test.ts` ; `npm run
      test:ecrans` (contrôles 97 et 135).
      Une période est un TEXTE « AAAA-MM-JJ » (`src/lib/periodes.ts`) : une
      date à minuit de Paris serait la veille en UTC. Une cible de CA ou de
      marge est en centimes, d'ETP en centièmes (règle 27), toujours un
      multiple entier (règle 38). Une cible vidée garde la ligne du mois,
      valeur vide : l'historique est le journal.
    - **OBJECTIFS EN CASCADE** (décision de Louis du 09/12/2026, qui
      remplace « la part n'est jamais stockée ») : à chaque niveau,
      objectif du PÉRIMÈTRE = MA PART PERSO + somme des périmètres de mes
      N-1. **DEPUIS LE 23/12/2026, POUR UNE COLONNE DE L'ENTONNOIR, CE
      PÉRIMÈTRE EST UNE SOMME CALCULÉE** (décision de Louis) : « Total du
      périmètre » = part perso + périmètre de chaque N-1, en lecture seule
      (`sommeCascade`, `calculerCascadePersonne`, purs ; `preparerCascade`,
      `services/objectifs.ts`, récursif, au mois comme à la semaine). Une
      personne qui a une équipe COMMERCIALE (`aUneEquipeCommerciale` : un
      profil hors pilotage, règle 73, est transparent) ne reçoit plus de
      périmètre tapé : `fixerObjectif` le REFUSE (ETAT, « il ne se tape
      plus »), et une valeur ancienne en base est IGNORÉE à la lecture. Sa
      ligne de N-1 dans le tableau se lit « Somme de son équipe ». Une
      FEUILLE (sans N-1) garde son périmètre fixé par son N+1 seul
      (`refusFixation`), qui est aussi sa part perso. La PART PERSO
      (`partPerso`) se CHOISIT par la personne elle-même (`fixerPartPerso`,
      0 permis) ou un Founder ; vide, elle n'est plus « le reste » : la
      personne n'a PAS d'objectif à elle (`sansPartPerso`, `rythmes-objectifs.ts`)
      — sa case reste neutre dans la grille, son point hebdo et Ma journée,
      jamais face à zéro. « Reconduire » recopie la part perso d'une
      personne qui a une équipe. D+, ETP, marge et qualité ne sont pas de
      l'entonnoir : leur périmètre se tape toujours. L'objectif de chaque
      SOCIÉTÉ reste FACULTATIF (Founders, `objectifs_societes`,
      `fixerObjectifSociete`, jamais le Groupe) : posé, il se compare à la
      somme de ses TÊTES (`tetesDeLaSociete`) et le bandeau dit l'écart,
      « 3 R+ non répartis » (orange) ou « 2 R+ au-dessus » (bleu),
      `etatRepartition` ; absent, aucun badge. Le RECENSEMENT des lecteurs
      (23/12/2026) : grille et point hebdo (`lireCasesDesSemaines`), Ma
      journée, jauges du Cockpit et « Mon équipe », l'écran Objectifs
      passent TOUS par `lireObjectifsSurPeriodes` → `preparerCascade` ; le
      variable ne lit aucune colonne de l'entonnoir (marge, ETP, D+ seuls),
      les alertes aucun objectif. Les réalisations se lisent là où elles se
      calculent (`indicateurs.ts`) : soi contre sa part perso, l'équipe
      contre le périmètre. `tests/services/objectifs-grille-total.test.ts` ;
      `npm run test:ecrans` (contrôle 136).
    - **L'ENTONNOIR SE DÉDUIT DU R+** (`deduireEntonnoir`) : RT, CV envoyés,
      besoins, RDV, P+ et calls sont PROPOSÉS, arrondis au-dessus, par les
      TAUX de la société (`taux_entonnoir`, `fixerTauxEntonnoir`, Founders,
      journalisés) — sinon le taux RÉEL des six derniers mois clos (5 faits
      au moins, `services/taux-entonnoir.ts`), sinon `TAUX_PAR_DEFAUT`. Une
      valeur SAISIE n'est jamais recalculée : changer un taux ne change que
      les propositions. Grisée tant qu'elle est proposée, noire une fois
      saisie. **LES TAUX SE RÈGLENT DANS LES DEUX SENS** (bandeau d'une
      société, décision de Louis du 23/12/2026) : taper une VALEUR recalcule
      le taux qui y ENTRE, `valeur(amont) ÷ valeur(tapée)` au pour mille
      (`tauxDepuisValeurs`, `transitionEntrante`, `src/lib/objectifs-cascade.ts`,
      le seul calcul), dans la transaction de `fixerObjectifSociete`,
      journalisé ; taper un TAUX avec la période affichée retire la valeur
      AVAL tapée de cette période (ligne gardée, valeur vide, journalisée),
      qui se re-déduit — `amont ÷ taux`, arrondi au-dessus. LE DERNIER TAPÉ
      FAIT FOI : une valeur ou un taux tapé EN AMONT ne bouge jamais, une
      période passée garde ses valeurs, un taux dérivé n'écrit jamais une
      valeur (3 ÷ 13 = 23,1 %, et 13 se relit 13) — aucune boucle. Le taux
      est celui de la SOCIÉTÉ, pour toutes ses périodes ; un taux envoyé sans
      période (API d'avant) ne retire rien. `tests/services/taux-double-sens.test.ts` ;
      `npm run test:ecrans` (contrôle 137). P+ et RDV comptent TOUS les rendez-vous : un ancien objectif
      « prospects seulement » se relit comme un total. L'écran
      (`lireCascade`, `cascade-objectifs.tsx`) n'affiche plus le D+ (gardé
      en base) ; ETP et qualité restent dans « Autres objectifs ».
      **LE RÉEL SOUS LA CIBLE** (23/12/2026) : sous chaque taux de la
      flèche, le taux MESURÉ (`reelPourMille`, rendu par `retenirTaux` avec
      les mêmes comptages) — vert s'il tient une cible SAISIE, rouge sinon ; ton
      NEUTRE quand la cible est rabattue sur le réel ou le défaut (rien à
      battre, un vert tromperait) ; « — »
      sous `MINIMUM_POUR_UN_TAUX_REEL` faits à l'entrée, jamais un zéro
      inventé. Calculé à la lecture (règle 20). `tests/jauges-cockpit.test.ts`.
    - **LES ETP EN MISSION** (`lireEtpEnMission`) comptent des PERSONNES
      (lot 16) : une personne en mission = 1, temps partiel compris, au
      dernier jour de la période — AUJOURD'HUI pour la période en cours —,
      pour qui porte la mission, salariés et freelances. Le taux
      d'occupation garde son chemin (`changerTauxOccupation`, journalisé) et
      sert au variable et à la vigilance, plus aux ETP.

34. **Lisible d'abord, et un menu court** (décision du 12/11/2026, mise en
    œuvre au lot 10h). Aucun texte sous 12 px ; l'échelle des textes, des
    graisses et des contrastes se règle par les jetons de
    `src/app/globals.css`, jamais écran par écran. Le menu latéral cible
    est fixé dans `docs/PROMPTS-LOTS.md` (lot 10h) : une nouvelle page ne
    crée pas d'entrée de menu de sa propre initiative ; elle s'ouvre depuis
    une entrée existante, un onglet, la bulle d'actions ou la recherche ⌘K,
    sauf décision contraire de Louis.

    **UNE EXCEPTION DÉCIDÉE PAR LOUIS** (13/11/2026) : « Challenge » a son
    entrée, dans MANAGEMENT après Objectifs, pour qui porte
    `GERER_CHALLENGES` ou participe à au moins un challenge public ; pour
    les autres elle est ABSENTE, jamais une page vide.

    **UNE SECONDE EXCEPTION** (03/12/2026) : « Moulinette », dans
    FINANCE en dernier, pour TOUS. C'est une entrée « outil » (`outil`, sans `href`) : elle ouvre
    la fenêtre de la bulle, elle ne mène à aucune page, et ⌘K ne la compte
    pas parmi les destinations (`estLienDeMenu`).

    **LE MENU DE GAUCHE EST FIXÉ PAR LOUIS ET NE SE TOUCHE PLUS SANS SON
    ACCORD EXPLICITE** (décision du 08/12/2026, qui remplace le menu court du
    lot S1). Exactement, dans cet ordre : Tableau de bord, Mode appel,
    Besoins & RT, Comptes & contacts, Candidats, Objectifs, Challenge,
    Missions, Consultants, Finance (tous : le CA estimé de son périmètre),
    Direction (`VOIR_DIRECTION`, les Founders — ajoutée au lot C à la demande
    de Louis), Moulinette (tous), et Administration en dernier pour qui y a
    droit. Rien d'autre.
    Ajouter, retirer, renommer ou déplacer une entrée — même « provisoirement »,
    même derrière un interrupteur — demande son accord écrit dans la
    conversation ; `tests/plan-du-site.test.ts` (`MENU_DE_LOUIS`) le tient.
    Ma journée est le premier onglet du Tableau de bord et l'accueil (`/`) ;
    l'Explorateur s'ouvre depuis Finance et ⌘K, qui le met en tête
    (`HORS_MENU_COURT`). Mes échanges est masqué de ⌘K, de la bulle et des
    fiches (Microsoft Graph ne l'ouvre pas en ligne) ; Réunions est supprimée
    (lot 0 bis). L'interrupteur `MENU_COURT` est retiré (10/12/2026) : ces
    effets sont permanents.

    **LE PLAN DU SITE EST UN FICHIER** (`src/lib/plan-du-site.ts`, lot 10h) :
    le menu, les onglets du tableau de bord, les tuiles de l'administration,
    la rubrique « Aller à… » de ⌘K et les redirections des anciennes
    adresses y sont écrits une fois. `ROUTES` y déclare, pour CHAQUE page de
    `src/app`, ses points d'accès ; `tests/plan-du-site.test.ts` échoue si
    une page n'y figure pas, si un lien déclaré n'existe pas dans le fichier
    cité, ou si une habilitation livrée perd une page qu'elle avait. **Créer
    une page = la déclarer là, avec au moins un point d'accès réel.** Une
    adresse qui change reçoit une redirection (`REDIRECTIONS`), temporaire.

    **LA TAILLE DU TEXTE SE RÈGLE DANS `globals.css`** : `text-xs` 12 px (le
    plancher), `text-sm` 15 px (le texte courant), `text-titre` 28 px,
    `text-chiffre` 32 px en 800. Aucun `text-[…px]` ni `fontSize` dans un
    composant — `tests/architecture.test.ts` les refuse, comme un jeton sous
    12 px ou un texte secondaire sous le contraste AA. Si un écran déborde,
    on corrige la mise en page (largeurs, retours à la ligne), jamais la
    taille. « Taille du texte : grande » (Mon profil) agrandit la base du
    document : tout est en `rem`.

35. **Comment un contrat se paie ne se décide qu'à un endroit** (lot 10e) :
    `remunerationDuContrat` / `remunerationDe` (`src/lib/referentiels.ts`),
    salaire, TJM ou l'un ou l'autre. Prétention exigée à l'EC1, montant de la
    Propal, pièce du D+, ETP salariés / freelances : tout passe par elle, et
    jamais par un `typeContrat === "FREELANCE"` écrit à la main — c'est ainsi
    que le portage aurait été oublié. Son `switch` est EXHAUSTIF (`never`) :
    un nouveau type de contrat ne compile pas tant qu'on n'a pas dit comment
    il se paie.

36. **Le point hebdo lit la grille, se fige à l'envoi et se voit par la
    ligne hiérarchique** (lot 10f, `src/lib/services/points-hebdo.ts`,
    section 3 bis de `docs/VISION.md`).

    - **SES CHIFFRES SONT LES CASES DE LA GRILLE** : `lireCasesDesSemaines`
      (`tableau-de-bord.ts`), appelée par la grille ET par le point. Ne pas
      réécrire de calcul à côté — `test:ecrans` (contrôle 16) compare les
      deux à l'écran. Les faits marquants passent par `lireFaitsMarquants`
      (`indicateurs.ts`), sur les mêmes clauses que le décompte.
    - **FIGÉ AU PREMIER ENVOI**, dans la même transaction : chiffres
      (`points_hebdo_chiffres`, objectif en CENTIÈMES — un objectif dérivé
      du mois vaut 1,9) et faits (`points_hebdo_faits`, des RÉFÉRENCES de
      fiches, jamais du texte). Une réouverture ne les recalcule pas.
    - **QUI VOIT ET QUI VALIDE SE LIT DANS LA PYRAMIDE**, jamais dans la
      portée : `ascendantsDe`, `validateurAttendu`, `roleDansLaLigne`
      (`src/lib/point-hebdo.ts`, pur). `perimetreDe` avec une portée
      « groupe » ouvre tout le monde — il ferait voir à un Founder le point
      d'un autre Founder. Le n+1 valide, plus haut on valide « à la place
      de », un n+1 désactivé cède au suivant actif.
    - **RIEN N'EST CRÉÉ D'AVANCE** (règle 20) : « à remplir » est l'absence
      de ligne, « en retard » et « hors période » se calculent
      (`etatDuPoint`). La date de désactivation se lit au JOURNAL (`actif :
      true → false`) — la fiche ne la garde pas.
    - **AUCUNE SUPPRESSION, AUCUN ARCHIVAGE** : un point validé se rouvre,
      motif facultatif (règle 62), au journal. `rgpd-utilisateurs.ts` vide ses textes
      libres à l'anonymisation d'un partant.
    - **UN POINT ÉCHU PART TOUT SEUL** (règle 63), pour les QUATRE dernières semaines écoulées
      (`SEMAINES_SURVEILLEES`) : une semaine plus ancienne, échue avant la
      mise en service, reste « en retard » — rien n'est envoyé
      rétroactivement.

    **L'APPLICATION REFUSE DE DÉMARRER HORS DE `Europe/Paris`**
    (`src/instrumentation.ts`, `src/lib/fuseau.ts`) : toutes les semaines du
    CRM se calculent en heure locale, et Azure tourne en UTC. `TZ` est posé
    dans `infra/main.bicep` et dans la CI.

38. **Un objectif se fixe par mois, en nombre entier** (lot 16, décision
    de Louis du 07/12/2026, qui remplace le rythme par jour ouvré). Une
    référence par personne, indicateur et année (`objectifs_annuels`), une
    ligne par mois (`objectifs_mensuels`, journalisée, objet
    `OBJECTIF_MENSUEL`). Le trimestre et l'année sont la SOMME des mois ; un
    STOCK (ETP) vaut le niveau du dernier mois. Un morceau de mois n'a PAS
    d'objectif. **DEPUIS LE LOT C (08/12/2026), UNE SEMAINE EN A UN**, entier,
    indépendant du mois (`objectifs_hebdomadaires`, objet `OBJECTIF_HEBDO`,
    flux seulement) : la saisie, sinon la PROPOSITION « mois ÷ semaines du
    mois », arrondie au-dessus (`src/lib/objectifs-hebdo.ts` ; une semaine
    appartient au mois de son jeudi). Le mois ne se recalcule JAMAIS depuis
    ses semaines. Grille, point hebdo et Ma journée la lisent. Le CA et la
    marge n'ont plus d'objectif (indicateurs gardés, sans périodicité). Toute valeur se lit
    par `lireObjectifsSurPeriodes` (`services/objectifs.ts`), calculée dans
    `src/lib/objectifs-mensuels.ts`. Un mois sans ligne relit l'ancien rythme
    (`objectifs_rythmes`, `src/lib/rythmes-objectifs.ts`) ARRONDI à l'entier :
    un FILET SILENCIEUX depuis le 23/12/2026 — l'écran « Objectifs en mois
    entiers » et son service (`arrondi-objectifs`) sont retirés, personne ne
    perd un objectif qu'il voyait (`npm run test:ecrans`, contrôle 137). Les
    lignes déjà converties gardent leur origine `ARRONDI`. Une saisie vise un mois, ou ce mois et les suivants
    jusqu'en décembre — ou, depuis le 18/12/2026, un trimestre ou une année,
    divisés dans les mois libres (règle 33) ; un mois passé ne change plus. Le CA, la marge et
    l'ETP se tapent en euros ou en personnes ENTIERS. L'ancienne table
    `objectifs` (lot 10a) n'a plus d'écran : sa conversion
    (`services/conversion-objectifs.ts`), faite une fois sur chaque base, ne
    sert plus qu'au jeu de démonstration ; `scripts/sql/objectifs-a-convertir.sql`
    dit, en lecture seule, s'il resterait quelque chose à convertir. Un STOCK (ETP) ne se répartit pas. La
    marge réelle d'objectif (`lireMargeReelle`, `imputerCoutsReels`) ne
    s'affiche qu'entière : un coût manquant donne « coûts non renseignés ».
    Depuis le lot « Variable », `lireMargeReelle` ne fait que décider QUI
    voit (permission + périmètre) et appelle `calculerMargeReelle`, le seul
    calcul — que le variable appelle aussi, pour la pyramide d'une personne
    quel que soit le lecteur. Un coût saisi à la main (`couts_saisis`) ne
    compte que pour un mois sans paie.

37. **Un démarrage n'a qu'un chemin, et un accord seulement en cas de
    conflit** (lot 11b, `src/lib/services/demarrage.ts`, section 3 bis de
    `docs/VISION.md`).

    - **LE D+ PASSE PAR `demarrer`** : `demarrerMission` n'en est plus qu'un
      alias sans pièce. Le corps du D+ (`ecrireDPlus`, `missions.ts`) ne
      s'appelle que dans la transaction du démarrage.
    - **LE DROIT VIENT DE LA MISSION** (`exigerDroitSurFiche(modifier,
      MISSION)`), pas du périmètre du candidat. La vérification d'un passage
      d'étape est écrite une fois (`preparerPassageEtape`, `recrutement.ts`) ;
      l'opposition au démarchage n'y est PAS — elle arrête un recrutement,
      pas un démarrage.
    - **RIEN NE CHANGE LE PORTEUR DU CANDIDAT** dans ce chemin : c'est ce qui
      garde sourcing et RH+ à qui a sourcé.
    - **TOUT OU RIEN, FICHIERS COMPRIS** : vérifier tout sans écrire, ranger
      les fichiers, une transaction, `retirerFichierOrphelin` en cas
      d'échec. `creerCandidat` suit le même motif pour le CV.
    - **LE CONFLIT ET LA LIGNE D'ACCORD SONT DES FONCTIONS PURES**
      (`src/lib/demarrage.ts`), sur la pyramide du point hebdo
      (`ascendantsDe`), jamais sur la portée. Une seule demande EN ATTENTE
      par mission, garanti par un index unique PARTIEL écrit dans la
      migration. L'escalade au n+1 après deux jours ouvrés se calcule à
      l'affichage (règle 20).
    - **UNE SEULE ZONE DE DÉPÔT** (`src/components/ui/zone-depot.tsx`) : un
      `<label>` autour d'un `<input type="file">` réel ; le glisser écrit
      dans ce même champ. Ne pas réécrire un `type="file"` à la main.
    - **UN SEUL CONTRÔLE DU CONTENU** (audit I4, `src/lib/contenu-fichier.ts`) :
      `verifierFichierDocument` et `verifierFichier` (imports) l'appellent ;
      macros, scripts PDF, programmes déguisés refusés. Un nouveau chemin
      de dépôt passe par l'une de ces deux fonctions, jamais à côté.

39. **Le variable : des données datées, un calcul pur, un mois validé
    figé** (lot « Variable », section 3 bis de `docs/VISION.md`).

    - **DEPUIS LE LOT B (08/12/2026), SEUL LE BUSINESS MANAGER A UN
      VARIABLE** : les autres postes sont archivés, et le barème d'un poste
      archivé ne paie plus (`lireVersionsDeBaremes`). Trois primes : D+
      (`moisAcquisition` : acquise le jour où la mission atteint trois mois,
      perdue si elle s'arrête avant), ouverture de compte (même échéance que
      le D+ qui l'ouvre), et palier de consultants en mission
      (`pasConsultants` : 5, 10, 15… atteints pour la PREMIÈRE fois sur sa
      pyramide, `premiersPaliers`, `lignesDePaliers`). Une prime se paie le
      mois qui suit la fin du trimestre d'acquisition (`moisDePaiement`,
      `LigneVariable.payableLe`, lu par la validation). Un barème sans
      `moisAcquisition` garde la règle des jours travaillés ci-dessous.

    - **TOUT EST DONNÉE** : postes (`postes`), poste de chacun DATÉ
      (`postes_utilisateurs`, une ligne par changement),
      barèmes en VERSIONS à date d'effet (`baremes`, composantes et paliers en
      colonnes — règle 2). Aucune valeur n'est inventée : la base réelle n'a
      aucun barème tant que Louis n'en saisit pas. Permission
      `GERER_VARIABLES` ; personne ne fixe son propre poste, sauf le COSMIC
      FOUNDER. **DEPUIS LE LOT J, LE POSTE SUIT L'HABILITATION** (décision de
      Louis du 08/12/2026) : Business Manager → poste « Business Manager »,
      Founder et COSMIC FOUNDER → aucun. `alignerPosteSurHabilitation`
      (`services/poste-habilitation.ts`), dans la transaction
      d'`inviterUtilisateur` et de `modifierUtilisateur`, pose une ligne
      datée du JOUR (jamais dans le passé, au journal). Le réglage « Poste »
      a quitté les écrans ; `fixerPosteUtilisateur` reste (tests), hors API.
    - **JAMAIS DE RÉTROACTIF** : une prime de D+ suit le barème du poste au
      jour du D+ ; une composante trimestrielle, celui du PREMIER jour du
      trimestre (`baremeDuTrimestre`, `src/lib/baremes.ts`). La page des
      règles est GÉNÉRÉE depuis le barème (`decrireBareme`).
    - **LE PORTEUR EST FIGÉ AU D+** (`Mission.porteurAuDPlusId`, posé par
      `ecrireDPlus` et nulle part ailleurs) : toute la prime va au porteur du
      besoin, jamais à qui a sourcé, même si la mission change de mains.
    - **UNE PRIME SE GAGNE SUR DES JOURS TRAVAILLÉS** : CRA validés ventilés
      (`ventilerCra`), puis factures rapprochées pour les mois sans CRA
      (quantité en jours, sinon HT ÷ TJM en vigueur). L'estimation jours
      ouvrés × occupation n'annonce qu'une date « estimée » et ne déclare
      qu'une PERTE (mission terminée clairement sous le seuil) — jamais une
      acquisition. Rupture de période d'essai = prime perdue, toujours.
    - **LE CALCUL EST PUR** (`src/lib/variable.ts`), le service LIT
      (`services/variables.ts`) en rappelant les calculs existants (règle 21).
      Les fonctions `calculer…` n'ont pas de contexte et restent hors du
      catalogue d'API ; la lecture publique est `lireVariable`.
    - **QUI VOIT SE LIT DANS LA PYRAMIDE** (`peutVoirLeVariable`) : le sien et
      sa descendance, jamais un pair ni par la portée — sauf avec
      `VOIR_VARIABLES_DE_TOUS` (lot 15, les deux Founders), qui ouvre tout le
      monde (`personnesDuVariable`). Le détail des lignes
      calculées sur la marge est masqué sans `FINANCE_VOIR_COUTS`. Consulter
      le variable d'un autre écrit une ligne `CONSULTATION_VARIABLE` au
      journal, UNE par lecteur, personne et jour — garantie par un index
      unique PARTIEL de la migration (`skipDuplicates`), écrite même en « voir
      comme » au nom de l'observateur.
    - **UN MOIS VALIDÉ NE SE ROUVRE JAMAIS** (`services/paie-variable.ts`,
      permission `VALIDER_VARIABLES`, hors du catalogue d'API — un test le
      vérifie). Payé = dû − déjà payé, clé par clé, quand c'est positif : un
      palier relevé après coup se paie en RÉGULARISATION. Une prime PAYÉE
      devenue NON DUE n'est JAMAIS déduite d'office : elle est signalée, et
      `deciderPrimeNonDue` (motif facultatif — règle 62 —, journalisé, hors API) la fait
      reprendre ou laisser acquise. Une reprise (`reprises_variables`) se
      déduit du variable POSITIF des mois suivants par des lignes
      `REPRISE:<id>`, jamais au-delà : aucun mois n'est négatif, le fixe n'est
      jamais touché, le reste se reporte.
      Le passé validé verrouille les règles (`verrou-variable.ts`) : aucune
      version de barème déjà payée ne se corrige, aucun poste ni barème ne
      prend effet dans un mois validé. L'export CSV relit les lignes FIGÉES.
    - **SANS CRA, LES JOURS THÉORIQUES** (décision de Louis du 08/12/2026) :
      pour un mois CLOS sans CRA validé ni facture, les jours d'une mission
      sont ses jours ouvrés × occupation, entre démarrage réel et fin
      (`joursTheoriques`, `variable.ts`). Une correction des Founders
      (`jours_variable`, `corrigerJoursVariable`, `VALIDER_VARIABLES`,
      journalisée, objet `JOURS_VARIABLE`) prime sur tout ; vidée, elle vaut
      `null` et rend le calcul — jamais supprimée (règle 8). La carte « Jours
      du mois » de Validation du variable les montre pré-remplis, avec leur
      source. Ces jours font les 60 jours facturés ET la marge du variable
      (CA = jours × TJM en vigueur, `margeSurLesJoursDuVariable`,
      `pilotage.ts`) : aucune prime n'attend un CRA ou une facture. Un mois
      validé refuse toute correction. `npm run test:ecrans` (contrôle 43).

40. **Une modification part du poste, et n'atteint la production que par le
    bouton** (décision du 18/11/2026, `docs/EXPLOITATION.md`, section 4).
    Maintenant que le CRM est en ligne, une erreur ne coûte plus un écran
    rouge sur le poste : elle coupe l'équipe au travail.

    - **LE CIRCUIT** : poste → branche → `main` → recette → bouton →
      production. Toute modification se fait EN LOCAL, SUR UNE BRANCHE
      (jamais sur `main`), avec la suite complète au vert (« Avant de
      livrer »). Elle n'arrive sur `main` qu'en FIN DE LOT, avec l'accord de
      Louis (`/fin-de-lot`). `main` part en recette TOUT SEUL ; la
      production ne part QUE par le workflow **Mise en production**, lancé
      par Louis APRÈS qu'il a vérifié la recette.
    - **AUCUNE COMMANDE, AUCUNE SESSION NE TOUCHE À LA PRODUCTION** — ni sa
      base, ni son application, ni ses secrets. Claude Code ne livre pas,
      ne migre pas, ne lit pas un coffre de production. Deux exceptions,
      déjà encadrées : `initialiser-production` et `creer-fondateur`
      (règle 10) — et, le jour d'un retour vers Azure, `transferer-la-base.sh`
      (base VIDE exigée, règle 12) —, lancés par
      Louis ; et les gestes de secours de la section 7 d'EXPLOITATION, qui
      sont les siens, dans Cloud Shell. `tests/mise-en-ligne.test.ts` refuse
      le nom du site, du coffre ou de la base de production dans tout
      workflow, script, commande npm ou commande de session autre que ces
      deux fichiers, et un bouton qui partirait sur autre chose qu'un clic.
    - **UN CHANTIER NE BLOQUE JAMAIS UNE CORRECTION** : une fonction livrée
      mais pas terminée se fusionne ÉTEINTE en production, par un
      INTERRUPTEUR (`src/lib/interrupteurs.ts`). Le catalogue est dans le
      CODE, pas dans un réglage Azure : allumer une fonction est un commit,
      qui passe par la recette. Sur le poste, tout est allumé (la suite
      exerce chaque fonction) ; rien n'est allumé en production sans l'être
      en recette — SAUF un coupe-circuit `coupeEnRecette`, avec sa raison,
      dont l'appel atteindrait depuis la recette un service EXTÉRIEUR partagé
      avec la production (Flunter, 18/12/2026 : `ENVOI_FLUNTER`,
      `FLUNTER_AUTO`) ; chaque interrupteur est vérifié DANS UN SERVICE
      (`refusFonctionEteinte`, une fonction éteinte est « introuvable ») —
      cacher le bouton ne suffit pas, règle 15. « Contrôles de mise en
      ligne » montre chacun. Un interrupteur est provisoire : la fonction
      terminée, on retire l'entrée et ses appels dans le même commit.
      `tests/interrupteurs.test.ts` le vérifie.
      **LE NETTOYAGE DU 10/12/2026** (décision de Louis) : toutes les
      fonctions terminées et allumées partout ont perdu leur interrupteur,
      leur ancienne règle « éteinte » avec. Ne restent que les COUPE-CIRCUITS
      d'un appel externe ou payant — `ANNUAIRE_ENTREPRISES`,
      `CONNEXION_QONTO`, `CONNEXION_PAYFIT`, `CONNEXION_FLUNTER`,
      `FLUNTER_AUTO`, `ENVOI_FLUNTER`, `RDV_FLUNTER_A_CONFIRMER`,
      `CORRESPONDANCE_BESOIN`, et depuis le 18/12/2026 `AGENDA_OUTLOOK`
      (règle 89). `DOSSIER_COMPETENCES` et `LISTES_PAR_BM` sont
      retirés le 18/12/2026 (décision de Louis) : permanents (règles 48, 87).
      Un coupe-circuit ne se retire qu'avec l'accord de Louis.
      **UNE EXCEPTION, VOULUE PAR LOUIS (lot 20)** : Claude ne s'allume PAS par
      un interrupteur du code, mais par une DONNÉE — « Activer Claude »
      (Administration › IA, règle 60) —, pour que Louis décide sans livraison.
      Elle ne vaut qu'avec une clé posée au coffre, geste de Louis lui aussi.
    - **LE RYTHME** : une mise en production par semaine, hors heures de
      bureau (du lundi au vendredi, 8 h – 19 h, heure de Paris), sauf
      correction urgente. Le workflow le tient
      (`scripts/livraison/horaires-mise-en-production.sh`) : en heures de
      bureau il refuse, sauf case « Correction urgente » ; moins de six
      jours après la précédente, il avertit. Un retour arrière part à toute
      heure.

41. **Un blocage se lève sur place, ou mène là où il se lève — jamais il ne
    se contourne** (lot « Débloquer en un clic », `src/lib/manques.ts`).

    - **UN MANQUE EST UN CODE, PAS UNE PHRASE** : un refus rend, pour chaque
      manque, `{ code, libelle, ficheId }` (`manque()`), et son message passe
      par `messageManques` — la phrase d'avant, inchangée pour l'API. Aucun
      service n'écrit « il manque » à la main : `tests/architecture.test.ts`
      le refuse.
    - **LE CATALOGUE DIT COMMENT ON LÈVE** (`CATALOGUE_MANQUES`, un `Record`
      sur les codes : un code sans résolution ne compile pas). SUR PLACE —
      un éditeur dans la fenêtre du blocage, qui appelle le SERVICE ORDINAIRE
      (`completerCandidat`, dépôt, EC mené, `remettreEnProcess`) ; ALLER À —
      l'écran exact, champ mis en évidence (`data-champ`), adresse de retour ;
      OUVRIR — une fiche qui existe déjà, un réglage d'administration, sans
      retour. Un champ de l'action elle-même (TJM du R+, pièces et Propal du
      D+) est `CHAMP_ACTION` : il part avec l'action, tout ou rien.
    - **UN REFUS N'EST PAS UN MANQUE** : opposition au démarchage, « no go »,
      fiche anonymisée ou archivée, besoin clos — nature `REFUS`, aucune
      action proposée. « Remettre en process » n'existe jamais pour eux.
    - **LE DROIT EST CELUI DU SERVICE QUE L'ÉDITEUR APPELLERA**
      (`resoudreManques`, `services/manques.ts`) : sans lui, la résolution
      devient « à qui demander », sans bouton. L'action repart toujours par
      son service, qui revérifie tout.
    - **LE RETOUR** : `retour` n'accepte qu'un chemin interne
      (`adresseDeRetourSure`). Chaque « aller à » a sa vérification
      (`VERIFICATIONS_DE_RETOUR`) et sa page porte `<RepriseEnCours>`, qui
      ramène dès que le manque est levé. Le brouillon de la fenêtre d'origine
      tient en `sessionStorage`, TEXTE SEULEMENT, effacé à l'issue ou à
      l'abandon : un fichier choisi dans une fenêtre de blocage part aussitôt
      sur sa fiche, par le dépôt ordinaire. Aucun fichier ni pièce d'identité
      n'est gardé dans le navigateur (décision de Louis).
    - **UN EC SAISI SUR PLACE A EU LIEU** : qui l'a mené et sa date sont
      obligatoires, rien n'est pré-rempli, et `enregistrerEntretien` refuse
      une date future.
    - **LES BLOCAGES D'ADMINISTRATION AUSSI** (03/12/2026,
      `CODES_BLOCAGES_ADMINISTRATION`) : un geste
      de mission qui ne correspond plus au statut mène au bon formulaire ; un
      compte confié hors de sa société propose l'ACCÈS PARTAGÉ sur place
      (éditeur `ACCES_PARTAGE`, `accorderAcces`) — le compte ne bouge pas ;
      poste occupé, habilitation portée, dernier COSMIC FOUNDER, collaborateur
      actif et facture à référence OUVRENT l'écran qui règle (avec sa
      permission, sinon « à qui demander ») ; un coût manquant de la marge
      réelle mène à la fiche du consultant (`CoutManquant` porte son
      identifiant). Un point hebdo validé est la seule résolution DEMANDER du
      catalogue : le service NOMME qui l'a validé (`Manque.aQui`), seul la
      ligne le rouvre.

42. **La qualité est un registre, et il se lit comme ses fiches** (lot
    « Qualité ISO 9001 », `docs/ISO9001-CORRESPONDANCE.md`).

    **DEPUIS LE LOT 15, LA QUALITÉ EST AU COSMIC FOUNDER SEUL** (règle 55 ;
    et à Admin CRM depuis le 09/12/2026, règle 61) :
    `refusQualite` (`droits.ts`, case `QUALITE_PILOTER`) ferme chaque service
    de la qualité. Ce qui suit vaut pour qui l'a. Les autres ne gardent que
    « Signaler une réclamation » (`QUALITE_DECLARER`, `declarerReclamation`).

    - **UNE RÉCLAMATION SE LIT COMME SA FICHE RATTACHÉE** — mission, compte
      ou consultant — par UNE fonction, `refusSurReclamation`
      (`services/visibilite.ts`), qu'appellent la fiche, le registre, le
      journal et Ma journée. Ceux qu'elle désigne (déclarant, pilote,
      responsables d'actions) la voient et la traitent toujours, mais la
      fiche liée qu'ils ne voient pas reste « hors de votre périmètre »
      (`voitLaFicheRattachee`). Le registre filtre en
      mémoire par cette même fonction : une seconde expression en SQL
      divergerait.
    - **LE JUGEMENT EST PUR** (`src/lib/qualite.ts`) : l'étape affichée et le
      refus de clôture se calculent sur le statut et les actions, jamais
      stockés. Une réclamation ne se clôt que si toutes ses actions sont
      faites, vérifiées, et la dernière jugée efficace ; « sans action »
      exige qu'aucune action ne soit décidée (motif facultatif, règle 62).
    - **LE PILOTE TRAITE SA RÉCLAMATION** sans permission de plus ;
      `QUALITE_TRAITER` traite tout ce qu'on voit et seul change le pilote ;
      le responsable d'une action la dit faite. Toujours par
      `exigerEcriture` : « voir comme » n'écrit rien.
    - **RIEN NE SE RÉVEILLE** : les relances qualité de Ma journée se
      calculent à l'affichage (`lireRelancesQualite`, règle 20).
    - **UN POINT DE SUIVI A DEUX TEXTES, ET DEUX VISIBILITÉS** (Q2) : le
      compte rendu « mission » suit la mission, le compte rendu
      « consultant » suit la personne. `vueDuPointDeSuivi`
      (`services/visibilite.ts`) décide pour la fiche mission, l'historique
      du consultant et le journal ; le contrôle 22 de `test:ecrans` vérifie
      que le client ne fuit pas. Les échéances (points, enquêtes) sont
      pures (`src/lib/suivi.ts`) et leurs rythmes des RÉGLAGES
      (`ParametresQualite`), y compris le délai de fin de mission et la date
      « Suivi qualité à partir du », qui efface ce qui la précède.
    - **UN PRESTATAIRE EST ACHETÉ AU TJM** (Q3a) : `estPrestataireExterne`
      dérive de `remunerationDe` (règle 35). Sa GRILLE d'évaluation est
      versionnée comme un barème ; une évaluation ne se modifie pas, elle
      garde sa grille, et son commentaire de fin de mission suit la mission
      (`vueDuPointDeSuivi`).
    - **UN BILAN SE LIT PAR LA PYRAMIDE, JAMAIS PAR LA PORTÉE** (Q3b,
      `services/competences.ts`) : la personne, sa
      ligne (pour un consultant, son manager et la ligne de celui-ci) et
      `RH_ENTRETIENS` — `peutVoirLeRh`, seule règle, que le journal et les
      pièces RH (`TYPES_DOCUMENT_RH`, hors du dépôt ordinaire) suivent aussi.
      Toute lecture du dossier d'un autre est tracée. Les échéances
      (R2 à R11, campagne de bilans) sont pures, dans
      `src/lib/entretiens-parcours.ts`, et leurs délais des RÉGLAGES. Rien de
      tout cela n'entre au catalogue d'API. **SANS DATE D'ENTRÉE, RIEN N'EST
      RÉCLAMÉ** (19/12/2026) : ni entretien ni bilan (`bilanAttendu` rend
      `null`), seulement « date d'entrée à renseigner ». Une date d'entrée
      FUTURE s'enregistre (écran et `definirDateEntree`) ; les autres dates
      RH gardent leur borne. `tests/services/rh-date-entree.test.ts` ;
      `npm run test:ecrans` (contrôle 108).
      **UN DIPLÔME DE CANDIDAT N'EST PAS UNE FORMATION RH** (22/12/2026) :
      la table `formations` porte une `nature` (`NATURES_FORMATION`) —
      « FORMATION » pour le dossier RH, « DIPLOME » pour le diplôme saisi au
      sourcing (intitulé, école, `annee` facultative). Toute lecture RH
      (dossier, archivage, indicateurs GRH, dossier ISO, journal) filtre
      « FORMATION » ; `services/diplomes-candidat.ts`, seul lecteur et
      écrivain des diplômes, filtre « DIPLOME », lit comme la FICHE (règle du
      vivier, règle 17), écrit avec le droit de la modifier, journalise sous
      l'objet `DIPLOME`. Une nouvelle lecture de `formations` dit sa nature.
      Anonymisé : école et année vidées, intitulé gardé ; rendu par l'export
      RGPD (« Diplômes »). `tests/services/diplomes-candidat.test.ts` ;
      `npm run test:ecrans` (contrôle 132).
    - **UN INDICATEUR QUALITÉ, UN ENDROIT** (Q4) : `mesurerQualite`
      (`services/indicateurs-qualite.ts`), définitions dans `docs/VISION.md`
      § 4 bis. Les objectifs qualité sont des NIVEAUX : ils ne se
      répartissent pas en cascade (`repartirObjectifs`), ne se jugent pas au
      prorata (`objectifQualiteTenu`) et restent hors des jauges d'activité.
      Un délai négatif n'est jamais ramené à zéro : la donnée est écartée et
      NOMMÉE.
    - **LE DOSSIER ISO RASSEMBLE, IL NE RECALCULE PAS** (Q5,
      `services/dossier-iso.ts`) : chaque section relit son service et ses
      règles de visibilité ; personnes par identifiant court, textes libres
      sur demande, ligne `EXPORT` au journal AVANT le fichier (contrôle 25).
      Une page imprimable porte `data-impression` (`globals.css`) : rien
      d'autre ne s'imprime avec elle.

43. **L'intelligence d'un compte propose, elle ne décide ni n'expose**
    (lot « Intelligence de compte », section 4 bis de `docs/VISION.md`).

    - **UNE SEULE CLÉ D'ENTREPRISE** (`cleEntreprise`, `src/lib/entreprises.ts`) :
      accents, forme juridique, « groupe ». Même clé = même entreprise : la
      création refuse (« ouvrir la fiche existante »), une expérience s'y
      rattache d'office. Nom contenu dans l'autre, mot pour mot = AVERTIR,
      jamais refuser : « filiale de X » ou « entité distincte », choix
      journalisé (action `DECISION`). Aucun compte n'est créé sans qu'une
      personne le demande, et la création passe par `preparerCreationCompte`.
    - **UNE EXPÉRIENCE SE LIT COMME SON CANDIDAT** (règle du vivier), au
      journal compris. L'interlocuteur cité est un TIERS : nom et fonction
      seulement ; il ne devient un contact que par un geste, source
      `CITE_PAR_CANDIDAT`. `rgpd-candidats.ts` vide ce qui le concerne.
    - **PAS DE RÉFÉRENCE SANS L'ACCORD DU CANDIDAT** (`accordReference = OUI`,
      daté), ni vers un contact opposé au démarchage. La trace posée sur le
      contact ne nomme pas le candidat.
    - **LA CARTE N'EXPOSE JAMAIS UN CANDIDAT** à qui ne pourrait pas ouvrir sa
      fiche, ni une mission qu'il ne voit pas : elle COMPTE le reste
      (`lireCartographie`). `npm run test:ecrans` (contrôle 26) le vérifie.
    - **LE NIVEAU DE RELATION SE CALCULE** (`src/lib/relation.ts`), seule la
      confiance se déclare ; **la famille de direction se déduit** du poste
      quand elle n'est pas déclarée (`src/lib/familles-direction.ts`) — ni
      l'un ni l'autre n'est stocké.
    - **LE SCORE EST PUR, EXPLICABLE ET LE MÊME POUR TOUS**
      (`src/lib/score-compte.ts`) : chaque ligne dit ses points et sa raison,
      le total est leur somme, aucune raison ne nomme personne. Poids réglés
      (somme 100), paliers dans le code. La prochaine personne
      (`src/lib/prochaine-personne.ts`) ne porte que sur les contacts visibles.
    - **L'ASSISTANT DE COMPTE A ÉTÉ SUPPRIMÉ** (lot 0, 08/12/2026) : code et
      écran retirés, tables gardées. L'intelligence de compte reste.

44. **Un salaire devient un coût par des paramètres datés, et un seul calcul**
    (corrections terrain V1, point 4).

    - **LES PARAMÈTRES SONT DES DONNÉES** (`parametres_financiers`,
      `services/parametres-financiers.ts`) : charges patronales, frais de
      structure (en centièmes de %), jours FACTURABLES par an — saisis, plus
      déduits des jours ouvrés moins les congés depuis le 03/12/2026 (les
      anciennes colonnes restent, ni lues ni écrites) —, frais par jour
      travaillé (centimes). Réglés dans Administration › Paramètres financiers
      par les Founders (`GERER_PARAMETRES_FINANCIERS`), JAMAIS sur une fiche.
      Aucune valeur n'est inventée : sans version, le coût est « non
      calculable », jamais zéro.
    - **VERSIONNÉS PAR DATE D'EFFET** : jamais dans le passé ; une version à
      venir se corrige à sa date ; journalisé champ par champ.
    - **LES FRAIS AJOUTÉS** (lot F, décision de Louis du 08/12/2026) :
      Louis ajoute et retire les siens (« logiciel 27 € par mois », « visite
      médicale 120 € par an »), propres à une version
      (`frais_parametres_financiers`, `fraisAjoutes` de `ParametresCout`),
      chacun avec sa PÉRIODICITÉ (`PERIODICITES_FRAIS` : jour, mois, an). Le
      calcul les ramène au jour en UN endroit (`ventilerFrais`,
      `cout-employeur.ts`) : par jour s'ajoute tel quel, par mois × 12 et par
      an entrent dans les frais annuels, divisés une fois. Ils comptent PARTOUT
      où le coût se calcule (`lireVersionsParametresFinanciers`). Retirer un
      frais pose `retireLe`, rien ne se supprime ; le journal garde la liste
      avant / après (champ `fraisAjoutes`). La formation, la prime
      d'expérience et les frais de mission de la moulinette ont la même
      périodicité, au choix (`MontantPeriodique`) ; pour un freelance, un frais
      au mois ou à l'an se ramène au jour par les jours facturables
      (`montantParJour`).
    - **LE CALCUL EST PUR** (`src/lib/cout-employeur.ts`), en entiers (`BigInt`,
      un seul arrondi), et DÉTAILLÉ : la fiche mission, les tableaux de bord, le
      variable et la moulinette TJM le relisent. Ne pas en écrire un
      second.
    - **LA MOULINETTE TJM** (lot « Moulinette TJM ») : calcul pur dans `src/lib/moulinette.ts`, AU-DESSUS
      de `coutJournalierSalarie` (tarif de référence, marge sur le PRIX DE
      VENTE, augmentation, inverse coût → salaire). Transport mensuel,
      formation et prime d'expérience s'ajoutent AVANT la division (un seul
      arrondi) ; mois de salaire et objectifs de marge sont des Paramètres
      financiers. Ouverte à tous en fenêtre (bulle d'actions, ⌘K et menu
      Finance, aucune page) ; sur une fiche, la base est choisie par `lireBaseMoulinette`
      (`services/moulinette.ts`) : le salaire seulement pour qui le voit
      (règle 19, tracé comme une consultation de salaire), sinon la
      proposition ou la prétention, et l'écran le dit.

45. **Les corrections terrain V1** (26/11–02/12/2026, `docs/RECETTE-CORRECTIONS-TERRAIN-V1.md`).

    - **LES EC AU-DELÀ DE L'EC1 SONT FACULTATIFS** : on passe d'un EC
      directement en Propal (`sautPermis`), et la Propal exige le « go » du
      DERNIER entretien MENÉ (`dernierNiveauMene`), l'EC1 au moins. Aucun
      autre saut, sauf parcours express (règle 63). Un freelance exige un EC1 « go » pour démarrer (ISO 9001),
      sauf seconde mission. La Propal n'exige pas le contrat : le RH+ si.
      Le raccourci vers la Propal n'AVANCE que (`sautPermis`) ; un candidat
      déjà en Propal la voit et la MODIFIE (`modifierPropal`, statut et
      montant, journalisé), jusqu'au RH+ (recette du 04/12/2026).
    - **LE RH+ FAIT LE CONSULTANT** (`preparerPassageEtape`) ; revenir avant
      le défait tant qu'aucune mission n'a démarré. La liste dit
      `situationDuConsultant` : « en mission » seulement après le D+.
    - **UNE MISSION SE CORRIGE** (`modifierMission`) par son porteur et sa
      ligne ; un champ ABSENT de la demande garde sa valeur. Le TJM vendu
      demande `PLACEMENT_SAISIR_TJM_VENDU` pour être CORRIGÉ — au R+, qui
      l'exige, quiconque peut faire le R+ le saisit. Le démarrage réel ne se
      corrige qu'une fois le D+ fait, jamais dans le futur.
    - **LA PTC** est une pièce de la mission, facultative avec un rappel au
      D+ ; `ptc.generee` attend le lot Documents de mission.
    - **UN COMPTE = UN SIREN** (`src/lib/siret.ts`, `coherenceSiret`) : le
      SIRET (établissement facturé, clé de Luhn, La Poste comprise) remplit le
      SIREN et ne le contredit jamais ; même SIRET ou même SIREN → refus, à la
      création comme à la modification. EXIGÉ au premier D+ (saisi dans le
      panneau, écrit dans sa transaction) et à la prochaine modification d'un
      client. Depuis le 03/12/2026, un INDEX UNIQUE sur le SIREN sans espaces
      (migration `siren_unique`, archives comprises) : la migration refuse
      s'il reste des doublons, et « Mise en production » les vérifie avant
      la sauvegarde.
    - **L'ANNUAIRE DES ENTREPRISES** (`src/lib/annuaire/`, `services/annuaire.ts`,
      interrupteur `ANNUAIRE_ENTREPRISES`) : seul le SIRET ou le SIREN part ;
      une PROPOSITION confirmée, champs vides seulement (règle 5), journal,
      alerte si la société ou l'établissement est fermé.

46. **L'aide à l'appel ne dit que des faits du CRM, dans le périmètre de qui
    appelle** (lot « Aide à l'appel », `docs/PLAN-AIDE-APPEL.md`). Le panneau « Pour accrocher » du mode appel
    est lu par `lireAideAppel` (`services/aide-appel.ts`) et composé par des
    fonctions pures (`src/lib/aide-appel.ts`), sans IA ni réseau — même
    vérification que `src/lib/cv/`.

    - **L'OPPOSITION D'ABORD, COMPTÉE PARTOUT** : tous les contacts opposés
      du groupe (maison-mère et filiales) se comptent ; seuls ceux du
      périmètre sont nommés (règle 17). Un contact opposé ne reçoit QUE
      l'opposition, rien pour accrocher.
    - **UNE RÉFÉRENCE N'EST NOMMÉE QUE CITABLE** : `Compte.referenceCitable`,
      cochée par le porteur du compte client ou avec
      `DECLARER_REFERENCE_CITABLE` (`declarerReferenceCitable`, journalisé),
      jamais sur un prospect. La case est sur la VUE D'ENSEMBLE d'un compte
      client (carte « Aide à l'appel ») pour qui peut la cocher, et dans
      l'onglet Informations pour tous. Sinon « un acteur de votre secteur ». Même
      secteur = même code NAF (`cleNaf`), sinon même secteur saisi. Le
      panneau s'intitule « Pour accrocher » ; sa rubrique « Un acteur de
      votre secteur » ne disparaît jamais en silence : vide ou masquée, elle
      dit quelle donnée manque (`referenceManquante`, pur).
    - **LE CODE NAF** vient de l'Annuaire des entreprises (proposition
      confirmée, règle 45) ou se saisit sur la fiche compte.
    - **LE PRÉNOM D'UN CONSULTANT** ne sort que dans l'historique du compte
      appelé, pour une mission EN COURS que l'on voit (`filtreMissions`).
      Un consultant n'apparaît jamais parmi les « personnes qui y ont
      travaillé ». Aucun TJM, coût ni marge dans le panneau.
    - **LES PHRASES SONT COMMUNES AU GROUPE** (`modeles_accroche`, une seule
      ligne, `GERER_MODELES_ACCROCHE`, Administration › Aide à l'appel,
      journalisées). Une phrase sans appui n'est pas proposée ; la question
      générique ne sort que seule, et le dit.

47. **Un document de mission se GÉNÈRE depuis un modèle déposé, et ne
    remplace jamais la pièce signée** (lot « Documents de mission »,
    `services/documents-mission.ts`).

    - **LES MODÈLES SONT DES DONNÉES** (`modeles_documents`, une ligne par
      type et société ; `modeles_documents_versions`, le fichier .docx en
      base, numéroté, journalisé) : PTC, ordre de mission, suivi de mission.
      Un Founder (`GERER_MODELES_DOCUMENTS`) dépose une version dans
      Administration › Modèles de documents ; jamais au Groupe. Le dépôt
      REFUSE un champ inconnu du catalogue (`CHAMPS_MODELE`,
      `src/lib/documents-mission.ts`) et SIGNALE, sans bloquer ni corriger,
      le vocabulaire à faire relire (`VOCABULAIRE_A_RISQUE`) et une section
      manquante (`SECTIONS_ATTENDUES`). Le CRM ne réécrit pas un modèle :
      c'est l'avocat de Louis qui le valide (`MENTION_AVOCAT`).
    - **LE REMPLISSAGE EST PUR** (`valeursPtc`, `valeursOrdreDeMission`,
      `valeursSuiviDeMission`), le moteur unique est `src/lib/documents/docx.ts`
      (docxtemplater) : une donnée absente s'imprime « [à compléter] » et
      l'écran la nomme AVANT de générer — jamais une valeur inventée.
      Le responsable de suivi est le PORTEUR (son téléphone : Mon profil),
      jamais un nom écrit dans le modèle. Le suivi ne reprend que le compte
      rendu « mission » des points de suivi (règle 42), jamais celui du
      consultant.
    - **LA PTC SE GÉNÈRE DEPUIS LE BESOIN, DÈS LE SHOOTÉ**, avec un candidat
      positionné cité par son TRIGRAMME (`trigramme`, « L_CO »), et se range
      dans son dossier (`Document.besoinId`). L'ordre de mission et le suivi
      partent de la mission (droit de la modifier).
    - **UN DOCUMENT GÉNÉRÉ N'EST PAS SIGNÉ** : il porte `modeleVersionId`, et
      les pièces exigées au D+ (`piecesDuDPlus`, `demarrage.ts`) ne comptent
      que les pièces DÉPOSÉES (`modeleVersionId: null`). Une PTC générée se
      dit au D+, elle ne remplace pas la PTC signée.

48. **Un dossier de compétences se lit dans le CV, sous trigramme, sans rien
    perdre ni inventer** (lot « Dossier de compétences »,
    `services/dossier-competences.ts`).

    - **PERMANENT DEPUIS LE 18/12/2026** (décision de Louis) : l'interrupteur
      `DOSSIER_COMPETENCES` est retiré, avec `dossierCompetencesOuvert`. Le
      générateur PAR RÈGLES (sans Claude) s'ouvre partout — bouton, page,
      préparation, génération et dépôt du modèle (`typesOuverts`,
      `documents-mission.ts`). Seule « Rédiger avec Claude » dépend encore de
      la case d'Administration › IA (règle 60). En production, le FICHIER
      attend SharePoint (`refusDepotSansSharePoint`, règle 13). Un dossier
      préparé hors du CRM se dépose toujours à la main, pièce « Dossier de
      compétences » du dépôt ordinaire.
    - **CE QUE CLAUDE PROPOSE PASSE TOUJOURS LA VALIDATION** (lot H) :
      `dossierDepuisClaude` et `intituleDuDossier` (`src/lib/ia/dossier.ts`)
      convertissent, `ajusterAuxLimites` ramène chaque champ d'une ligne à
      une ligne, sans « | » dans une formation ni « , » dans une langue (les
      séparateurs de l'éditeur), et coupe aux limites. L'aller-retour de
      l'éditeur (`languesEnTexte`, `lireLanguesEditees`, `formationsEnTexte`,
      `lireFormationsEditees`) est dans `src/lib/dossier-competences.ts` ;
      `tests/dossier-claude-valide.test.ts` le prouve sur des milliers de
      sorties tirées au hasard.

    - **LA LECTURE EST CELLE DU CRM** : le dernier CV déposé sur la fiche,
      lu par `lireTexteCv` et `lireProfil` (règle 23), rangé par des
      fonctions pures (`src/lib/dossier-competences.ts`) — ni IA ni réseau,
      sous la même vérification que `src/lib/cv/`. Ce que le CRM ne sait
      pas faire sans IA est DIT à l'écran, avec quoi faire à la place
      (`CE_QUE_LE_CRM_NE_FAIT_PAS`) ; rien n'est rédigé à la place du BM —
      sauf « Rédiger avec Claude », activé (règle 60), qui propose un
      brouillon à relire. Ce fichier et le service n'importent toujours pas
      `@/lib/ia` : Claude passe par `services/ia.ts`.
    - **RIEN NE SE PERD, RIEN NE S'INVENTE** : chaque puce du CV devient une
      ligne (une phrase coupée se recolle), un niveau de langue absent reste
      vide et se signale. La lecture range les expériences du plus récent au
      plus ancien, et l'orientation ne change JAMAIS cet ordre d'elle-même :
      elle ne fait que remonter les compétences et missions qui citent les
      mots du besoin (`orienterVersBesoin`). Le BM, lui, corrige, ajoute,
      supprime et déplace compétences, expériences et missions avant de
      générer (recette du 04/12/2026). On oriente vers un besoin où le
      candidat est positionné (en tête) ou vers tout besoin ACTIF du
      périmètre — un dossier se prépare souvent avant le positionnement.
    - **LE TRIGRAMME, JAMAIS LE NOM** : il se RECALCULE au serveur, et un
      nom, un email ou un numéro du candidat resté dans le texte fait
      REFUSER la génération (`fuitesDIdentite`). Le fichier s'appelle
      TRIGRAMME_BESOIN (`nomFichierDossier` : « L_DU_DEVOPS.docx »,
      majuscules, sans accent ni espace, mots du titre du besoin reliés par
      « - », 30 signes au plus) ; sans besoin, « L_DU.docx » (lot I) ; les entreprises sont
      en majuscules ; le pied de page porte le BM qui génère (Mon profil).
    - **LE MOTEUR CLONE LES PARAGRAPHES DU MODÈLE** (`src/lib/documents/dossier-docx.ts`,
      portage de `docx_builder`) : il ne clone JAMAIS la barre décorative,
      et EXPÉRIENCE ne saute de page que si la page 1 est pleine
      (`formationTientEnPage1`, constantes reprises telles quelles). Le
      modèle est un type de `modeles_documents` (règle 47), déposé par
      société ; le dépôt refuse un modèle sans ses rubriques
      (`analyserModeleDossier`) et signale celles qui manquent sans bloquer.
    - **RIEN N'EST GARDÉ DU BROUILLON DU BM** : ni le dossier corrigé à la
      main. Seul le .docx généré se range, dans le dossier du candidat (et du
      besoin choisi), comme un document généré.
    - **CE QUE CLAUDE A RÉDIGÉ EST GARDÉ, POUR NE L'APPELER QU'UNE FOIS**
      (lot I, décision de Louis du 08/12/2026, `dossiers_competences_ia`) :
      une rédaction par CV et par besoin (aucun besoin compris), contenu en
      TEXTE JSON relu par Zod (`lireDossierRedigeGarde`, trigramme
      recalculé), pitch compris. `redigerDossierParIa` la rend sans appel ;
      seul un NOUVEAU CV déposé (autre `cvDocumentId`) fait relire Claude.
      Index uniques PARTIELS de la migration ; vidée (« {} ») à
      l'anonymisation, rendue par l'export RGPD.

49. **Un conseil de direction ne s'adresse qu'à la direction** (lot 11c,
    décisions D1 et D2 de Louis, `docs/PLAN-BIBLIOTHEQUE-DOCUMENTAIRE.md`).
    Le catalogue est UN fichier, `src/lib/conseils-direction.ts` : modèles à
    faire valider par un avocat, formulations à risque, sections et rubriques
    absentes d'un modèle, objectifs qualité tenus ou non. Le SERVICE qui en
    rend un appelle `voitLesConseils` (permission `VOIR_CONSEILS_DIRECTION`,
    COSMIC FOUNDER et Admin CRM — règle 61) et rend `null` aux autres —
    jamais un écran qui le cache. Une ACTION REQUISE (pièce manquante, point
    de suivi à faire) reste à qui doit agir. Déposer un modèle
    (`GERER_MODELES_DOCUMENTS`) et piloter la qualité (`QUALITE_PILOTER`)
    sont réservés au COSMIC FOUNDER et à Admin CRM ; contrôles de mise en
    ligne, signalements et erreurs le sont par leur propre permission.
    `tests/conseils-direction.test.ts` vérifie qu'aucune autre habilitation
    livrée — ni Founder, ni Business Manager —, ni en base, ne les porte.

50. **Un document se classe à sa naissance, sous une RÉFÉRENCE, et garde ce
    qu'il a reçu** (lot 11a, ISO 9001 7.5,
    `docs/PLAN-BIBLIOTHEQUE-DOCUMENTAIRE.md`).

    - **LE PLAN DE CLASSEMENT EST UNE DONNÉE** (Administration › Plan de
      classement, `services/plan-classement.ts`, COSMIC FOUNDER seul, D1) :
      processus, types de document (processus, durée de conservation et son
      point de départ), codification des modèles, règle de rangement —
      versionnée par date d'effet, jamais dans le passé. Un code ne change
      plus (règle 14) ; tout se retire, rien ne se supprime. Les JETONS d'un
      chemin sont une liste fermée (`JETONS_CHEMIN`, `src/lib/plan-classement.ts`) :
      société, processus, type, année, fiche — AUCUN nom de personne (D4).
    - **UN SEUL CHEMIN DE RANGEMENT** : `rangerFichierCandidat`
      (`services/documents.ts`) calcule le classement (`classerDocument`, pur)
      et range ; `ecrireDocument` l'ÉCRIT sur le document — `entite`,
      `processusCode`, `cheminClassement`, `statut`, `signeLe`. Changer la
      règle ne déplace rien. La fiche est la référence du candidat
      (« C-0142 », `Candidat.numero`, réservée par `reserverNumeroCandidat`
      quand le CV naît avec la fiche). Le stockage local suit la même
      arborescence que SharePoint, pour que la recette la montre.
    - **LE STATUT** (`STATUTS_DOCUMENT`) : un document généré naît
      BROUILLON et passe ENVOYÉ d'un geste (`changerStatutDocument`) ; une
      pièce signée DÉPOSÉE naît SIGNÉE (`statutALaNaissance`) ; « signé » ne
      se pose jamais d'un clic (règle 47).
    - **LA CONSERVATION SE CALCULE À L'AFFICHAGE** (`echeanceConservation`) :
      « à fixer » sans durée réglée (D5), « en attente » sans point de départ,
      datée sinon. Elle se SIGNALE ; rien ne s'efface (règle 16).
    - **LA BIBLIOTHÈQUE SE LIT PAR TOUS, SE GÈRE PAR LE COSMIC FOUNDER**
      (`services/bibliotheque.ts`, page `/bibliotheque`, ⌘K et onglet
      Qualité, aucune entrée de menu) : un modèle retiré et une ancienne
      version ne se téléchargent que par qui gère ; un code hors
      codification est un CONSEIL (règle 49), jamais un refus.
    - **LA RECHERCHE DE DOCUMENTS SUIT LA FICHE** : `garderLesVisibles`
      applique `refusSurDocument` et le dossier RH (règle 42), en mémoire ;
      ce qu'on ne voit pas n'apparaît pas, n'est pas compté, et la section 7.5
      du dossier ISO compte avec la même fonction. Au-delà de 200 résultats,
      l'écran le DIT. `npm run test:ecrans` (contrôle 29) le vérifie.
    - **« PTF » À LA LECTURE, `PTC` EN BASE** : libellés, fichiers générés et
      modèles (`mistral-ptf.docx`) disent « proposition technique et
      financière » ; la valeur stockée reste `PTC` (règle 14).

51. **Un contrat se génère à son étape, se signe à part, et la vigilance
    bloque le D+** (lot 11b, `services/contrats.ts`, calculs purs dans `src/lib/contrats.ts`).

    - **UN MODÈLE DE LA BIBLIOTHÈQUE A UNE ÉTAPE** (`ETAPES_MODELE` : Propal,
      RH+, D+, fin d'essai, renouvellement, variable, matériel) et des
      CONDITIONS (statut, cadre, CDI/CDD). `proposerModeles` (pur) dit, pour
      une fiche, aucun, un ou plusieurs modèles — et ce qu'il faut renseigner
      quand une condition ne se juge pas. Le dépôt REFUSE un champ que
      l'étape ne sait pas remplir (`champsInconnusPourEtape`). Quand rien ne
      convient, la fiche le DIT avec ses faits (`decrireModeleManquant` :
      « Aucun modèle de contrat CDI cadre déposé ») ; où le déposer, avec
      quelle étape et quelles conditions, est le conseil de direction C8
      (règle 49). Marche à suivre : `docs/EXPLOITATION.md`, section 5 quater.
    - **RIEN NE S'INVENTE** : un champ vide s'imprime « [à compléter] » et
      l'écran le nomme. Date et lieu de naissance, numéro de sécurité sociale
      sont au catalogue (`CHAMPS_JAMAIS_REMPLIS`) pour que les modèles les
      gardent, et ne sont JAMAIS remplis (D3).
    - **LE BROUILLON N'EST PAS LE CONTRAT** : généré, il naît BROUILLON avec
      `modeleVersionId` ; la version signée se dépose SUR lui
      (`deposerVersionSignee`, `brouillonId`), même type, mêmes fiches, SIGNÉE.
      Le RH+ et le D+ ne comptent que les pièces déposées (règle 47).
    - **UNE PIÈCE SE RANGE SOUS LA FICHE QUI LA PORTE** : `rangerFichierDeFiche`
      et `ficheDuRangement` (`documents.ts`) — mission M-, compte E-,
      collaborateur U-, besoin B-, sinon candidat C-. `candidatId` est
      facultatif ; une contrainte de la base exige au moins une fiche.
    - **UN DOCUMENT SE LIT COMME SA FICHE** (`voitLeDocument`,
      `services/visibilite-documents.ts`) : mission, puis compte (règle 32),
      puis candidat ; un document de COLLABORATEUR suit son dossier RH
      (`peutVoirLeRh`, règle 42). Corriger un document déposé :
      `refusEcritureSurDocument`. DÉPOSER (`deposerDocument`, décision de
      Louis du 10/12/2026) : une pièce de MISSION suit la MISSION (son porteur
      la dépose même si le consultant est suivi ailleurs, règle 37) ; une
      pièce du CANDIDAT se dépose par QUICONQUE VOIT SA FICHE — le verdict du
      vivier (`refusSurPersonne`, règle 17), pas le droit de la modifier. Un
      consultant en mission hors périmètre reste refusé ; « voir comme »
      n'écrit rien. La zone de dépôt et « débloquer en un clic »
      (`DEPOT_DOCUMENT`) suivent la même règle.
      `npm run test:ecrans` (contrôle 71).
    - **LA VIGILANCE (L8222-1, D8222-5)** : pour un freelance ou un porté,
      dès 5 000 € HT prévus (TJM d'achat × jours ouvrés × occupation) — et
      quand le montant est INCONNU. Attestation URSSAF et immatriculation à
      la conclusion (Kbis de moins de trois mois), puis tous les six mois
      depuis la date portée par la pièce ; la liste des salariés étrangers
      pour le portage. Le manque `DEMARRAGE_VIGILANCE` bloque le D+
      (`manquesVigilanceDeLaMission`, sans contexte, hors catalogue d'API).
      L'échéance se calcule à l'affichage (règle 20) ; le CRM ne juge pas
      l'authenticité d'une attestation.
    - **UN CONTRAT CLIENT SE RANGE SOUS LE COMPTE** et se lit comme lui ;
      deux mois avant son échéance, « Action requise » au porteur dans Ma
      journée (`lireActionsDocumentsRequises`, calculé, aucune tâche posée).
    - **LES CHOIX DE LOUIS** (03/12/2026) : une PTF générée depuis un besoin
      se range sous B-, un ordre de mission sous M- (les documents déjà
      rangés ne bougent pas) ; un TJM d'achat ou une fin INCONNUS rendent la
      vigilance exigée — la loi vise le contrat, pas ce que le CRM sait ; les
      documents d'un collaborateur s'écrivent avec `GERER_VARIABLES` ou
      `RH_ENTRETIENS`, jamais par lui-même, et SURVIVENT à son anonymisation
      (`rgpd-utilisateurs.ts` ne les touche pas) : ils suivent la durée de
      conservation de leur type (règle 50).
    - **LA PREUVE D'IMMATRICULATION N'EST PAS QUE LE KBIS** : un
      micro-entrepreneur n'en a pas — avis de situation INSEE (SIRENE) ou
      carte d'artisan valent aussi ; pour un porté, c'est le Kbis de la
      société de PORTAGE (`preuvesImmatriculation`). Un même code de manque
      (`DEMARRAGE_VIGILANCE`) porte une pièce par ligne : le dédoublonnage du
      démarrage les garde distinctes.
    - **LES COORDONNÉES LÉGALES D'UNE SOCIÉTÉ SONT DES DONNÉES**
      (`societes` : raison sociale, forme et capital, siège, SIREN,
      représentant et sa qualité ; Administration › Organigramme,
      `enregistrerCoordonneesSociete`, droit de gérer l'organigramme, SIREN
      vérifié par la clé de Luhn, journalisé). Absentes, le contrat imprime
      « [à compléter] » — jamais une valeur écrite dans le code.

52. **Un export réservé passe par une seule porte, et dit ce qu'il emporte**
    (lot 12, `src/lib/services/exports.ts`).

    - **RÉSERVÉ AUX FOUNDERS** : permission `EXPORTER_DONNEES` (l'ancienne
      `EXPORTER`, que rien ne vérifiait, a quitté le catalogue), portée par
      le COSMIC FOUNDER et le Founder seuls ; le Directeur a perdu l'export
      Excel de l'explorateur (choix de Louis). Le droit d'accès RGPD
      (`EXPORTER_DONNEES_PERSONNE`) est aussi aux deux Founders seuls. Le
      dossier ISO et la revue de direction exigent EN PLUS `QUALITE_PILOTER`
      (COSMIC FOUNDER, règle 49) ; le fichier de paie du variable exige EN
      PLUS `VALIDER_VARIABLES`.
    - **UNE PORTE** : `refusExport` (`exigerPermission`, donc rien en « voir
      comme »), puis `autoriserExport`, qui écrit la
      trace AVANT le fichier — objet `EXPORT_DONNEES`, format, filtres,
      nombre de lignes — lue dans Traces d'accès. `tests/architecture.test.ts`
      exige les deux appels dans chaque export de `exports-listes.ts` et
      `exports-analyses.ts`. Le bouton se montre par `peutExporter`, mais
      c'est le service qui décide (règle 15).
    - **UNE LISTE S'EXPORTE PAR SON SERVICE** (`exports-listes.ts`, route
      `/exports/[quoi]`) : mêmes filtres, même ordre, toutes les pages, rien
      de plus que le périmètre. Au-delà de 20 000 lignes, REFUS — jamais une
      liste tronquée. Un contact opposé au démarchage est MARQUÉ (colonne
      « Opposé au démarchage ») et part SANS ses coordonnées ; la base de
      prospection, qui les écarte, le dit en tête.
    - **UNE PAGE D'ANALYSE S'EXPORTE TELLE QU'AFFICHÉE** (`BoutonsExport`,
      `src/lib/export-page.ts`) : l'écran envoie ses tableaux et les chiffres
      que portent `data-export-chiffre` (tuiles, jauges, indicateurs) ; le
      service valide (Zod, bornes), trace et range. On ne RECALCULE rien : le
      masque des salaires et des marges (règle 19) est celui de l'écran. Une
      valeur masquée part VIDE, jamais zéro. Le PDF est l'impression de la
      zone principale par le navigateur, après la trace. Un nouveau composant
      qui affiche un chiffre clé porte `data-export-chiffre`.
    - **PAS D'EXPORT GROUPÉ** : aucun zip de listes ou d'analyses. Les
      documents d'une fiche (PTF, ordre de mission, contrats, dossier de
      compétences) se téléchargent un par un par qui voit la fiche
      (`voitLeDocument`, règle 51), hors de cette porte.

53. **Le journal des modifications ne se lit que par le COSMIC FOUNDER**
    (et Admin CRM depuis le 09/12/2026, règle 61 ; lot 13, permission
    `VOIR_JOURNAL`).
    Savoir qui a changé quoi, et quand, sur chaque fiche, c'est surveiller
    le travail de chacun : Louis l'a réservé.

    - **UNE RÈGLE, `voitLeJournal`** (`services/journal.ts`) : `VOIR_JOURNAL`,
      testé par `aLaPermission` (c'est une lecture). En « voir comme », le contexte
      est celui de la personne regardée : elle ne l'a pas, la carte disparaît.
    - **UNE PORTE POUR LES ÉCRANS, `lireJournalReserve`**, qui rend `null` —
      l'écran n'affiche alors pas la carte, plutôt qu'une carte vide qui
      dirait « rien ne s'est passé ». `tests/architecture.test.ts` refuse
      `lireJournal(` dans `src/app` et `src/components`. `lireJournal` reste
      le lecteur (masque des salaires, visibilité de la fiche) : c'est lui
      que les tests du masquage éprouvent.
    - **CE QUI EST RÉSERVÉ** : la carte des fiches compte, contact, besoin,
      candidat, consultant et mission ; le journal d'une réclamation et de
      ses actions (`lireJournalDesActions`) ; les traces d'accès
      (`peutLireLesTraces` : `CONSULTER_TRACES_ACCES` ET `voitLeJournal`,
      tuile comprise, condition du plan du site) ; le NOM de
      qui a anonymisé un candidat (la date reste à tous).
    - **CE QUI NE L'EST PAS** : l'auteur d'une activité, d'un document, d'un
      entretien, « réalisé par » d'un import, `JOURNAL_COMPLET` (qui n'ouvre
      que la section Administration), et l'export RGPD d'une personne, qui lit
      `db.journalModification` lui-même et garde son journal (droit d'accès).
    - `tests/journal-reserve.test.ts` vérifie qu'aucune autre habilitation
      livrée que COSMIC FOUNDER et Admin CRM — ni Founder, ni Business
      Manager —, ni en base, ne porte `VOIR_JOURNAL` ; `npm run test:ecrans`
      (contrôle 32) l'éprouve à l'écran, dans les deux sens.

54. **Pas de double appel : un contact suivi par un collègue ou chez un
    client sort du mode appel, jamais de la base ni de sa fiche** (lot 14,
    décisions de Louis du 07/12/2026).

    - **LA RÉSERVATION SE CALCULE, ELLE NE S'ÉCRIT PAS** (règle 20) : la
      nature d'un échange et la réservation sont des fonctions pures
      (`src/lib/reservation-contact.ts`) ; `services/reservations.ts` lit
      les échanges et juge. Vrai échange (appel décroché — « pas intéressé »,
      Flunter répondu sans issue compris —, message REÇU, rendez-vous pris ou
      réalisé, sauf annulé) : 90 jours ; appel sans réponse ou message ENVOYÉ :
      14 jours — réglables (`ParametresPilotage`, Réglages généraux). Celui
      qui suit = l'auteur du DERNIER vrai échange ; un auteur désactivé ne
      réserve plus rien. Les codes RDV / ECHANGE d'un panel ne réservent rien.
    - **ELLE SUIT LES ÉTAPES PLANIFIÉES** (décision de Louis du 16/12/2026) :
      après un VRAI échange, le contact reste réservé jusqu'à la plus
      LOINTAINE de deux dates — le dernier vrai échange plus la fenêtre réglée
      (comptée depuis sa saisie s'il est daté dans le futur), ou la plus
      lointaine étape À VENIR du contact : un RDV pris (P+ « PRIS » à venir)
      ou une relance ouverte (`RELANCE_OUVERTE`, `src/lib/prospection.ts`, la
      même que la sélection) à échéance future. Une étape dépassée ne
      prolonge rien ; une étape saisie avant une libération ne compte plus.
      Le cas « sans réponse » ne change pas. `reservationsDesContacts` charge
      les étapes, et les échanges plus anciens que la fenêtre des seules
      fiches qui en ont une ; `reservationEnCours` (pur) décide.
      `tests/services/reservation-etapes.test.ts`.
    - **UNE SEULE PORTE, `blocagesDeDemarchage`** : la sélection
      (`selectionnerProspects`, donc base, mode appel, « Ma journée », export),
      le bilan Flunter, le refus de
      doublon d'un contact et la prochaine personne de l'intelligence de
      compte l'appellent. Un contact bloqué reste AFFICHÉ avec son motif
      (`blocage`), jamais dans `ordre`. Sa propre réservation n'écarte rien.
      L'entrée dans une LISTE ne l'appelle plus (18/12/2026) : la
      réservation d'un collègue y est une case, cochée par défaut (règle 80).
    - **ELLE NE RETIRE PERSONNE D'UNE CAMPAGNE FLUNTER** (décision de Louis
      du 18/12/2026) : l'envoi part en entier et aucun rattrapage ne juge la
      réservation (règle 25). À la COMPOSITION d'une liste, elle n'est qu'une
      CASE, cochée par défaut et décochable, et un réservé écarté s'ajoute
      d'un clic (règle 80). Seule l'opposition (règle 4) reste un mur.
    - **ELLE IGNORE LE PÉRIMÈTRE ET LES SOCIÉTÉS**, comme l'opposition
      (règle 17) : elle vaut sur la fiche et sur toutes les fiches au MÊME
      NUMÉRO (`cleTelephone`, en mémoire), jamais sur un nom seul.
      L'opposition au démarchage prime : un opposé n'a pas de « suivi par ».
    - **LE CLIENT EST DÉFINI UNE FOIS** : `CLAUSE_COMPTE_CLIENT`
      (`src/lib/prospection.ts`) et son jumeau `compteClientPourLeDemarchage`,
      confrontés par un test — D+, déjà client avant le CRM, mission non
      annulée, statut « Client » / « Client inactif », le compte lui-même
      (une filiale cliente ne ferme pas sa maison-mère). `compteEstClient`
      (règle 33) garde sa définition figée. Un client n'est dans le mode
      appel de PERSONNE : son porteur le retrouve dans « Ma journée » après
      30 jours de silence (`listerClientsSansNouvelles`). **SAUF SI L'ON
      CHOISIT « CLIENTS SEULEMENT »** (décision de Louis du 08/12/2026) :
      `blocagesDeDemarchage(…, { clientsAppelables })` ne l'écarte plus, et
      `clauseStatut` le dit « à appeler » après 30 jours de silence ; la
      réservation d'un collègue vaut toujours.
    - **LIBÉRER** (`libererReservation`) : qui suit, sa ligne (`ascendantsDe`),
      ou `LIBERER_RESERVATIONS` (COSMIC FOUNDER et Admin CRM, vérifié par
      `tests/services/reservations.test.ts`). Jamais en « voir comme ». Une
      ligne `liberations_reservations` par fiche au même numéro, et une ligne
      `DECISION` au journal du contact. Elle lève les échanges SAISIS avant
      elle (`creeLe`) : un appel consigné ensuite réserve de nouveau.
    - `npm run test:ecrans` (contrôle 34, étapes planifiées comprises)
      l'éprouve dans les deux sens.

55. **Qui voit quoi : la qualité, l'argent et le variable** (lot 15,
    décisions de Louis du 07/12/2026, qui remplacent celles qui les
    contredisent, règle 19 comprise). Louis compose lui-même ses
    habilitations ; le code ne pose les nouvelles cases que sur COSMIC
    FOUNDER et Founder (migration `lot15_visibilite`).

    - **LA QUALITÉ** : registre, réclamations, points de suivi, enquêtes,
      prestataires, indicateurs, dossier ISO et relances de Ma journée se
      ferment par `refusQualite` (`QUALITE_PILOTER`, COSMIC FOUNDER et Admin
      CRM — règle 61) —
      « introuvable » pour les autres, onglet et ⌘K compris. SEULE EXCEPTION :
      « Signaler une réclamation » (`QUALITE_DECLARER`), un bouton sur les
      fiches et dans ⌘K. La réclamation part chez qui pilote
      (`piloteDeLaQualite`, désigné par sa PERMISSION) ; le déclarant lit
      « transmise » et n'en voit ni le registre ni la suite.
    - **LES RÉMUNÉRATIONS, TROIS CASES** (`visibilite.ts`, seul endroit) :
      · `FINANCE_VOIR_COUTS` (« Voir toutes les rémunérations ») : tout, dans
        son périmètre — tout le groupe pour les Founders ;
      · `VOIR_REMUNERATIONS_RECRUTEMENT` : prétention, salaire et TJM
        proposés d'un candidat EN RECRUTEMENT (`STATUTS_EN_RECRUTEMENT` : en
        process, en veille), dans tout le groupe (`remunerationRecrutementVisible`) ;
      · `VOIR_REMUNERATIONS_MISSIONS` : salaire ou TJM d'achat d'une personne
        dont une mission EN COURS OU À DÉMARRER est dans son périmètre
        (`visibiliteFinanciere`), et le TJM vendu d'une mission de son
        périmètre (`chiffresDeMissionVisibles`).
      **AUCUN CHIFFRE FINANCIER DANS LES MISSIONS, POUR PERSONNE** (décision
      de Louis du 10/12/2026, qui remplace « aux Founders ») : ni bandeau de
      CA ou de marge dans l'onglet Missions, ni coût ni marge sur la fiche
      mission, ni « CA du mois » sur la fiche compte, ni coût calculé sur la
      fiche consultant — Founders compris. Restent « Missions en cours » et le
      TJM vendu ; la finance vit dans Finance (CA estimé) et Direction (marge,
      EBITDA, occupation, charges). Les SAISIES restent sous la règle
      d'avant : le champ du coût dans le formulaire d'une mission et les HNO,
      aux Founders. **LA FINANCE D'UNE MISSION EST AUX FOUNDERS** (décision de
      Louis du 08/12/2026) : coût journalier (mission et avenants), HNO,
      marge de `lireChiffres` —
      `financeDeMissionVisible` / `voitLaFinanceDesMissions`
      (`visibilite.ts`), la permission de la page Direction (`VOIR_DIRECTION`)
      EN PLUS des chiffres de la mission. `masquerChiffres` rend
      `financeMasquee` ; en « voir comme », c'est la personne regardée qui
      décide. Le Business Manager garde le TJM vendu de ses missions, et son
      salaire par une mission en cours (ci-dessus, confirmé par Louis le
      08/12/2026). Un avenant corrigé sans
      la finance GARDE son coût (`modifierRenouvellement`). Le simulateur
      (moulinette) reste ouvert à tous, sur sa base (règle 44).
      Rien sur les autres consultants. Le masque vaut pour la fiche, la
      liste, le formulaire, le journal, l'export RGPD, la moulinette, la
      suggestion de candidats, le panneau du D+ et l'API. **On n'efface pas ce
      qu'on ne voit pas** : `modifierCandidat` garde une prétention masquée.
    - **LE VARIABLE** : soi et toute sa descendance ; `VOIR_VARIABLES_DE_TOUS`
      ouvre tout le monde.
    - **LA FINANCE** : depuis le lot C, la page Finance (`/finance`) est à
      TOUS et ne montre que le CA estimé de son périmètre (`lireCaEstime`) ;
      la DIRECTION (`/direction`, l'espace de la règle 57) exige
      `VOIR_DIRECTION` (`voitLaDirection`, `refusSansDirection`, charges
      comprises). `VOIR_FINANCE` (`voitLaFinance`, `refusSansFinance`)
      ferme l'explorateur, le rapprochement, la
      synchronisation, les alertes financières, les exports financiers et
      `consulterChiffresFinanciers` (la porte de l'API). `lireChiffresFinanciers`
      reste le CALCUL que relisent objectifs, variable et challenges.
    - **ADMIN CRM** (09/12/2026, règle 61) porte tout le catalogue : ce que
      cette règle réserve au COSMIC FOUNDER (`QUALITE_PILOTER`), Admin CRM l'a
      aussi ; Founder et Business Manager restent refusés.
    - `tests/services/visibilite-lot15.test.ts` éprouve chaque case dans les
      deux sens ; `npm run test:ecrans` (contrôle 35) l'éprouve à l'écran.

56. **Le tableau de bord du lot 16 : l'activité sans argent, le
    prévisionnel en Finance** (décisions de Louis du 07/12/2026).

    - **L'ONGLET BUSINESS NE MONTRE AUCUN MONTANT** : ni CA, ni marge, ni
      pipeline pondéré — pas plus ses blocs Business et Recrutement ni
      « Mon équipe » depuis le 09/12/2026 (règle 63). Le pipeline pondéré a QUITTÉ le tableau de bord
      (puis a été supprimé au lot 0, le 08/12/2026).
    - **LE PRÉVISIONNEL, MOIS PAR MOIS** : onglet Finance (`VOIR_FINANCE`),
      CA et marge brute prévisionnels des douze mois et leur total, année au
      choix (`?annee=`). Calcul pur `previsionMensuelle` (`src/lib/finance.ts`,
      même règle de production que `caPrevisionnel`, `productionSur`), lu par
      `lirePrevisionnelFinancier` (`pilotage.ts`, périmètre sans accès
      partagés). Marge brute = (TJM − coût journalier) × jours ouvrés ; UN
      COÛT INCONNU N'EST JAMAIS ZÉRO (règle 18) : son CA est mis à part et
      l'écran le dit, comme une mission sans fin comptée jusqu'au 31/12.
    - `tests/services/objectifs-mensuels.test.ts` ; `npm run test:ecrans`
      (contrôles 11 bis et 36).

57. **L'espace Finance : un écran, la saisie d'abord, les connexions ne font
    que remplir les mêmes champs** (lot 17, décisions de Louis du
    07/12/2026).

    **DEPUIS LE LOT 0 (08/12/2026), LA SAISIE FINANCIÈRE EST SUPPRIMÉE** :
    page « Saisie », CRA, factures, règlements, créances, « Fin de mois » et
    numérotation des factures n'existent plus, ni leurs interrupteurs.
    `lireEspaceFinance` ne lit pas `cra_mensuels` (`indicative: true`) :
    « Prévu » et « À date » (le CRA THÉORIQUE jusqu'à aujourd'hui) se
    calculent depuis le CRM seul. Les TABLES `cra_mensuels` et
    `factures_clients` restent, avec les connecteurs, `finance-synchro.ts` et
    le rapprochement : Payfit et Qonto, en sommeil, les rempliront en LECTURE
    (règle 26). Les deux portes des charges vivent dans
    `services/finance-acces.ts`. Ce qui suit sur la saisie est historique.

    - **LISIBLE D'UN COUP D'ŒIL** (décision de Louis du 08/12/2026) : quatre
      grandes cartes — CA, marge brute en € et en % (pas de % sur une marge
      incomplète), occupation, EBITDA —, totaux de la plage, qui CHOISISSENT
      l'indicateur ; la courbe ; un tableau COURT de cet indicateur seul,
      Période | Prévu | À date | Écart, en k€, l'écart lu sur une période
      CLOSE seulement, vert ou rouge par `sensDeLEcart`
      (`periodes-finance.ts`, pur). Une carte vide dit pourquoi, en clair. Le
      tableau de tous les indicateurs, à l'euro, reste DESSOUS, replié — il
      est celui que lisent les contrôles 37, 40 et 41. Aucun défilement
      horizontal à partir de 1 280 px. `npm run test:ecrans` (contrôle 44).
    - **UN ÉCRAN** (`/direction` depuis le lot C, entrée « Direction » du
      menu, `VOIR_DIRECTION` ; les charges sont `/direction/charges`) :
      en haut la société, les créances échues et non échues, la VUE (jour,
      semaine, mois, trimestre, semestre, année — `src/lib/periodes-finance.ts`,
      pur), ← → d'une plage entière et l'indicateur ; puis une COURBE
      « Prévu » / « Réel » (Recharts, version figée ; le réel s'arrête à la
      dernière période saisie, un « — » est un trou, jamais un zéro) ; puis
      le tableau, une ligne par période — CA prévu, réalisé, facturé ; marge
      prévue et réelle ; occupation prévue et réelle ; EBITDA et EBIT prévus
      et réels. Trimestre, semestre et année sont la SOMME des mois. Toutes
      les vues ont tous les indicateurs (lot « Finance au jour et HNO »,
      ci-dessous). Les missions du mois et
      le détail des créances vivent sur `/finance/saisie`. Par
      société, ou le GROUPE, qui est la SOMME de ses sociétés et non un calcul
      de plus. Il a REMPLACÉ l'onglet Finance du tableau de bord, supprimé
      avec son interrupteur le 10/12/2026 (`?onglet=finance` ramène au
      tableau de bord).
    - **LA LECTURE NE CALCULE RIEN** (`lireEspaceFinance`, `pilotage.ts`) :
      prévu = `previsionMensuelle`, réel = `lireChiffresFinanciers`, marge
      réelle = celle des CRA, DANS TOUTES LES VUES (décision de Louis du
      07/12/2026 : un mois clos la lisait sur le CA facturé, négative sans
      facture saisie ; `lireMargeReelle` reste le calcul des objectifs et du
      variable), une fois PAR SOCIÉTÉ et par mois. EBITDA = marge − charges
      d'exploitation, EBIT = EBITDA − amortissements (`resultatsExploitation`,
      pur). Une marge à laquelle il manque un coût, ou un mois sans charges
      saisies, n'a PAS d'EBITDA : « — », et le survol dit pourquoi (règle 18).
      L'EBITDA du GROUPE additionne les sociétés QUI ONT des charges et nomme
      les autres (`ebitdaHors`, « * ») — jamais un zéro à leur place.
    - **LA SAISIE** (`services/finance-saisie.ts`, `SAISIR_FINANCE`, COSMIC
      FOUNDER et Founder seulement) : un CRA par mission et par mois (jours,
      reçu, validé), une facture (numéro OBLIGATOIRE et unique sans casse ni
      espaces, HT, TVA, émise, échéance, envoyée, réglée le), dans un panneau
      sur la ligne. Elle écrit dans les MÊMES tables que les connexions
      (`cra_mensuels`, `factures_clients`), source `SAISIE`, et se journalise
      (`CRA_SAISI`, `FACTURE_SAISIE`) — à la différence d'une ligne remontée
      (règle 26). Un CRA saisi porte sa mission (`ventilerCra` la prend
      telle quelle). Ce qui vient de Payfit ou de Qonto ne se saisit pas ici.
    - **QONTO ALLUMÉ UN JOUR** (`cocherFactureSaisie`, `finance-synchro.ts`) :
      une facture de Qonto dont le numéro est celui d'une facture SAISIE ne
      crée rien ; elle ne fait que dire « réglée » (statut, date, montant
      payé, `reglementSource` QONTO), qui ne se réécrit plus à la main. Un
      montant différent est NOMMÉ dans le bilan, jamais remplacé. Payfit ne
      fournit que le coût réel ; un CRA saisi refuse de doubler celui de
      Payfit, et dans l'autre sens, un CRA de Payfit arrivé APRÈS une saisie
      du même consultant et du même mois est écarté à CHAQUE lecture
      (`sansCraEnDouble`, `src/lib/finance/cra-en-double.ts`) : une nouvelle
      lecture de `cra_mensuels` y passe ses lignes.
    - **LES CHARGES SONT DES POSTES** (lot « Charges détaillées », décision
      de Louis du 08/12/2026, Finance › Charges, `services/charges.ts`, calcul
      pur `src/lib/charges.ts`) : par société, jamais pour le Groupe, Louis
      ajoute, renomme et retire ses postes (`postes_charges`), chacun
      d'EXPLOITATION (EBITDA) ou d'AMORTISSEMENT (EBIT seulement), et saisit un
      montant par poste et par mois (`montants_charges`), dans la ligne ; tout
      se journalise (`POSTE_CHARGE`, `MONTANT_CHARGE`). Un mois est SAISI dès
      qu'un poste actif y porte un montant ; sinon il PROPOSE le dernier mois
      saisi, poste par poste, sans rien écrire — saisir un poste écrit aussi
      la proposition des autres, « Confirmer » l'écrit telle quelle, et
      « Recopier jusqu'en décembre » REMPLACE les mois suivants de l'année. La
      corbeille pose `retireDepuis` (le mois affiché) : les mois d'avant
      gardent le poste et ses montants, rien ne se supprime. L'espace Finance
      lit la somme des postes par type (`chargesDeLaSociete`), mois proposés
      compris, « estimés ». La migration a repris chaque ligne de
      `charges_mensuelles` en postes « Charges (reprise) » et « Amortissements
      (reprise) » ; l'ancienne table reste, ni lue ni écrite. Elles se LISENT
      avec `VOIR_FINANCE` et s'écrivent avec `SAISIR_FINANCE` hors « voir
      comme » (`peutSaisirFinance`). L'ancienne adresse
      `/administration/charges-mensuelles` redirige.
    - **LA FINANCE AU JOUR** (lot « Finance au jour et HNO », 07/12/2026) :
      `productionSurPeriodes` (`src/lib/finance.ts`, pur) produit le prévu et
      le réel de n'importe quelle période — `previsionSurPeriodes` et
      `previsionMensuelle` n'en sont que des lectures. Le réel est le CRA
      RÉEL, réparti au prorata des jours ouvrés de son mois, et ailleurs le
      CRA THÉORIQUE (les jours FACTURABLES de la mission — ci-dessous —, au
      TJM vendu et au coût journalier), jusqu'à AUJOURD'HUI
      seulement ; un CRA saisi remplace l'estimation de son mois. Une valeur
      estimée porte « ≈ », l'italique, `data-estime` et le survol « estimé
      (CRA théorique) ». **JOURS FACTURABLES** (décision de Louis du
      11/12/2026) : le prévu et le CRA théorique comptent, chaque mois, ses
      jours ouvrés × « jours facturables par an » ÷ jours ouvrés de l'année,
      version des Paramètres financiers en vigueur le premier du mois
      (`parametresPourLeMois`), un seul arrondi — UNE fonction,
      `joursFacturablesEntre`, que lisent `caPrevisionnel`, `productionSur`,
      `previsionMensuelle` et `productionSurPeriodes` ; le service lui passe
      les versions (`versionsJoursFacturables`, `pilotage.ts`). Le CRA réel ne
      change pas ; l'occupation reste en jours ouvrés. Sans paramètre, repli
      sur les jours ouvrés, signalé (`repliJoursOuvres`). Les charges passent par `chargesAuProrata` : prorata
      des jours ouvrés, un mois vide reprend le dernier saisi (« estimé »),
      aucun avant = inconnu. La marge réelle est celle des CRA. La
      carte « Aujourd'hui » (marge et EBITDA du jour, mois à date) est la
      somme des sociétés. Marge réelle, EBITDA et EBIT réels et la carte
      restent MASQUÉS sans `FINANCE_VOIR_COUTS` (règle 19), estimés compris.
    - **LES HNO, AU PLUS SIMPLE** (lot A, décision de Louis du 08/12/2026,
      qui remplace les majorations par type) : `hno_mensuels`, une ligne par
      mission et par mois — « facturé en plus au client », « payé en plus à
      l'intervenant » (centimes) et un commentaire facultatif —, écrite par
      `enregistrerHnoDuMois` (`missions.ts` : droit de modifier la mission ET
      `chiffresDeMissionVisibles`, mois pas avant le démarrage, journal sur la
      mission, champ `hnoDuMois`). Une ligne se CORRIGE ; deux montants à
      zéro la neutralisent, rien ne se supprime. Sur la fiche mission, un
      bouton « + HNO » ; sans ligne, aucune section. Un seul calcul,
      `hnoDuMois` (`finance.ts`) : le CA estimé (`productionSurPeriodes`,
      au prorata d'une période plus courte que le mois), le coût et la marge
      estimés, et le coût réel imputé (`imputerCoutsReels`, pas sur une paie
      Payfit qui le contient déjà). `majorations_hno`, `hno_cra`,
      `uniteAstreinte`, `astreintesPlanifiees` et `heuresParJourCentiemes`
      restent en base, ni lus ni écrits ; leurs anciennes lignes de journal
      gardent leur libellé.
    - **LA FIN DE MOIS EN CINQ MINUTES** (audit Business first,
      interrupteur `FIN_DE_MOIS_RAPIDE`, `services/fin-de-mois.ts`) : sur
      Finance › Saisie, valider les CRA prévus, facturer les CRA validés
      (émise aujourd'hui, 30 jours, TVA 20 %, numéro `SOCIETE-AAAA-NNNN`
      qui suit le plus grand déjà pris), cocher des règlements, reprendre les
      charges du mois précédent. Chaque ligne passe par `enregistrerCra`,
      `enregistrerFacture`, `confirmerMoisDeCharges` : pas de transaction
      d'ensemble, un compte rendu qui NOMME chaque ligne écartée, et rejouer
      ne refait rien. **AUCUN CRA NI FACTURE AVANT LE D+** : une mission « à
      démarrer », ou un mois antérieur à son démarrage (réel, sinon prévu),
      est refusée par la saisie elle-même.
    - `tests/services/espace-finance.test.ts` ; `npm run test:ecrans`
      (contrôle 37 : Groupe = somme, coût inconnu jamais zéro, aucune facture
      en double ; contrôle 40 : chaque lien de l'espace s'ouvre, en COSMIC
      FOUNDER, en Founder et en « voir comme » un Founder ; contrôle 41 :
      l'estimé se dit, rien après aujourd'hui, sans marge pas d'EBITDA).

58. **La prospection se fait dans le Mode appel** (lot 18, décision de Louis
    du 07/12/2026 ; permanent depuis le lot 0, l'interrupteur `MODE_APPEL_SEUL`
    est retiré). La page « Base de prospection » est SUPPRIMÉE ; `/prospection`
    redirige vers `/prospection/appel` avec les MÊMES critères
    (`REDIRECTIONS`, `plan-du-site.ts`). Les critères (`FiltresProspection`, même
    adresse, même `selectionnerProspects` — règle 21), la portée, « Listes »,
    « Nouvelle liste » et « Exporter » vivent au-dessus de la session ;
    changer un critère commence une nouvelle session. « Exporter » garde la
    règle 52 (`peutExporter`, Founders). La carte du contact appelé coche ses
    listes (`GestionListes`, le même composant que la fiche) ; Comptes &
    contacts ouvre aussi les listes. Un contact réservé (règle 54) n'est plus
    affiché dans une base : sa fiche dit qui le suit. `npm run test:ecrans`
    (contrôle 13) l'éprouve dans les deux sens.
    **AVANT LE NUMÉRO, TOUT CE QU'ON SAIT** (décision de Louis du 08/12/2026,
    `lireAvantAppel`, `services/avant-appel.ts`, calculs purs dans
    `src/lib/avant-appel.ts`) : les tentatives (les APPELS consignés), les
    trois derniers échanges (date, prénom de qui, résultat, première ligne
    du compte rendu ; « Tout voir » mène à `/contacts/[id]#echanges`) et le
    dernier échange avec le COMPTE par un autre contact, quel que soit le
    collègue. Rien à saisir, rien de stocké (règle 20) ; une NOTE n'est pas
    un échange. Le contact se lit comme sa fiche ; l'auteur est toujours
    nommé, l'autre interlocuteur seulement si sa fiche se lit, sinon « un
    autre interlocuteur ». `npm run test:ecrans` (contrôle 53).

59. **« X profils correspondent » : un calcul, l'intercontrat en tête à
    score proche** (lot 19, interrupteur `CORRESPONDANCE_BESOIN`, décisions
    de Louis du 07/12/2026). `lireCorrespondances`
    (`services/positionnements.ts`) est le SEUL calcul : la carte du besoin
    (`#profils`, cinq profils puis « Voir les N »), l'ancienne carte et l'API
    (`suggererCandidats`, ses huit premiers) et l'alerte de Ma journée
    (`compterCorrespondances`, besoins à staffer montrés) le relisent. Il
    rend le TOTAL et les `PROFILS_MAX` (20) premiers — la présélection que
    « Reclasser avec Claude » ordonne, activé (règle 60). Les consultants SALARIÉS en intercontrat y
    entrent, reconnus par `listerConsultants` (règle 19 : ni occupé, ni pris
    plus tard, pas au TJM) et JAMAIS par le statut saisi ; ils comptent
    « disponible » et reçoivent `BONUS_INTERCONTRAT` (4) — les deux restent
    sous une compétence (10) — puis passent devant à score égal, avec le
    badge « Intercontrat depuis le … ». Un consultant en mission n'y entre
    jamais. « Positionner » envoie le CV (étape « CV envoyé »), par le
    service ordinaire. `tests/services/correspondances-besoin.test.ts` ;
    `npm run test:ecrans` (contrôle 38). **UN CANDIDAT DÉJÀ PRIS N'Y ENTRE
    PAS** (correctif du 19/12/2026) : en process mais avec une mission à
    démarrer ou en cours (R+ gagné ailleurs, placement éclair), il est occupé
    et sa fiche n'est ouverte qu'à qui le suit (règle 17) — la carte le
    proposait, et il s'ouvrait en « introuvable ».
    **DEPUIS LE LOT « RECHERCHE DE PROFILS PAR L'IA »** (décisions de Louis
    du 08/12/2026, qui remplacent « devant à score proche ») : l'intercontrat
    est une PRIORITÉ ABSOLUE — en tête quel que soit le score, dans une
    section à part à l'écran, et après le reclassement de Claude
    (`intercontratsDabord`). `PROFILS_MAX` vaut 40. Depuis le lot H, la
    présélection porte sur TOUTE la base (en process, en veille,
    intercontrat ; `PRESELECTION_MAX` 2 000) et Claude lit le CV complet des
    `PROFILS_POUR_CLAUDE` (20) premiers, dit pourquoi et ce qui manque ; les
    suivants gardent l'ordre des règles, à la suite. **DEPUIS LE LOT I, UNE
    SEULE RECHERCHE PAR BESOIN** (`recherches_profils_ia` et ses lignes) :
    ordre, raison et « Manque » sont GARDÉS et montrés à tous avec leur date
    (`lireProfilsDuBesoin`, `services/ia.ts`) ; un second appel est refusé
    tant que l'EMPREINTE du besoin (`empreinteDuBesoin` : compétences,
    description, séniorité) n'a pas changé. Les candidats arrivés depuis
    suivent, par les règles. Quand les règles trouvent moins de vingt
    profils (zéro compris), Claude lit aussi les candidats éligibles les plus
    récents (`horsRegles.complement`) ; le bouton « Chercher avec Claude » se
    montre dès que Claude est disponible, sinon une phrase dit pourquoi
    (et au COSMIC FOUNDER où l'allumer). Environ 0,20 $ le clic
    au plus. Pour un candidat EN PROCESS ou EN VEILLE et un consultant EN
    INTERCONTRAT (`STATUTS_TEXTES_LUS`), le
    calcul lit aussi le texte du CV (`Document.texteCv`, lu au dépôt par
    `rangerFichierCandidat`, ou après coup par `lireLesCvDejaDeposes`,
    Administration › IA, `ACTIVER_CLAUDE` ; vidé à l'anonymisation) et les
    commentaires — notes, comptes rendus d'entretien, échanges
    (`SELECTION_TEXTES_LUS`, `motsTrouves`, `src/lib/recherche-profils.ts`).
    Les commentaires ne servent qu'aux règles : ils ne partent jamais chez
    Claude (règle 60).

60. **Claude rédige un brouillon et ordonne une présélection ; Louis
    l'allume, un plafond l'arrête** (lot 20, décisions de Louis du
    07/12/2026, `docs/EXPLOITATION.md` § 4.9).

    - **RIEN N'EST ACTIVÉ PAR LE CODE** : deux booléens de
      `ParametresPilotage` (`claudeDossierActif`, `claudeProfilsActif` ;
      `claudeReunionsActif` et `claudeActualitesActif` restent en base, ni lus
      ni écrits, depuis les lots 0 bis et H),
      éteints par défaut, basculés par `basculerClaude` (`services/activation-claude.ts`,
      permission `ACTIVER_CLAUDE`, COSMIC FOUNDER et Admin CRM, journalisés). Effectif
      = bascule ET clé posée (`IA_FOURNISSEUR=claude` et `CLE_API_ANTHROPIC`
      résolue, `cleAnthropicPosee`). Sans clé, on ne peut qu'ÉTEINDRE, et
      l'écran grise en renvoyant à EXPLOITATION § 4.9. Toute question « Claude
      est-il actif ? » passe par `etatActivationClaude`. **POSER LA CLÉ
      N'ALLUME RIEN** : `refusAvantAppel` (`services/ia.ts`) refuse tout appel
      à Anthropic dont l'usage n'a pas sa bascule (`USAGES_CLAUDE` : dossier, profils). Un nouvel usage reçoit sa
      bascule.
    - **LA CONSIGNE EST LE GUIDE** (`docs/GUIDE_EXTRACTION.md`, sans ses
      étapes de dossiers), réécrite dans `src/lib/ia/dossier.ts`, envoyée en
      bloc système MIS EN CACHE (`cache_control`). Ce qui part : le CV
      PSEUDONYMISÉ (`pseudonymiserCv` : trigramme, ni email, ni numéro, ni
      profil en ligne, ni adresse) et le besoin SANS son client
      (`besoinSansClient`) ; pour les profils, des NUMÉROS (titre, séniorité,
      compétences, disponibilité, intercontrat) — ni nom ni rémunération ;
      pour les profils d'un besoin, depuis le lot « Recherche de profils par
      l'IA », le CV (`cvPourIa` : pseudonymisé, sans montant —
      `sansMontants` —, complet jusqu'à `CV_POUR_IA_MAX`, 15 000 signes). **JAMAIS LES COMMENTAIRES** (notes, comptes rendus,
      échanges — la transcription d'un appel Flunter comprise, 15/12/2026 ;
      décision de Louis du 08/12/2026) : ils nomment des tiers
      sans civilité, qu'aucun remplacement ne retrouve à coup sûr. Ils ne
      servent qu'aux règles (`motsTrouves`). Le coût de chaque appel est
      rendu à l'écran (`consigner` le renvoie).
    - **CLAUDE PROPOSE, LE BM ÉCRIT** (règle 24) : `redigerDossierParIa` rend
      un brouillon que l'éditeur ordinaire relit ; rien n'est gardé, le
      trigramme est recalculé, une fuite d'identité ou un niveau de langue
      ESTIMÉ va dans « À vérifier », et la génération refuse comme avant. Le
      pitch s'affiche prêt à copier, jamais enregistré. `reclasserProfilsParIa`
      ne change qu'un ORDRE (`ordreSur` : un numéro inconnu ou doublé est
      ignoré, un oublié revient à sa place) ; « Positionner » reste le service
      ordinaire. Un échec rend la lecture par les règles, jamais une page vide.
    - **UN PLAFOND EN DOLLARS** (`plafondIaDollarsMois` 100,
      `alerteIaDollarsMois` 80, Réglages généraux) : `appels_ia` porte
      `coutMicrodollars`, calculé par `coutEnMicrodollars` sur `TARIFS_IA`
      (`src/lib/ia/tarifs.ts`, entiers, règle 27), cache compris. La somme du
      mois (heure de Paris) arrête TOUT appel à Anthropic au plafond
      (`refusAvantAppel`) ; un modèle sans tarif est refusé — sinon il
      échapperait au plafond. L'alerte se calcule à l'affichage (Ma journée,
      règle 20). Changer de modèle = ajouter son tarif d'abord.
    - **ADMIN CRM** active Claude comme le COSMIC FOUNDER (règle 61) ; le
      Founder et le Business Manager restent refusés, et le test le vérifie.
    - `tests/services/ia-claude.test.ts` ; `npm run test:ecrans`
      (contrôle 39 : sans clé, tout reste éteint).

61. **Quatre habilitations livrées : COSMIC FOUNDER, Admin CRM, Founder,
    Business Manager** (Admin CRM depuis le 09/12/2026, migration
    `20261231200000_compte_createur_admin_crm`, `docs/PASSATION.md` 5.3 ;
    les trois autres : décision de Louis du 07/12/2026, migration
    `20261219090000_trois_habilitations`). Directeur, Responsable, Recruteur,
    Alternant et toute habilitation composée à l'écran sont ARCHIVÉES, pas
    supprimées : le journal les désigne (règle 8). Chaque utilisateur qui en
    portait une passe sur Business Manager, au journal (origine
    `MIGRATION`) ; les Founders gardent la leur, et un utilisateur SANS
    habilitation reste sans — la migration n'ouvre l'accès à personne.
    - **ADMIN CRM** (code `ADMIN_CRM`) porte TOUTES les permissions du
      catalogue, comme COSMIC FOUNDER — `tests/services/compte-createur.test.ts`
      le vérifie, livrée comme en base — mais N'EST PAS verrouillée : elle se
      modifie et s'attribue normalement, et N'EST PAS rattachée au Groupe
      d'office (on la rattache à la main). Elle ne compte pas parmi les
      « fondateurs actifs » (`refusDernierFondateur` lit `verrouillee`) et ne
      change pas ses propres sociétés. Partout où une règle réserve un droit
      au COSMIC FOUNDER par une PERMISSION (49, 53, 54, 55, 60, 76), Admin CRM
      l'a aussi ; Founder et Business Manager restent refusés. De même pour ce
      qui est réservé aux « deux Founders » (exports, règle 52 ; suppression
      définitive, règle 70 ; saisie financière, règle 57) : Admin CRM le porte.
      **« LOUIS SEUL »** (`refusSurAdminCrm`, `services/habilitations.ts`) :
      attribuer, modifier, dupliquer, archiver ou retirer Admin CRM, et
      désactiver, faire partir, anonymiser qui la porte ou corriger son
      adresse e-mail, c'est le COMPTE
      CRÉATEUR seul (règle 15) — pas un autre COSMIC FOUNDER, pas un Admin
      CRM. Un Admin CRM gère tous les autres utilisateurs et habilitations.
    - **LES PERMISSIONS RÉSERVÉES** (décision de Louis du 09/12/2026, qui
      ferme la faille : Admin CRM portant tout le catalogue, « on ne donne
      que ce qu'on a » le laissait recomposer un super-administrateur sous un
      autre nom). `PERMISSIONS_RESERVEES` (`src/lib/permissions.ts`) : la
      finance (voir, Direction, saisir, coûts, explorateur, rapprochement,
      synchronisation, paramètres financiers), les rémunérations et le
      variable (toutes, recrutement, missions, variable de tous, barèmes,
      validation), le journal (lecture, complet) et les traces d'accès,
      suppression définitive, exports (listes et droit d'accès RGPD), RGPD,
      Activer Claude, libérer les réservations, conseils de direction, et la
      main sur les droits — gérer les habilitations, les utilisateurs, « voir
      comme ». Seul le COMPTE CRÉATEUR compose, modifie (ajouter, retirer ou
      retailler), duplique ou attribue une habilitation qui en porte une
      (`refusPermissionsReservees`, `services/habilitations.ts`, appelée par
      `creerHabilitation`, `modifierHabilitation`, `dupliquerHabilitation` et
      `refusDAttribution` — invitation comme fiche). UNE EXCEPTION, pour
      qu'un Admin CRM gère toujours Founder et Business Manager : les
      habilitations LIVRÉES de code `FOUNDER` et `MANAGER` gardent leur SOCLE,
      les réservées qu'elles portent d'origine, lu dans le CODE
      (`habilitations-initiales.ts`, `reserveesHorsSocle`), jamais en base —
      un Admin CRM les attribue et les modifie dans ces limites ; sans code
      (toute habilitation composée à l'écran, copie comprise), pas de socle.
      Le refus nomme les cases et le créateur (manque
      `PERMISSIONS_RESERVEES`, nature REFUS) ; l'écran les grise et dit
      « réservée » (`casesReserveesPour`, `reserveeAuCreateur`). Elle
      s'AJOUTE à « on ne donne que ce qu'on a », qui tient toujours. Une
      nouvelle permission sensible — celle du MCP, le jour où elle existera —
      s'ajoute à la liste. `tests/services/permissions-reservees.test.ts` ;
      `npm run test:ecrans` (contrôle 64).
    - **COSMIC FOUNDER NE S'ATTRIBUE JAMAIS DEPUIS L'ÉCRAN**
      (`refusDAttribution`, API comprise) : seule la commande
      `creer-fondateur` le pose (règle 10).
    - **VOIE A, LE NOM D'AFFICHAGE** (`Habilitation.nomAffiche`,
      `src/lib/habilitations-affichage.ts`) : COSMIC FOUNDER se LIT
      « Founder » ; son nom en base, celui des messages et du journal, ne
      change pas (règle 14). Là où l'on attribue, l'écran montre « Founder —
      COSMIC FOUNDER » (`libelleDAttribution`). Le compte créateur porte
      « Founder ★ », info-bulle « Créateur du CRM », SEULEMENT pour qui a
      `GERER_UTILISATEURS` (`etoileVisible`) — liste des utilisateurs,
      organigramme, Mon profil, en-tête ; pour les autres, « Founder » sans
      étoile. `npm run test:ecrans` (contrôle 63).
    - **BUSINESS MANAGER** garde le code `MANAGER` (règle 14) : socle
      opérationnel du Manager, `VOIR_REMUNERATIONS_RECRUTEMENT`,
      `VOIR_REMUNERATIONS_MISSIONS`, `QUALITE_DECLARER` ; ni
      `FINANCE_VOIR_COUTS`, ni `VOIR_FINANCE`, ni `ACTIVER_CLAUDE`. Il ne
      voit donc le salaire d'un consultant que par une mission en cours ou à
      démarrer de son périmètre (règle 55).
    - **LES QUATRE ANCIENNES SERVENT ENCORE AUX TESTS** (`tests/profils-essai.ts`,
      lues par `contexteDuCode`) : ce sont elles qui éprouvent les portées
      `SOI` et `GROUPE` hors des Founders, sans rien livrer.
    - `npm run test:ecrans` prend un Business Manager SANS ÉQUIPE
      (`unBusinessManagerSansEquipe`) là où il prenait l'Alternant, et le
      Founder là où il prenait le Directeur. La liste par utilisateur, en
      lecture seule : `scripts/sql/lister-habilitations.sql`.

62. **Le CRM ne demande pas de se justifier** (décision de Louis du
    07/12/2026). Un motif n'est exigé que là où la loi l'impose ; partout
    ailleurs, le champ reste, FACULTATIF, et se journalise s'il est donné :
    « voir comme » (règle 15, sans aucun champ), rouvrir un point hebdo,
    déclarer une semaine « non concernée », rouvrir un bilan RH, décider d'une
    prime devenue non due, refuser un accord de démarrage, clore une
    réclamation sans action.
    - **TROIS MOTIFS RESTENT EXIGÉS, PAR LA LOI** : le motif de recours d'un
      CDD (article L1242-12 du Code du travail : sans lui, le CDD est
      requalifié en CDI) ; la prolongation de la conservation d'un candidat ou
      d'un contact (RGPD, articles 5.1.e et 5.2 : garder au-delà de la durée
      fixée se justifie et se documente) ; l'homonyme d'une personne opposée
      au démarchage (RGPD article 21, article L34-5 du CPCE : le motif prouve
      qu'on ne démarche pas quelqu'un qui a refusé).
    - **QUATRE MOTIFS SERVENT AUX STATISTIQUES ET RESTENT OBLIGATOIRES, EN UN
      CLIC** : une liste de choix, commentaire facultatif — besoin perdu ou
      abandonné, annulation et fin de mission, refus du client, « no go »
      d'entretien. Aucun texte libre n'y est exigé.
    - Une confirmation n'est pas une justification : retaper le nom avant un
      départ ou une anonymisation (gestes irréversibles) reste.

63. **Business first : ce qui manque devient un rappel, pas un mur** (lot S3
    du chantier « Simplification », décisions de Louis du 07/12/2026,
    `docs/PLAN-SIMPLIFICATION.md` ; permanent depuis le 10/12/2026, son
    interrupteur est retiré). Un manque marqué `rappel` (`src/lib/manques.ts`)
    laisse passer l'action ; seuls les manques BLOQUANTS (`manquesBloquants`)
    refusent. Les règles 33, 37, 41 et 45 se lisent avec cette exception.

    - **CE QUI RESTE BLOQUANT** : le contrat signé AU D+ seulement (rappel au
      RH+) ; l'autorisation de travail au RH+ et au D+ — vide, « À
      vérifier » ou « Non » (L5221-8) — (rappel avant) ; UN TITRE DE SÉJOUR
      N'EXIGE PLUS RIEN depuis le 19/12/2026 (décision de Louis, retours de
      Sophie) : ni date de validité, ni copie, ni alerte ; le « go » du dernier EC mené pour la Propal ; la
      vigilance d'un sous-traitant (règle 51) ; l'accord du n+1 en cas de
      conflit (règle 37), en un clic ; et tout REFUS (opposition, « no go »,
      fiche archivée). Le « go » d'EC1 d'un freelance, l'ordre de mission et
      le SIRET au D+ (Annuaire en un clic), le passage par RH+ d'un candidat
      qui sort simplement du vivier sont des RAPPELS.
    - **DES VALEURS PAR DÉFAUT, JAMAIS INVENTÉES** : un RDV « Réalisé » se
      conclut d'un clic, compte rendu facultatif, prochaine action
      « Relancer » sept jours ouvrés plus tard à 9 h (`echeanceParDefaut`,
      `business.ts`) ; la Propal prend le statut recherché du candidat ; le R+
      prend le tarif du besoin (`tarifDuBesoin`) et la disponibilité du
      candidat — sans tarif, le TJM reste exigé.
    - **« À COMPLÉTER » SE CALCULE** (`lireACompleter`,
      `services/a-completer.ts`, règle 20) : rien n'est stocké, une ligne
      disparaît quand le manque est levé. Il relit `manquesPourEtape` — le
      même catalogue que le blocage, jamais une seconde liste. Ma journée le
      montre replié, à qui porte la fiche.
    - **MA JOURNÉE, LE BUSINESS D'ABORD** (refondue le 10/12/2026, décision
      de Louis ; l'ancien agencement, son tri `classerAlertes` et
      l'interrupteur `JOURNEE_REFONDUE` sont retirés) : trois cartes
      business jamais repliées (RDV Flunter à confirmer, clients à rappeler,
      pipeline — RT à closer, besoins à staffer, RDV des sept jours, tâches
      dues), puis UNE section `<details>` fermée « Suivi & administration » qui montre
      ses compteurs (`famillesDuSuivi`) ; points hebdo à valider regroupés
      par personne (`regrouperPointsAValider`, `src/lib/journee-refondue.ts`,
      pur). Mêmes données, mêmes droits : elle range, elle n'élargit rien.
      Une nouvelle alerte de Ma journée reçoit sa place dans le business ou
      dans une famille de `FAMILLES_SUIVI`. Ni « D+ cette semaine » ni « Tes
      candidats qui démarrent » : l'annonce plein écran dit les démarrages
      (lot S2 ; l'interrupteur `JOURNEE_ESSENTIELLE` et ces deux blocs sont
      retirés le 10/12/2026).
      **SEULEMENT L'ACTIONNABLE** (décision de Louis du 14/12/2026) : « Ta
      priorité aujourd'hui » (état de charge, « N appels pour poser N RDV »,
      « Démarrer mes appels »), la carte « Objectifs · mois » et les comptes
      à travailler ont QUITTÉ l'écran — on ne les recalcule pas ailleurs.
      Affichage seulement : `lireMaJournee`, les objectifs et
      `lireComptesATravailler` (API) ne changent pas. **LA JAUGE DE CHARGE EST
      RETIRÉE** (23/12/2026, décision de Louis) : `chargeBusiness` et ses
      types, les trois seuils (`seuilBesoinsPause`, `seuilRdvTroisSemaines`,
      `seuilAppelsParJour`) et leurs exceptions par personne, l'agenda des
      trois semaines — `lireMaJournee` ne rend plus `charge`, `seuils`,
      `agenda`. Les colonnes dorment en base (migrations additives). Un nouveau bloc de
      Ma journée doit être une action à faire, pas un conseil.
      `npm run test:ecrans` (contrôles 12 et 74 : leur absence est vérifiée).
      **« À RECONTACTER »** (décision de Louis du 15/12/2026) : sous les trois
      cartes, jamais repliée, MES relances DATÉES convenues —
      `lireContactsARecontacter` (`services/prospection.ts`), seul calcul
      (règle 21). Il part de la sélection « À relancer » du Mode appel, « mes
      contacts » (`filtresARecontacter`), donc ses exclusions (opposés, ESN) et
      ses blocages (clients, réservés par un collègue — règle 54), et n'en
      garde (correctif du même jour) que les contacts à relance OUVERTE ET
      DATÉE — jamais un contact là par son seul statut — HORS RDV PRIS À
      VENIR (dernier P+ « pris » et daté dans le futur, `DERNIER_P_PLUS`,
      partagé avec l'aide à l'appel) : un RDV booké prime. Le bloc est un
      SOUS-ENSEMBLE du Mode appel « À relancer », que « Ouvrir « À relancer »
      dans le Mode appel » rouvre ; son total n'est pas celui du Mode appel.
      Chaque ligne : nom, compte, la date de relance (en retard en rouge),
      « Appeler » (le Mode appel sur ce contact) et « Voir la fiche ». Ordre :
      la plus ancienne relance d'abord ; `LIGNES_A_RECONTACTER_MAX` (8)
      lignes, « + N autres » dit le reste. Calculé à l'affichage (règle 20). `tests/services/a-recontacter.test.ts` ;
      `npm run test:ecrans` (contrôle 85).
    - **LE PARCOURS EXPRESS** (lot S4) :
      toute étape EN AVANT en un clic — EC1, EC2, Propal, RH+, depuis
      Sourcing comme d'un EC (`sautPermis`, `verifierPassage().sauts`, depuis
      le 19/12/2026 ; EC3 n'est plus proposé, `NIVEAUX_ENTRETIEN` 2, sa valeur
      reste lisible) ; un entretien ABSENT ne retient plus rien, un « no go »
      saisi reste un refus ; le D+ saute de même les entretiens avant l'EC1.
      Un saut vers le RH+ pose la Propal au passage (`preparerPassageOuSaut`).
      L'étape sautée se JOURNALISE (action `DECISION`, champ
      `etapesSautees`) — aucun entretien fictif : taux de « go » et délais ne
      lisent que les entretiens menés. L'entonnoir dit « dont N sautés » à
      l'EC1 (gardés dans la marche) et « N sautés » aux EC facultatifs.
    - **LE TABLEAU DE BORD UNIQUE** (lot S6 ; permanent depuis le lot E,
      l'interrupteur `TABLEAU_DE_BORD_UNIQUE` est retiré ; PAR PERSONNE depuis
      le 09/12/2026, décisions de Louis) : l'onglet se lit « Cockpit » depuis
      le 21/12/2026 (valeur `activite` et adresse inchangées, règle 14 ; le
      menu garde « Tableau de bord », règle 34), mêmes filtres (période, équipe, société) pour tout ce qu'il
      montre, et DEUX BLOCS de cartes, l'un sous l'autre, dans le style des
      objectifs (`JaugeRonde` : anneau, « 3 sur 5 », courbe, taux depuis
      l'étape précédente) : « Business » — P+, RDV, Besoins, CV envoyés, RT,
      R+, D+, ETP (`COLONNES_BUSINESS`), puis les autres objectifs fixés — et
      « Recrutement » — sourcés, entretiens faits, CV envoyés, RT, R+, D+
      (`lireJaugesRecrutement`, règle 21), pour qui porte `RECRUTEMENT_VOIR`
      (les trois habilitations livrées). Les deux ne comptent que les
      personnes du filtre : « Moi » = ce que J'AI fait. Une SEMAINE compare à
      son objectif (lot C : saisi, sinon proposé depuis le mois) et dit le
      reste à faire du mois. Aucun objectif de recrutement n'existe au
      catalogue : ses cartes n'ont pas d'anneau rempli. « MON ÉQUIPE »
      (`lireTableauEquipe`) : MOI EN TÊTE, racine de l'arbre marquée « moi »
      (21/12/2026), puis une ligne par personne sous moi — tout le monde
      pour une portée « groupe » (COSMIC FOUNDER, Founder ; règle 32 : les
      sociétés bornent toujours les chiffres) —, ses PROPRES
      chiffres face à SA PART d'objectif, et « Total · moi + mon équipe », la
      somme exacte des lignes, donc le total du périmètre ; absent sans n-1.
      **LA PROFONDEUR SE COMPTE SUR LES LIGNES AFFICHÉES** (`rangerMonEquipe`,
      `src/lib/mon-equipe.ts`, pur, correctif du 21/12/2026) : deux personnes
      de même responsable ont TOUJOURS la même profondeur — un ancêtre masqué
      (autre société, hors pilotage) ne décale personne. Les profondeurs de
      l'organigramme brut, ligne du lecteur retirée, nichaient des frères l'un
      sous l'autre. `tests/services/mon-equipe-hierarchie.test.ts`. Un clic ouvre la personne SEULE
      (`equipe=seul-<id>`, `PREFIXE_PERSONNE_SEULE`) ; le service refuse
      toute personne hors de la cascade, sauf portée « groupe ». En dessous :
      chiffres de l'équipe (`lireChiffres`),
      « no go » des entretiens menés par les personnes affichées, et la
      grille « Détail par semaine », DÉPLIÉE d'emblée (21/12/2026). Une case de « Mon équipe » sans objectif
      montre le chiffre seul, jamais un anneau vide. Les
      onglets Business et Recrutement sont SUPPRIMÉS (lot E) ; leur adresse
      ramène au tableau. `tests/services/tableau-de-bord-par-personne.test.ts` ;
      `npm run test:ecrans` (contrôle 54 : blocs selon la permission, « Mon
      équipe » limitée à la cascade, total = somme des lignes).
      **L'HABILLAGE DES JAUGES** (23/12/2026, `jauge-ronde.tsx`, purement
      visuel) : sans objectif, un anneau en pointillés et « pas d'objectif »,
      jamais un trait rempli ; au-delà de la cible, anneau vert, halo doré
      FIXE (`halo-dore`) et badge « +X » ; un badge de conversion « Y % »,
      ▲ / ▼ contre le taux que supposent les deux cibles
      (`tonDeLaConversion`, pur), neutre sans elles ; une barre prospects /
      clients pour P+ et RDV, jamais sur un objectif « prospects seulement »
      ni un stock. Les jetons `dore`, `dore-texte`, `dore-doux` (règle 1).
      Le bloc Recrutement garde sa phrase « Y % des … ». `npm run
      test:ecrans` (contrôle 133).
    - **LE POINT HEBDO PART TOUT SEUL** (lot S5, décision de Louis du
      07/12/2026) : `envoyerMonPoint`
      n'exige plus de texte, et Ma journée dit « prêt · à envoyer » avec
      « Envoyer » d'un clic (`envoyerMonPointTelQuel`, brouillon gardé). À
      l'ÉCHÉANCE, un point non envoyé part de lui-même avec ses chiffres
      calculés (`envoyerLesPointsEchus`, `points-hebdo.ts`) — troisième
      mécanisme de la règle 20 : écrit depuis une LECTURE (Ma journée, la page
      du point, l'état de l'équipe), idempotent par la base (mise à jour
      conditionnelle sur `A_REMPLIR`, unicité personne × semaine), origine
      `SYSTEME` (`contexteSysteme`, `contexte.ts`), même en « voir comme ».
      Il porte `envoiAutomatique` : le n+1 lit « envoyé automatiquement, non
      relu ». La personne peut encore le compléter jusqu'à la validation ; le
      compléter le rend « relu ». La validation du n+1 ne change pas
      (règle 36).
    - `tests/services/a-completer.test.ts` ; chaque ancien test de blocage
      tourne en « règle éteinte » (`enProduction`, `tests/outils.ts`).

64. **Une action principale par écran, en haut à droite, avec un verbe**
    (« Boutons qui sautent aux yeux », décision de Louis du 08/12/2026,
    maquettes : artifact privé « VECTIO CRM — Boutons qui sautent aux
    yeux »). `ActionPrincipale` (`primitives.tsx`) : bleu plein, taille `lg`,
    posée la DERNIÈRE dans les `actions` de `EnTetePage`. Le libellé commence
    par un verbe et dit le geste ATTENDU, jamais « Modifier », qui reste un
    bouton secondaire : prochaine étape d'un candidat (`#processus`, ou
    « Présenter à un client » — `#presenter`, 22/12/2026 — quand il n'y a pas
    d'étape à franchir), « Créer un besoin » chez un client (le choix, règle 100) et
    « Noter un appel » chez un prospect, « Positionner un candidat » sur un
    besoin actif (`#profils`), « Appeler » sur un contact (son numéro ; ni
    opposé, ni sans numéro). Les actions d'une fiche se voient, jamais dans un
    menu « … ». Un état vide dit quoi faire ET offre le gros bouton
    (`ActionEtatVide`, marqué `data-etat-vide-action`, jamais compté comme
    action principale). Quand il n'y a rien à faire — bonne nouvelle, écran
    réservé, formulaire juste au-dessus —, `rienAFaire` le dit dans le code ;
    `tests/architecture.test.ts` refuse un `<EtatVide>` sans l'un ni l'autre.
    Rien du menu de gauche n'a changé (règle 34).
    `npm run test:ecrans` (contrôle 45) : au plus une action principale par
    écran, jamais « Modifier », et le bouton d'un état vide ouvre un écran
    qui existe.

65. **L'administration se range, elle ne perd rien** (décision de Louis du
    08/12/2026, maquette : artifact privé « VECTIO CRM — Administration avant
    / après »). Les 33 tuiles (28, plus Animations au lot G, Sources des candidats le 09/12/2026, Origines des besoins, Indicateurs qualité, et Territoires le 19/12/2026) restent dans `TUILES_ADMINISTRATION`, mêmes
    adresses, mêmes conditions — ⌘K et le menu les lisent toujours à plat.
    Chacune porte une `section` (cinq, `SECTIONS_ADMINISTRATION`), et au
    besoin `avancee` (« Réglages avancés », replié) ou `dans` (lien
    secondaire d'une tuile hôte : Habilitations sous Utilisateurs, Dossier
    ISO sous Qualité, Erreurs sous Incidents — seule si l'hôte n'est pas
    visible). La page lit `organiserAdministration`, qui range sans filtrer
    une seconde fois. Une nouvelle tuile reçoit sa section. En tête, « À
    faire » (`services/a-faire-administration.ts`) : calculé à l'affichage
    (règle 20), seulement pour une tuile visible, en rappelant le service qui
    fait foi avec ses droits ; absent s'il n'y a rien. Synchronisations et
    À rapprocher ne se proposent qu'avec `CONNEXION_QONTO` ou
    `CONNEXION_PAYFIT` allumé ; leurs pages restent à leur adresse. Les
    charges sont la seule page Finance › Charges, tuile et lien de Finance.
    « Appels à l'IA » ne se propose qu'avec `GERER_UTILISATEURS`, la
    condition de `listerAppelsIa` : proposée à tous, elle menait un Founder
    à « introuvable ».
    `tests/administration-regroupement.test.ts` fige les 33 adresses et les
    tuiles de chaque habilitation ; `npm run test:ecrans` (contrôle 46) ouvre
    chacune des 30 pages pour qui y a droit.

66. **L'onglet « Alertes » rassemble ce qui attend un geste, et ne recalcule
    rien** (lot D, décisions de Louis du 08/12/2026). `lireAlertesDuTableau`
    (`services/alertes-tableau.ts`) relit les services qui font foi —
    `lireAlertes`, `lireActionsDocumentsDuPerimetre`, `listerDossiersRh`,
    `listerRendezVousAConclure`, `listerClientsSansNouvelles`,
    `lireRelancesQualite` — dans le périmètre sans accès partagés ; il ne
    stocke rien (règle 20). Chaque alerte a son bouton (un verbe, un écran qui
    existe : `npm run test:ecrans`, contrôle 47). Un contrat ne compte que
    DÉPOSÉ, jamais un brouillon généré. L'onglet remplace l'onglet Qualité
    (`?onglet=qualite` y ramène) : les indicateurs ISO 9001 en sont une
    section, lue avec `voitLesIndicateursQualite` (`QUALITE_PILOTER` ou
    `VOIR_INDICATEURS_QUALITE`, les deux Founders) — une LECTURE : registre,
    réglages, dossier ISO et jugement des objectifs restent à
    `QUALITE_PILOTER`. Une nouvelle alerte s'ajoute à une famille de
    `FAMILLES_ALERTES`, avec son bouton.

67. **Le statut d'une personne se change d'un clic, et nomme son étape de
    signature** (lot E, décisions de Louis du 08/12/2026). `STATUTS_PERSONNE`
    (`referentiels.ts`) — Salarié CDI, Salarié CDD, Freelance, Porté,
    Externe, À préciser — se pose par `changerStatutPersonne`
    (`services/candidats.ts`, droit sur la fiche, journalisé) depuis
    l'en-tête des fiches candidat et consultant. `EXTERNE` (sous-traitant)
    est payé au TJM : vigilance comme un freelance (règles 35 et 51). Le
    LIBELLÉ de l'étape `RH_PLUS` suit le contrat visé
    (`libelleEtapeRecrutement` : « RH+ (CDI / CDD) », « Signé freelance »,
    « Signé portage », « Signé sous-traitance ») ; la valeur ne change pas
    (règle 14). Une information de compte se modifie SUR PLACE
    (`ChampSurPlace`, `src/components/ui/champ-sur-place.tsx`) par
    `modifierChampCompte`, qui repasse par `modifierCompte` : un nouveau
    champ modifiable sur place s'ajoute à `CHAMPS_COMPTE_SUR_PLACE`, jamais
    par un second chemin d'écriture.
    **DANS LES LISTES AUSSI** (décision de Louis du 10/12/2026) : dans
    Comptes & contacts et une liste de prospection, téléphone, mobile, email,
    poste et information d'un contact se modifient DANS LA CASE
    (`CelluleSurPlace`, `src/components/ui/cellule-sur-place.tsx`) par
    `modifierChampContact` (`services/contacts.ts`) : un seul champ écrit,
    `CHAMPS_CONTACT_SUR_PLACE` (`validations.ts`), même droit et même journal
    que la fiche, email dédoublonné, numéro lisible exigé (`cleTelephone`).
    Le nom reste un lien vers la fiche ; aucune case ne s'ouvre en « voir
    comme », sur une fiche archivée ni sans le droit de modifier. Entrée
    enregistre, Échap annule. `npm run test:ecrans` (contrôle 67). La suite
    proposée est l'audit de `docs/PLAN-SIMPLIFICATION.md`, section 7.
    **ET PARTOUT OÙ L'AUDIT L'A DEMANDÉ** (lot « Moins de clics », décision
    de Louis du 10/12/2026, lignes 1 à 10 de l'audit) : fiche contact
    (LinkedIn, département, séniorité), carte du mode appel (poste, numéros,
    email, « Interlocuteur chez … », `creerInterlocuteur`), fiche candidat
    (`modifierChampCandidat` : poste, disponibilité, localisation,
    prétention en euros — refusée à qui ne la voit pas, règle 55), liste des
    candidats (statut sans « Consultant », disponibilité, « Noter »), fiche
    besoin (`modifierChampBesoin` : TJM, démarrage, durée, compétences ;
    besoin clos en lecture seule), liste des comptes (statut, type, secteur,
    `modifierChampCompte`) ; « Relancer » en un clic (`relancerContact`,
    J+7 ouvrés 9 h, jamais doublée) ; cocher des contacts puis « Ajouter à
    une liste » (`ajouterContactsAListe`, chaque écarté NOMMÉ). Un écran
    décide quelles cases s'ouvrent par `fichesModifiables`
    (`services/perimetre.ts`), la décision même du service — jamais un
    `peut(…)` recopié. JAMAIS sur place : l'opposition, le porteur, un statut
    calculé (besoin, « Consultant », situation). `npm run test:ecrans`
    (contrôle 68).
    **LIGNES 11 À 15** (même décision) : « Reconduire le mois précédent »
    sur les objectifs (`reconduireObjectifsMoisPrecedent` : jamais un mois
    passé, jamais un mois déjà fixé, `refusFixation` par personne) ; fiche
    mission — démarrages, fin prévue, lieu, télétravail (`Mission.teletravail`,
    migration additive) — par `modifierChampMission`, qui repasse par
    `modifierMission` (jamais le statut, le consultant, le TJM ni le coût) ;
    retirer ou déplacer plusieurs contacts d'une liste (`sortirContactsDeListe`,
    seule l'opposition refuse l'entrée dans la liste visée, écartés NOMMÉS) ;
    « Inviter comme… » un collègue (`inviterCommeCollegue`, qui passe par
    `inviterUtilisateur` : règle 61 intacte) ; « Pièce » sur la liste des
    consultants (dépôt ordinaire, envoyé dès le choix). `npm run test:ecrans`
    (contrôle 69).

68. **Une erreur nomme son champ, l'entoure de rouge, et la page défile
    jusqu'à lui** (correctif du 08/12/2026, bug de recette du dossier de
    compétences). `echecValidation` rend un message qui NOMME les champs
    (`messageDeValidation`, libellés de `src/lib/libelles-champs.ts`, chemins
    de liste compris : « Formation 2 › Année ») — un écran qui n'affiche que
    le message, et l'API, disent donc quoi corriger. `ChampFormulaire`
    entoure de rouge son champ en erreur sans rien demander à l'appelant et
    pose `DefilerVersErreur` : le PREMIER champ en erreur de la page défile
    et prend le focus ; sans champ marqué, c'est le bandeau
    (`AlerteFormulaire`) qui défile. Un écran qui appelle un service hors
    d'un formulaire ramène lui-même `erreurs` à ses champs (exemple :
    `erreursParZone`, éditeur du dossier de compétences). **Ce qu'un écran
    PROPOSE doit passer sa propre validation** : un brouillon (lecture du CV
    ou Claude) est ramené aux limites AVANT l'écran (`ajusterAuxLimites`,
    `LIMITES_DOSSIER`), chaque coupe dite dans « À vérifier ».

69. **Une animation se choisit dans l'administration, se montre à qui a fait
    le geste, et ne gêne jamais une saisie** (lot G, décision de Louis du
    08/12/2026). Administration ›
    Animations (`GERER_ANIMATIONS`, les deux Founders) : une image, un GIF ou
    une courte vidéo MP4 (5 Mo au plus, poids affiché, aperçu avant
    d'enregistrer) par événement — RT, R+, RH+ (contrat signé), ouverture de
    compte (`EVENEMENTS_ANIMATION_PROPOSES`). **LE D+ ET LE PALIER NE SE
    CÉLÈBRENT PLUS** (décision de Louis du 08/12/2026) : leurs valeurs
    restent (règle 14), mais on n'y dépose plus ni média ni son
    (`EVENEMENTS_ANIMATION_RETIRES`, refusé par le service). **UNE ANIMATION PAR
    ÉVÉNEMENT, AVEC UN TITRE** (lot I) : « Nouvelle animation » choisit un
    événement LIBRE ; `deposerAnimation` refuse s'il en a déjà une —
    « Supprimer » (confirmé) la retire d'abord. Le média est en base (`animations`), contrôlé
    par `verifierMediaAnimation` (`src/lib/animations.ts` : taille,
    extension, signature, programme déguisé) ; « Supprimer » la RETIRE
    (`retireLe`), au journal (objet `ANIMATION`) : elle ne s'affiche plus,
    rien ne se supprime en base. `lireAnimationsActives` (sans contenu) alimente le gabarit ;
    `/animations/[id]` sert le média à qui est connecté (un retiré, à qui
    gère seulement).
    - **À L'AUTEUR SEUL** (`celebrer`, `CelebrationGeste`,
      `PRESENTATION_CELEBRATION`) : RT sobre dans le coin ; RH+ au centre sur
      un voile léger, dans le coin si une saisie est en cours. Aucune
      célébration au D+. Sans média réglé, rien ne s'affiche.
    - Un clic ou Échap ferme ; aucun focus volé ni rafraîchissement ;
      « réduire les animations » masque ce qui bouge (`animation-media-anime`) ;
      une vidéo est muette.
    - **LOT K : LE R+ ET L'OUVERTURE SONT DES CÉLÉBRATIONS D'ÉQUIPE**
      (décisions de Louis du 08/12/2026). Le R+ est DIFFUSÉ (règle 30), et
      le PREMIER R+ d'un client se montre en ouverture de compte (règle 29,
      `ouvertureDuRPlus` : carte, média et son d'« Ouverture de compte ») : `changerEtapePositionnement` met `{ positionnementId }` sur
      le bus APRÈS le commit, au seul passage en R+ ; `/api/annonces` relit
      `lireAnnonceRPlus` (`services/annonces-rplus.ts`) pour chaque écran —
      même règle de destinataires que l'ouverture (`recoitLOuverture`), le
      candidat seulement à qui voit le besoin, le TJM à qui voit les chiffres
      de la mission (règles 17, 19, 55). Un seul flux par écran
      (`FluxAnnonces`), qui relaie en événements de fenêtre. Les compteurs
      « R+ du mois » et « comptes ouverts cette année » viennent
      d'`indicateurs.ts` (règle 21), sur toute la société.
    - **UNE CÉLÉBRATION RESTE JUSQU'AU CLIC, ET ELLES PASSENT UNE PAR UNE**
      (décision de Louis du 08/12/2026, qui remplace la fermeture seule) :
      R+, ouverture et célébrations d'un geste passent par UNE file
      (`Celebrations`, `celebrations.tsx` ; règles pures dans
      `src/lib/file-celebrations.ts`), dans l'ordre d'arrivée, avec « 1 / 3 »
      sur la carte (`RangFile`). Un clic (croix ou n'importe où) ou Échap
      ferme CELLE qui est affichée (`fermer(etat, id)` : le clic sur la croix
      remonte au voile), la suivante paraît avec ses effets. Les effets
      jouent puis s'arrêtent ; la carte reste ; aucune barre de durée, aucun
      délai. Bandeau pendant une saisie, jugé à l'AFFICHAGE : Échap ne le
      ferme pas, rien ne prend le focus. Onglet caché : la file attend
      (`teteAAfficher`). Après une veille, `/api/annonces` rejoue les R+
      depuis le curseur « t:<ms> » (`Last-Event-ID`, posé par un événement
      `curseur` à chaque connexion ; `rPlusDepuisLe`) ; la file écarte ce
      qui est déjà venu. **UNE REPRISE NE SE REJOUE PAS** (19/12/2026) : seul
      un R+ daté le jour où il s'écrit (`etapeLe` et `modifieLe` le même
      jour) est rattrapé — un R+ saisi après coup (placement éclair, règle 91)
      n'a jamais été annoncé et ne l'est pas au réveil. Une ouverture consignée au D+ n'est jamais envoyée.
      `tests/file-celebrations.test.ts`, `npm run test:ecrans` (contrôle 51).
    - **LE DÉCOR « SALLE DE MARCHÉ »** (`decor-marche.tsx`) : billets, pièces,
      confettis en CSS, feux d'artifice en canvas, jetons `nuit`, `or`,
      `billet`… dans `globals.css`. « Réduire les animations » retire pluie,
      tremblement et feux ; la carte reste. Saisie en cours : bandeau doré.
    - **LE SON EST COUPÉ PAR DÉFAUT** : un MP3 de 5 secondes au plus par
      événement (`sons_animations`, `deposerSon`, durée MESURÉE sur les trames
      par `verifierSonAnimation`, `src/lib/sons.ts`), servi par
      `/animations/son/[id]`, joué seulement chez qui a coché « Jouer le son
      des célébrations » (`Utilisateur.sonAnimations`, Mon profil).
      `npm run test:ecrans` (contrôle 50).

70. **Supprimer définitivement, c'est cacher pour toujours, jamais
    effacer une ligne** (lot J, décision de Louis du 08/12/2026,
    `services/suppression.ts`). Permission `SUPPRIMER_DEFINITIVEMENT` (les
    deux Founders, jamais le Business Manager — `tests/services/suppression.test.ts`),
    plus le droit de modifier la fiche ; jamais en « voir comme » ; hors du
    catalogue d'API.

    - **SEULEMENT CE QUI EST ARCHIVÉ OU RETIRÉ**, et JAMAIS ce dont un
      élément actif se sert : `apercuSuppression` rend ce qui part, ce qui
      reste et ce qui bloque, chaque blocage avec son lien ; le bouton
      (`SuppressionDeLaFiche`) vit dans le bandeau « Fiche archivée ».
    - **LA LIGNE RESTE, CACHÉE** : `supprimeLe` (quinze tables).
      `filtreArchives` l'écarte dans les TROIS vues, les lectures de fiche
      rendent « introuvable », `changerArchivage` refuse de la restaurer, le
      dédoublonnage l'ignore. `ACTIF` ne la regarde PAS : les indicateurs et
      les chiffres passés ne bougent pas. Une nouvelle liste passe par
      `filtreArchives` ; une nouvelle lecture de fiche ajoute `supprimeLe:
      null`. Les objets qui ne se suppriment pas (habilitations) lisent
      `filtreArchivesSansSuppression`.
    - **CE QUI PART VRAIMENT** : les fichiers que le CRM a lus ou produits
      (CV, dossier de compétences, profil LinkedIn, documents générés),
      effacés AVANT la base ; l'identité d'un candidat du vivier et d'un
      contact, par l'anonymisation ordinaire sous cette permission (règle
      16) ; le média d'une animation. Un consultant n'est pas anonymisé. Les
      pièces légales restent dans le stockage, cachées. Le SIREN, le SIRET
      d'un compte, le type et le code d'un modèle sont libérés.
    - Une ligne `SUPPRESSION` au journal (`journaliserSuppressionDefinitive`),
      sans le nom d'une personne anonymisée. La liste de ce qui se supprime
      et de ce qui ne se supprime pas, avec la raison, est dans
      `docs/DECISIONS.md` (lot J).
    - **LES LISTES NE MONTRENT QUE L'ACTIF** : le menu « Archives » des
      barres de filtres est remplacé par `LienVoirArchives` (« Voir les
      archivés (n) »), qui compte avec les mêmes critères.
    - `npm run test:ecrans` (contrôle 49) l'éprouve dans les deux sens.

71. **Créer un candidat, c'est le sourcing éclair** (décision de Louis du
    09/12/2026). « + Nouveau candidat » — action principale de la page
    Candidats, PREMIÈRE action de la bulle sur toutes les pages, fiche besoin
    (« Nouveau candidat » sous « Positionner un candidat »), bloc Recrutement
    du tableau de bord, ⌘K — ouvre `/candidats/sourcing` : glisser un CV,
    coller un lien LinkedIn, ou taper nom / téléphone / email ; le CRM dit
    d'abord si la personne existe (dédoublonnage du lot 4), puis on crée.
    `/candidats/nouveau` REDIRIGE (`REDIRECTIONS`) : le formulaire seul ne
    sert plus qu'à MODIFIER une fiche. Rien n'est perdu : l'issue « FICHE »
    de `sourcerCandidat` crée sans échange ni « dernier contact » (une
    candidature reçue, une cooptation), et le parcours lu dans le CV
    (`proposerExperiences`, `preparerExperiencesDuNouveauCandidat`) naît
    avec la fiche, comme avant. Le reste se complète sur la fiche.
    **Depuis un besoin** (`?besoin=<id>`, relu par `lireBesoin` dans le
    périmètre et encore actif, sinon ignoré sans rien en dire), le candidat
    créé OU retrouvé est proposé au positionnement (`PositionnerSurLeBesoin`,
    service ordinaire `positionnerCandidat` ; un manque se lève sur la fiche
    du besoin, règle 41). Un nouveau lien de création d'un candidat pointe
    vers `/candidats/sourcing`, jamais ailleurs. `tests/services/sourcing.test.ts` ;
    `npm run test:ecrans` (contrôle 55).
    **UN PAQUET DE CV, PAR LA MÊME PORTE** (18/12/2026, `/import/cv`, ouvert
    depuis la page d'import, `services/import-cv.ts`, `RECRUTEMENT_IMPORTER`
    par `exigerPermission`, jamais en « voir comme ») : société, source et
    « Sourcé par » choisis une fois ; l'écran envoie des LOTS (`CV_PAR_LOT`,
    12 Mo) et cumule le bilan. Chaque CV, seul : lecture du sourcing,
    dédoublonnage du lot 4 (email, téléphone, profil) ; une fiche NOUVELLE
    naît par `sourcerCandidat` (issue « FICHE ») ; une fiche CONNUE reçoit le
    CV seulement si elle n'en a pas, et ses champs VIDES (règle 5), dans une
    transaction, le fichier retiré si elle échoue (règle 37). Un échec est
    NOMMÉ et le lot continue. L'opposition n'est qu'un avertissement
    (règle 23). Écran et service À PART : un petit lot les retire.
    **IMPORT ROBUSTE** (18/12/2026, ré-import des ~436 CV de Louis) :
    - **LE NOM VIENT DU NOM DU FICHIER, EN PREMIER** (convention « NOM(S)
      Prénom.ext », `nomDuFichier`, `src/lib/cv/nom-du-fichier.ts`, pur, sans
      IA ni réseau) : un mot en MAJUSCULES est le nom ; sinon, si le texte a
      lu les mêmes mots, son découpage ; sinon le dernier mot est le prénom.
      Mots parasites retirés (« CV », « 2024 », « (1) ») ; un intitulé de
      poste (`PAS_UN_NOM`) n'est pas un nom. Le texte du CV n'est qu'un secours.
    - **RIEN NE COÛTE LE CV** : un CV illisible (scanné, protégé) crée la fiche
      du nom du fichier, CV attaché, champs du texte vides ; un faux « .pdf »
      repasse `verifierFichierDocument` sous l'extension de sa SIGNATURE (le
      contrôle du contenu n'est jamais contourné) ; un email lu invalide est
      ignoré ; un autre champ refusé fait recréer avec le nom et l'email seuls.
    - **ZÉRO DOUBLON** : une fiche est retrouvée par le CV qu'elle PORTE —
      même empreinte (`Document.empreinteContenu`, SHA-256, posée par
      `ecrireDocument`, vidée avec le fichier ; migration additive
      `20261231380000_empreinte_document`) ou même nom de fichier (NFC ou NFD)
      — en plus des clés du lot 4, toute la base, visibilité jugée ensuite
      (règle 17). Plusieurs fiches désignées : rien n'est touché, à trancher.
      Ré-importer un paquet ne crée rien.
    - **LE NOM FAUX D'UN PREMIER IMPORT SE RÉPARE** — seule exception à la
      règle 5 : une fiche retrouvée PAR SON FICHIER dont le nom ne partage
      AUCUN mot avec celui du fichier (`nomsConcordent`) et sans modification
      de « prénom » ou « nom » au journal prend le nom du fichier, journalisé
      (`nomCorrige`, section « Noms corrigés » du bilan).
    `tests/services/import-cv.test.ts`, `tests/nom-du-fichier.test.ts` ;
    `npm run test:ecrans` (contrôles 98 et 101).

72. **Qui a sourcé, d'où vient le candidat** (décision de Louis du
    09/12/2026, `services/sources-candidat.ts`). Aucune prime de sourcing :
    le variable ne change pas.

    - **« SOURCÉ PAR » N'EST PAS LE PORTEUR** (`Candidat.sourceParId`) : posé
      par qui CRÉE la fiche — sourcing éclair, import (qui importe, même si
      la colonne « responsable » désigne un autre porteur), formulaire,
      API —, il ne change que par `GERER_SOURCING` (les deux Founders),
      jamais en « voir comme ». Absent d'une modification = inchangé. Le
      porteur (`proprietaireId`) suit le candidat et ne bouge pas pour
      autant. Au départ d'un collaborateur, « Sourcé par » reste : c'est un
      fait (`REFERENCES_A_UN_UTILISATEUR`). La migration
      `recrutement_source_par` l'a rempli avec le porteur d'alors, une ligne
      `MIGRATION` au journal par fiche (« repris »).
    - **LA SOURCE EST L'OUTIL** (table `sources_candidat`, Administration ›
      Sources des candidats, `GERER_SOURCING`, journalisée, objet
      `SOURCE_CANDIDAT`) : LinkedIn, Malt, Collective, HelloWork, APEC,
      Indeed, Welcome to the Jungle, Free-Work, Candidature spontanée,
      Cooptation, Réseau personnel, Salon / école, Vivier interne, Autre. Le
      `code` ne change jamais (règle 14) ; on renomme, on ordonne, on
      archive — rien ne se supprime. « Job board » (`JOBBOARD`) est ARCHIVÉ :
      les fiches le gardent, à reclasser à la main ; IMPORT_EXCEL et
      SAISIE_MANUELLE sont techniques et ne se choisissent pas.
      `SOURCES_CANDIDAT` (`referentiels.ts`) n'est plus que le catalogue des
      libellés connus du code ; un libellé se lit par `libelleDeSource`.
    - **UNE SEULE VÉRIFICATION** : `preparerSourceEtSourcePar` — création,
      modification, sourcing éclair. Une source active (ou l'actuelle,
      inchangée) ; la COOPTATION (`coopteParUtilisateurId`,
      `coopteParCandidatId` — un CONSULTANT —, `coopteParNom`, un seul des
      trois) n'existe qu'avec la source « Cooptation » et se vide sinon. Le
      nom libre d'un coopteur est un TIERS : vidé à l'anonymisation (règle
      16), rendu par l'export RGPD.
    - **LE SOURCING ÉCLAIR** choisit la source en PUCES, d'un clic
      (`ChoixSource`, `src/components/candidats/choix-source.tsx`, aussi
      dans le formulaire) ; un lien LinkedIn ou Malt collé la pré-remplit
      (`sourceDuLien`). L'import lit l'outil (« Malt », « WTTJ »…).
    - **LES CHIFFRES** : « Sourcés » compte par « Sourcé par », RT, R+ et D+
      par qui suit le candidat (règle 21) ; « Par source » regroupe les
      mêmes faits par outil.
    - `tests/services/sources-candidat.test.ts` ; `npm run test:ecrans`
      (contrôle 56 : filtre « Sourcé par » dans les deux sens, puces sans
      « Job board », administration aux Founders seuls, total « Par source »
      = carte « Candidats sourcés »).
    - **LE BLOC RECRUTEMENT PARLE DU CANDIDAT** (09/12/2026, règle 73) :
      « Candidats en RT », « Candidats R+ » et « RH+ » — le RH+ (la
      signature, `rhPlusLe`, étape `RH_PLUS`) remplace le D+, qui reste au
      Business.

73. **Un tableau de bord propre : le détail dans un tiroir, « Mon équipe »
    sans défilement** (décision de Louis du 09/12/2026).

    - **PLUS DE « NOUVEAU CANDIDAT » SUR LE TABLEAU DE BORD** : il reste sur
      la page Candidats et dans la bulle (règle 71).
    - **DEUX VOCABULAIRES** : le bloc Business garde RT, R+, D+ ; le bloc
      Recrutement, « Mon équipe » (vue Recrutement) et « Par source » disent
      « Candidats en RT », « Candidats R+ », « RH+ »
      (`LIBELLES_RECRUTEMENT`, `COLONNES_RECRUTEMENT`, `COLONNES_PAR_SOURCE`).
      Le RH+ compte les candidats à l'étape RH+ dont `rhPlusLe` tombe dans
      la période, attribués à qui suit le candidat (`lireEvenementsRecrutement`).
      Un candidat ramené avant le RH+ n'est plus compté.
    - **HORS PILOTAGE COMMERCIAL, ET LA SOCIÉTÉ CHOISIE** (11/12/2026) : un
      profil non commercial (`Utilisateur.horsPilotageCommercial`, libellé
      `profilNonCommercial` — CFO, CTO), coché par `changerHorsPilotage`
      (`GERER_UTILISATEURS`, journalisé, jamais en « voir comme », sans
      toucher au poste ni à l'habilitation), n'a ni ligne dans « Mon équipe »,
      ni place dans son total, ni objectif commercial (`refusFixation`, même
      pour un Founder). Il reste dans la pyramide : TRANSPARENT pour le
      pilotage (`n1SansHorsPilotage`, `src/lib/hors-pilotage.ts`), ses
      rattachés remontent à son responsable ; ses cartes « Moi » restent. La
      société choisie (Mistral, Consulting) restreint la LISTE de « Mon
      équipe » à ses membres (`utilisateurs_societes`) — une personne
      rattachée au GROUPE (`estRattacheAuGroupe`, un Founder) apparaît sous
      CHAQUE société ; le Groupe garde toute la pyramide. Les chiffres et le
      cloisonnement ne changent pas.
    - **« MON ÉQUIPE » : une bascule Business | Recrutement**
      (`src/app/tableau-de-bord/mon-equipe.tsx`), une ligne par personne,
      sept chiffres au plus (`COLONNES_EQUIPE_BUSINESS` : sans les ETP, qui
      restent sur leur carte), « Total · moi + mon équipe » en bas, aucun défilement de
      côté (`table-fixed`).
    - **LE DÉTAIL S'OUVRE DANS UN TIROIR** (`TiroirDetail`,
      `src/components/pilotage/tiroir-detail.tsx`) : un `<dialog>` natif
      ouvert par `showModal`, donc dans la couche supérieure — ni
      `createPortal` ni `top-full` (règle 28) —, collé à droite, sans faire
      défiler la page. Croix, Échap ou clic à côté le ferment. Carte, case
      de « Mon équipe » et case de la grille « Détail par semaine » l'ouvrent ;
      plus aucun bloc « Détail de la case » en bas de page.
    - **LE DÉTAIL COMPTE CE QUE LA CASE AFFICHE** (règle 21) :
      `lireDetailTableau` (`services/tableau-de-bord.ts`) passe par la MÊME
      résolution que le tableau (`resoudreVue` : mêmes personnes, même
      période, même portée), puis relit `lireDetailIndicateur` (Business) ou
      `lireEvenementsRecrutement` (Recrutement). Une personne hors du
      tableau est refusée. **La case de la grille « Détail par semaine »
      (`lireCaseTableauDeBord`) juge QUI s'ouvre par la même règle**
      (`quiJePeuxRegarder`, correctif du 22/12/2026) : ma cascade, et tout
      le monde actif en portée « groupe » — un Founder ouvre la case d'une
      personne d'un autre arbre qu'il voit ; un désactivé et, sans portée
      groupe, une personne hors de la cascade restent refusés
      (`tests/services/detail-portee-groupe.test.ts`). Un candidat que l'on ne voit pas (`filtreVivier`)
      est compté SANS nom ni lien ; un besoin que l'on ne voit pas
      (`filtreBesoins`) n'est pas nommé. 200 lignes au plus, le total dit le
      reste. Le bouton « Ouvrir le point hebdo » vise la personne et la
      dernière semaine écoulée de la période, s'il existe un point.
    - `tests/services/detail-tableau-de-bord.test.ts` ; `npm run test:ecrans`
      (contrôle 57).

74. **Le mode appel, simple comme un fichier Excel** (décision de Louis du
    09/12/2026, qui complète la règle 58).

    - **TROIS FILTRES VISIBLES** : « Liste », « À appeler » (Aujourd'hui /
      À relancer / Tous, `STATUTS_SELECTION_PROSPECTION`) et la recherche
      libre (nom, poste, MÉTIER — le département —, ville, entreprise et son
      SECTEUR). Le reste — portée, métier, secteur, entreprise, localisation,
      séniorité, comptes, « Suivis par », filtres enregistrés, listes,
      export — est dans « Plus de filtres », replié, qui dit combien de
      critères il cache (`filtresCachesActifs`). Les anciennes valeurs
      (`A_APPELER`, `A_RAPPELER`, `A_APPELER_ET_RAPPELER`) se RELISENT
      (`STATUTS_SELECTION_ANCIENS`), jamais proposées : un filtre enregistré
      avant s'ouvre sur son bouton (règle 14).
    - **« AUJOURD'HUI »** = une relance arrivée à terme (retard compris), ou
      un jamais appelé (« À contacter » sans relance future) ; **« À
      RELANCER »** = une relance prévue à n'importe quelle date, ou « ne
      répond pas » / « contacté » sans suite. `EN_DISCUSSION` n'y était pas
      (15/12/2026) ; il est RETIRÉ le 18/12/2026 et ses contacts sont devenus
      « Contacté » : ils entrent donc dans « À relancer » comme tout contacté
      sans suite. `clauseStatut`
      (`services/prospection.ts`, `STATUTS_DEJA_ESSAYE`), seule définition.
    - **L'ORDRE D'APPEL EST À PLAT** (`ordreDAppel`) : relances du jour,
      puis jamais appelés, puis les autres, quelle que soit l'entreprise ;
      « Clients d'abord » ne départage qu'à rang égal. Les comptes regroupés
      (`comptes`) restent pour l'export et l'intelligence de compte.
    - **UN ÉCRAN EN DEUX PARTIES** qui ne défile pas : à gauche LA LISTE
      (`ListeAppel`, `decrireLignesAppel` dans `services/liste-appel.ts` :
      nom, poste, entreprise, téléphone, dernier résultat, tentatives,
      relance ; 500 lignes au plus, dit), seule à défiler ; à droite la
      carte. Les appelés DU JOUR (depuis minuit, pas depuis le début de la
      session) restent en fin de liste, grisés avec leur résultat.
    - **UN CLIC ENREGISTRE ET PASSE AU SUIVANT** (`CarteAppel`) : répondeur,
      ne répond pas, pas intéressé, rappeler (date proposée si vide) ; RDV
      demande ses champs. Touches 1 à 5, S (suivant sans appeler),
      ↑ ↓ (ligne précédente / suivante), jamais dans un champ. La NOTE
      RAPIDE est le compte rendu de l'appel ; la date de relance vaut pour
      tout résultat sauf « Pas intéressé ».
    - **CE QUI ÉTAIT CASSÉ** (à ne pas réintroduire) : la recherche gardait
      son texte quand l'adresse changeait, et son délai réappliquait les
      anciens critères ; un filtre enregistré « Mes contacts » figeait
      l'identifiant de son auteur (il s'enregistre `moi`,
      `enregistrerFiltreProspection`) ; une liste disparue filtrait en
      silence (la page l'ignore) ; une liste + le statut par défaut cachait
      ses membres déjà appelés.
    - **« TOUS » PAR DÉFAUT, ET CE QUI EST CACHÉ SE DIT** (09/12/2026) :
      le menu et la bulle ouvrent `/prospection/appel`, sans `porteur=moi`,
      et `FILTRES_PAR_DEFAUT.statut` vaut `TOUS` (Ma journée garde
      « Aujourd'hui · mes contacts », `filtresProspectionDuJour`). La
      colonne « Relance » ne porte que la date d'une relance prévue, vide
      sinon. Sous les filtres, `decrireNonAffiches` (`services/prospection.ts`,
      pur) dit combien ne sont pas affichés et pourquoi — sans téléphone
      (lien vers Comptes & contacts `?telephone=sans`), clients, réservés
      par qui, collègues, opposés, ESN, hors du filtre. Avec
      `VOIR_CONTACTS_RESERVES` (les deux Founders), un contact réservé reste
      dans la liste, badge « Réservé · nom » (`Selection.reservesPar`) ; un
      client reste derrière « Comptes : clients » pour tous.
    - **« DÉJÀ CONTACTÉ » SUR LA LIGNE** (décision de Louis du 16/12/2026) :
      un prospect revenu au pool — réservé à personne — qui a déjà eu un VRAI
      échange porte, sous son nom, « Déjà contacté par <prénom nom> · dernier
      échange le JJ/MM » (`LigneAppel.dejaContacte`, `decrireLignesAppel`).
      « Vrai échange » est celui de la réservation (`natureDeLEchange`) et
      « réservé » sa lecture (`reservationsDesContacts`) : rien n'est jugé une
      seconde fois. Rien pour un jamais-contacté ni pour un réservé ; le
      panneau « Avant le numéro » ne change pas.
    - `tests/services/mode-appel-simple.test.ts`,
      `tests/services/mode-appel-suivant.test.ts` ; `npm run test:ecrans`
      (contrôles 13, 58, 59 et 89).

75. **Un document généré a toujours un signataire, et ne parle jamais de
    mise à disposition** (décisions de Louis du 09/12/2026,
    `docs/GUIDE_DOCUMENTS.md`).

    - **QUI SIGNE SE LIT, IL NE SE SAISIT PAS** (`src/lib/signataires.ts`,
      pur ; `services/signataires.ts`) : contrats, avenants et la clause
      « représenté par … » de la PTF → le REPRÉSENTANT LÉGAL de la société
      (coordonnées légales, règle 51) ; PTF et ordre de mission → le manager
      du BM en charge (premier ascendant actif) ; entretiens → le manager du
      consultant. Dans les deux derniers cas, son DÉLÉGATAIRE s'il en a un
      (`Utilisateur.delegationSignatureAId`, `deleguerSignature`, droit de
      gérer l'organigramme, journalisé) — un N-1 DIRECT et actif, sinon la
      délégation tombe d'elle-même. Sans manager : le représentant légal
      (`signataireDuDocument`) ; sans lui non plus, la génération est
      REFUSÉE (`SANS_SIGNATAIRE`). Un BM ne signe que par délégation. Tout se
      recalcule à la génération ; un document déjà généré ne change pas.
    - **QUEL DOCUMENT POUR QUI** : l'ordre de mission et les entretiens
      (annuel, professionnel — depuis la fiche consultant, modèle de la
      société de sa mission, dossier RH) ne concernent qu'un SALARIÉ
      (`remunerationDe` = SALAIRE) ; le contrat de sous-traitance qu'un
      freelance ou un porté ; un CDI se fait dans Payfit — sa génération est
      MASQUÉE (`etapeHorsCrm`, `src/lib/contrats.ts`), rien n'est effacé.
    - **PIÈCES D'UN SOUS-TRAITANT** : immatriculation (< 3 mois), vigilance
      URSSAF et attestation FISCALE (< 6 mois), RC Pro en cours — toutes
      exigées au D+ dès la vigilance (règle 51) et avant de générer le
      contrat de sous-traitance, quel que soit le montant
      (`piecesManquantesAvantSousTraitance`).
    - **CLAUDE RÉDIGE QUATRE PASSAGES, UNE FOIS PAR BESOIN** (règle 60, usage
      `DOCUMENTS`, case `claudeDocumentsActif`) : contexte, objectifs,
      méthodologie (facultative) de la PTF et objet de l'ordre de mission,
      depuis le besoin SANS le client (`redigerDocumentsParIa`). Gardés
      (`redactions_documents_ia`), modifiables par qui modifie le besoin
      (`modifierRedaction`, objet `REDACTION_DOCUMENTS`). Jamais un contrat,
      un montant, une date ni un nom.
    - **LE DÉLIT DE MARCHANDAGE SE VÉRIFIE EN UN ENDROIT**
      (`src/lib/marchandage.ts`, mots entiers, sans accents) : une réponse de
      Claude ou une correction à la main qui le contient est REFUSÉE ; un
      champ REMPLI PAR LE CRM qui le contient fait refuser la génération
      (`marchandageDe`, l'aperçu le nomme). Le texte des modèles ne se
      réécrit pas : il se signale à Louis.
    - `tests/signataires.test.ts`, `tests/services/documents-signataires.test.ts` ;
      `npm run test:ecrans` (contrôle 60).

76. **Les indicateurs qualité MGT-TAB-001 se calculent dans un service et se
    lisent par les Founders** (décisions de Louis du 09/12/2026,
    `docs/DECISIONS.md`).

    - **UN SERVICE, `lireIndicateursMgt`** (`services/indicateurs-mgt.ts`) :
      les 41 indicateurs du catalogue pur (`src/lib/indicateurs-mgt.ts` :
      bloc, définition, unité, sens, fenêtre) par société (ou le Groupe) et
      par mois. Il ASSEMBLE : les clauses d'activité (`clausesIndicateurs`,
      règle 21), l'argent (`lireFinanceQualite`, CRA théorique, marqué
      « estimé »), le RH (`salariesSuivisEnRh`), les registres et les
      saisies. Chaque mesure rend ses FICHES : un total et son détail
      comptent la même chose. Une valeur absente vaut « — », jamais zéro.
    - **QUI** : `voitLesIndicateursQualite` (Founders) lit la page et, avec
      la règle 52, l'exporte ; `QUALITE_PILOTER` (COSMIC FOUNDER et Admin
      CRM, règle 61) règle
      cibles, fréquences, pilotes, délais, saisit les chiffres du mois et
      tient les registres (`services/registres-qualite.ts`, journalisés).
      Les règles 42 et 55 ne changent pas.
    - **L'EXPORT** (`exporterIndicateursQualite`) : les colonnes du fichier,
      dans son ordre, et AUCUNE donnée personnelle — le pilote par son
      intitulé de poste, aucune fiche du détail.
    - **L'ORIGINE D'UN BESOIN** (`services/origines-besoin.ts`, listes
      réglables par `GERER_ORIGINES_BESOIN`) n'est EXIGÉE qu'à la création à
      l'écran (`creerBesoin(…, { origineExigee: true })`) ; l'API, l'import
      et toute création automatique posent « Non renseigné ». Une origine
      d'appel d'offres coche `appelOffres`.
    - **RIEN NE SE RÉVEILLE** (règle 20) : l'alerte de saisie manquante et
      celle d'une visite médicale se calculent à l'affichage. Les pièces
      (comptes rendus, audits, registre des risques) restent dans SharePoint :
      le CRM n'en garde qu'un lien.

77. **Un seul langage visuel : les cartes de l'onglet Missions** (décision
    de Louis du 10/12/2026). `CarteChiffre`, `CADRE_CARTE_CHIFFRE`,
    `TitreSection` et `SelecteurSegmente` (`src/components/ui/carte-chiffre.tsx`) :
    carte blanche aux coins arrondis, libellé en petites capitales, petite
    icône teintée, grand chiffre, sous-titre gris ; un choix à plusieurs
    positions (période, société, vue) est un sélecteur segmenté de LIENS, la
    période vit dans l'adresse. Missions, Finance, Direction et Objectifs les
    partagent ; un nouvel écran de chiffres aussi, jamais une carte refaite à
    la main.

    - **OBJECTIFS** : le même sens partout, R+ → RT → CV envoyés → Besoins →
      RDV → P+ → Calls (`ETAPES_BANDEAU` = `COLONNES_CASCADE`), bandeau
      société et « Mon périmètre » ; le taux entre deux étapes voisines est sur
      la flèche (`TRANSITION_ENTRE`), qui POINTE VERS R+ (←, 23/12/2026,
      décision de Louis) : l'activité remonte vers le résultat. Le sens du
      glyphe ne change ni l'ordre des colonnes, ni les calculs, ni la paire
      d'étapes que porte chaque taux (`npm run test:ecrans`, contrôle 139).
      Semaine, Mois, Trimestre, Année changent
      objectifs ET faits (une année = la somme de ses mois) ; en vue Semaine,
      pas de « Cette semaine ». Le tableau : une ligne par personne, « fait /
      objectif » par colonne, aucun texte technique.
    - **« MON ÉQUIPE »** : une arborescence (`arborescence`, `src/lib/arborescence.ts`,
      pur) — guides verticaux fins et coudes, TROIS NIVEAUX (21/12/2026) : la
      racine (le lecteur, pastille pleine, barre d'accent, « moi »), les
      managers (pastille teintée, nom en gras), les feuilles —, chiffres
      alignés à droite dans une largeur fixe. **UN SEUL COMPOSANT**
      (`src/components/pilotage/arborescence-personnes.tsx`), que « Mon
      équipe » et « Autres objectifs » (ETP en mission) partagent ; toute
      nouvelle liste de personnes rangée par l'organigramme le reprend, jamais
      un `padding-left` en escalier.
    - **L'ORGANIGRAMME DESSINÉ** (Administration › Organigramme) : un arbre
      par société (`arbresParSociete`, `src/lib/organigramme.ts`, pur), une
      bulle par personne EN POSTE, sous son responsable de la même société ;
      la racine d'un arbre est qui n'a pas de responsable dans cette société ;
      le COSMIC FOUNDER est au Groupe d'office (règle 32) ; ma branche
      d'abord ; une équipe de plus de six (`SEUIL_REPLI`) s'ouvre repliée
      (`<details>`). Traits en CSS (`.organigramme-rangee`, `globals.css`,
      jeton `bordure-forte`). Chaque bulle mène à sa ligne de
      « Rattachements », où restent les gestes (responsable, agence,
      délégation de signature).
    - **LA FICHE MISSION** (10/12/2026) : un bandeau d'identité pleine
      largeur (initiales, nom, « rôle · compte · agence », statut, période,
      « Corriger » en action secondaire), puis deux colonnes — à gauche
      « Conditions » (trois `CarteChiffre` : TJM vendu, occupation,
      télétravail ; les dates ; la frise `avancementMission`,
      `src/lib/missions.ts`, pure) et la carte « Heures non ouvrées »
      (Founders, règle 55) ; à droite « D'où elle vient », dont
      l'INTERLOCUTEUR CLIENT, demandeur du besoin d'origine, lu comme sa fiche
      (`lireFicheMission` → `interlocuteur` : hors de vue, le compte sans
      nom, et la réponse ne le nomme nulle part). `npm run test:ecrans`
      (contrôle 72).
    - `tests/organigramme.test.ts`, `tests/arborescence.test.ts`,
      `tests/services/objectifs-cascade.test.ts` ; `npm run test:ecrans`
      (contrôles 52, 56, 62 et 65), chacun éprouvé dans les deux sens.

78. **Un clic répond tout de suite ; le serveur reste la vérité** (décision de
    Louis du 11/12/2026). Tout contrôle qui écrit montre « en cours » dès le
    clic et se désactive (`useTransition`, `useActionState`, ou
    `BoutonSoumettre` — `useFormStatus` — dans un formulaire d'une page
    serveur). Une valeur dont le résultat est PRÉVISIBLE s'affiche aussitôt
    par `useOptimistic` (`ChampSurPlace`, `CelluleSurPlace`, `GestionListes`,
    point hebdo en un clic) et tombe d'elle-même si le serveur refuse, avec
    son message — jamais un état anticipé qui reste faux en silence. Ce que
    le serveur calcule ou normalise (contact suivant du mode appel, statut
    d'un besoin, SIRET, date mise en forme) n'est PAS anticipé
    (`anticiper={false}`). La valeur anticipée sort de `valeurOptimiste`
    (`src/lib/navigation-instantanee.ts`, pur). Le mode appel n'écrit qu'une
    fois par carte (`ouvrirEnvoi` / `fermerEnvoi`) et ses raccourcis attendent
    la réponse. La barre de navigation (`BarreNavigation`, montée dans
    `layout.tsx`) s'allume au clic sur un lien interne (`estNavigationInterne`),
    sur un formulaire en GET ou par `signalerNavigation()` avant un
    `router.push` ; elle s'éteint quand l'adresse change, sans minuteur, et
    reste fixe sous « Réduire les animations ». Aucun service, aucune
    validation n'a changé. `tests/navigation-instantanee.test.ts` ;
    `npm run test:ecrans` (contrôle 76) ; le reste se vérifie dans le
    navigateur.
79. **Un rendez-vous pris AJOUTE le contact à « Déjà rencontré », sans le
    sortir de ses autres listes** (décision de Louis du 11/12/2026, revue le
    18/12/2026). Tout P+ sur un contact
    (`preparerCreationActivite`, donc mode appel, fiche et confirmation d'un
    RDV Flunter) appelle `rangerDansDejaRencontre` (`services/listes.ts`) DANS
    SA TRANSACTION : le contact entre dans la liste « Déjà rencontré » de
    l'AUTEUR du P+, créée à la volée, et RESTE dans ses autres listes — celle
    envoyée à Flunter comprise. Ne pas rappeler quelqu'un avec qui l'on a un
    RDV se fait par la case « Exclure les RDV à venir » d'une liste (règle
    80), au choix — jamais par un retrait automatique. La liste se reconnaît par
    `Liste.role = "DEJA_RENCONTRE"` (`ROLES_LISTE`), jamais par son nom
    (règle 14) ; une par personne (index unique PARTIEL). Ni la réservation
    (règle 54) ni un compte client n'empêchent l'entrée ; l'opposition et
    l'archivage, si. Journalisé
    (champ « Listes »), idempotent, et un P+ annulé ne remet personne en
    prospection. C'est une liste ordinaire par ailleurs : renommable,
    modifiable à la main, et l'envoi Flunter reste « en entier » (règle 25) —
    aucun filtre n'y a été ajouté. `tests/services/deja-rencontre.test.ts`.
80. **Une liste se crée depuis la sélection du Mode appel, figée, sans
    rien couper ni rien cacher** (décision de Louis du 11/12/2026,
    `creerListeDepuisSelection`, `services/listes-selection.ts`). Les
    contacts sont ceux de `selectionnerProspects` sur les critères de
    l'adresse (règle 21), lus comme la page les lit — aucune seconde requête.
    **LE CRM NE REFUSE RIEN TOUT SEUL** (décision de Louis du 18/12/2026,
    qui remplace la porte `refusDEntreeEnMasse` ici) : seule l'OPPOSITION au
    démarchage (règle 4) est un blocage dur, non décochable (et l'archive).
    Le reste est une CASE (`src/lib/filtres-composition.ts`, jugement pur
    `motifDeComposition`) : exclure les clients, ceux qui ont un rendez-vous à
    venir, ceux appelés ces 14 derniers jours (`JOURS_APPEL_RECENT`, par
    n'importe qui), et les réservés par un COLLÈGUE (règle 54, du point de vue
    du BM de la liste) — seule cette dernière est cochée par défaut. Rien de
    coché = tout entre, clients et RDV compris. Une porte,
    `refusDeComposition` (`services/porte-des-listes.ts`), pour TOUTE entrée
    dans une liste — Mode appel, onglet Contacts, case de la fiche
    (`basculerContactDansListe`), ajout en masse (`ajouterContactsAListe`),
    import (`executerImport`, `filtresListe`, écartés au bilan,
    `ecartesDeLaListe`), déplacement, « Déjà rencontré » excepté ; une entrée
    sans cases prend le défaut. Rien ne la double. Chaque écarté
    est NOMMÉ avec sa raison et sa case (`filtre`, `null` pour un blocage dur),
    et « Ajouter quand même » (`ajouterEcartesALaListe`, droit de modifier la
    liste, contacts visibles seulement, rien en « voir comme ») le fait entrer
    d'un clic — jamais un opposé ; sur la fiche, le refus d'une case porte son
    `filtre` et « Ajouter quand même » renvoie sans cases. **UN CONTACT PEUT
    ÊTRE DANS PLUSIEURS LISTES À LA FOIS** (même décision) : rien ne refuse
    l'entrée dans une deuxième liste, sauf l'opposition. Une ESN concurrente
    reste hors des listes à l'import (règle 5).
    Un INSTANTANÉ : le « dynamique » reste le filtre
    enregistré. Au-delà de `LIGNES_EXPORT_MAX` (20 000, règle 52), REFUS avec
    le nombre. Liste (objet `LISTE`, création) et rattachements (champ
    « Listes » de chaque contact, `journaliserModificationsEnMasse`) dans UNE
    transaction ; jamais en « voir comme » (`exigerDroit`). L'envoi Flunter
    et `creerListe` ne changent pas. **AUSSI DEPUIS L'ONGLET CONTACTS** de
    Comptes & contacts (« Nouvelle liste avec ces filtres »,
    `creerListeDepuisContacts`, décision de Louis) : TOUS les contacts que la
    vue montre (`idsDesContacts`, clause, périmètre et sociétés de
    `listerContacts`), filtres lus par `filtresContactsDeLAdresse`
    (`src/lib/filtres-contacts.ts`) comme la page et l'export. Les mêmes
    cases que le Mode appel ; un client entre si l'on ne coche pas
    « Exclure les clients » — exception voulue à la règle 29. L'envoi à
    Flunter n'écarte plus personne pour une réservation (règle 25). Même
    cœur, même journal. **ET VERS UNE LISTE EXISTANTE** (« Ajouter depuis la
    base », décision de Louis du 11/12/2026) : la page d'une liste mène à
    l'onglet Contacts avec `?ajouterA=<id>`, qui offre « Ajouter ces N
    contacts à la liste » (`ajouterALaListeDepuisContacts`) — même sélection,
    même porte, même plafond, même journal ; le droit est celui de MODIFIER la
    liste (`exigerDroitSurFiche`, rien en « voir comme ») ; un déjà présent
    n'est ni dupliqué ni journalisé, compté à part (`dejaPresents`).
    `tests/services/liste-depuis-selection.test.ts`,
    `tests/filtres-composition.test.ts`, `tests/services/listes-sans-refus.test.ts` ;
    `npm run test:ecrans` (contrôles 77, 99 et 100).
81. **Un contact appartient à une OU PLUSIEURS sociétés, et c'est par elles
    qu'il se voit** (décisions de Louis du 11/12/2026, migration additive
    `20261231270000_contacts_societes`). SEUL le contact : compte, besoin,
    mission et agence gardent leur `entite` unique, et `societeVisible` /
    `clauseSociete` restent les leurs.

    - **LA LIAISON DÉCIDE** (`contacts_societes`, une ligne par contact et
      société, clé (contact, société), index (société, contact), clés
      étrangères `Restrict`, au moins une — reprise : une ligne par contact,
      sa société d'alors). `Contact.entite` reste remplie pour son NOT NULL
      (la première société à la création) et n'est JAMAIS relue pour le
      cloisonnement.
    - **LA RÈGLE S'ÉCRIT DEUX FOIS, ET UN TEST LES CONFRONTE** : en SQL,
      `clauseSocieteContact` (`filtreContacts`, `src/lib/perimetre.ts` —
      `societes: { some: { societeCode: { in } } }`, un ensemble à inclure) ;
      en mémoire, `contactVisible` / `societesVisibles`, sur les sociétés
      chargées par `SOCIETES_DU_CONTACT`. Un accès partagé au compte reste un
      axe à part (règle 32).
    - **FAIL-CLOSED, PAR TYPE** : `estDansSonPerimetre(perimetre, fiche,
      objet)` aiguille sur l'OBJET — pour `CONTACT`, les sociétés sont
      EXIGÉES, absentes c'est un refus, jamais un repli sur `entite` ; les
      autres objets lisent toujours leur `entite`. Toute lecture d'un contact
      qui nourrit un droit ou une visibilité étale `SOCIETES_DU_CONTACT`.
    - **À LA NAISSANCE** (`societesDuNouveauContact`, `societes.ts`) : la
      société du compte par défaut — même si l'on n'y est pas, l'accès
      partagé permettant d'y travailler —, sinon celle de qui saisit ;
      demandées (API, `societes`), seulement des sociétés que l'on porte ou
      celle du compte. Les deux imports écrivent la liaison ; au réimport, un
      contact SANS société en reçoit une, un jeu existant ne se touche jamais
      (règle 5).
    - **CHANGER LE COMPTE NE CHANGE PAS LES SOCIÉTÉS** : aucune écriture
      cachée compte → société. Elles se changent explicitement,
      `modifierSocietesContact` (`contacts.ts`), miroir de la règle 15 : on
      n'ajoute ni ne retire QUE des sociétés que l'on porte
      (`verifierSocietesDuContact` ; le Groupe les porte toutes), il en reste
      une, jamais le Groupe, jamais en « voir comme » ni sur une fiche
      archivée. Journalisé comme une liste triée (champ « Sociétés »,
      `societesContact`), dans la transaction.
    - **À L'ÉCRAN** : `SocietesContact` (`src/components/contacts/`), une
      `ListeChoix` multiple, sur la fiche contact (Qualification), dans
      Comptes & contacts (colonne « Sociétés »), sous le nom dans une liste
      de prospection et sur la carte du Mode appel ; ouverte selon
      `fichesModifiables`, badges neutres sinon. Le filtre « Société »
      (`?societe=`, `societeDuFiltre`, `src/lib/filtres-contacts.ts`) vaut la
      société ACTIVE par défaut, « Les deux » (`toutes`) d'un clic — sélecteur
      segmenté dans l'onglet Contacts, « Plus de filtres » dans le Mode appel
      (`FiltresBase.societe`). L'export des contacts porte une colonne
      « Sociétés ».
    - L'opposition (règle 4), l'anti-double-appel (règle 54) et le
      dédoublonnage restent globaux : ils ne lisent pas les sociétés.
    - `tests/services/contacts-societes.test.ts` (les deux sens, la
      confrontation SQL / mémoire, le fail-closed, l'import) ;
      `npm run test:ecrans` (contrôle 78).
82. **Un échange saisi à la main se corrige ; un échange remonté, jamais**
    (décision de Louis du 14/12/2026, `modifierActivite`,
    `services/activites.ts`). On corrige l'objet, le compte rendu, la date, le
    lieu, et la nature — type, sens, résultat d'appel — DANS LE MÊME
    REGISTRE : la marche de l'entonnoir ne change pas (un appel ne devient
    pas un rendez-vous ni l'inverse, un cold call reste un cold call), et un
    résultat « RDV pris » ou « Besoin détecté » (ce dernier n'est plus
    proposé, règle 14), qui a créé autre chose, ne se pose ni ne se défait. Un rendez-vous se prend par `creerActivite` et se
    conclut par `conclureRendezVous` : ici, jamais son état ni sa date de
    prise ; réalisé, sa date ne passe pas dans le futur. Ni auteur, ni
    rattachements. Un champ ABSENT garde sa valeur (`schemaCorrectionActivite`).
    - **REMONTÉ = LECTURE SEULE, SAUF SON COMPTE RENDU** : `sourceExterne`
      renseigné (Flunter, Outlook, Teams) — refus « le reste se corrige dans
      l'outil d'origine » (règles 25 et 26 : la copie suit l'outil) pour tout
      champ AUTRE que le compte rendu (22/12/2026, décision de Louis). Le
      compte rendu, lui, n'est jamais écrit par un outil — vide à l'import, ou
      la note tapée dans le CRM à la confirmation d'un RDV Outlook — et aucune
      relecture ne le réécrit : il se corrige, journalisé
      (`champsHorsCompteRendu`). À l'écran, « Compte rendu » sur la ligne
      (`FormulaireCompteRendu`, même action `corrigerActivite`), jamais
      « Modifier ». `npm run test:ecrans` (contrôle 129).
    - Fiche complète relue, `exigerDroitSurFiche(modifier, ACTIVITE)` (donc
      rien en « voir comme »), jamais sur une fiche archivée, journal dans la
      transaction ; rien de changé, rien d'écrit. `signalerActivite()` après ;
      la réservation (règle 54) et les indicateurs se recalculent seuls. Le
      statut du CONTACT ne bouge pas.
    - **À L'ÉCRAN** : « Modifier » sur chaque échange de l'historique
      (`JournalActivite` : fiches contact, candidat, besoin, compte) que
      `echangesCorrigeables` retient — actif, accepté par
      `fichesModifiables` ; un échange remonté n'y offre que « Compte rendu ». API : `PATCH /api/v1/activites/{id}`
      (`corriger_activite`).
    - `tests/services/correction-echange.test.ts` ; `npm run test:ecrans`
      (contrôle 79). L'auteur, lui, se change par le seul geste de la règle 98.

83. **Une vue partagée des contacts partage des critères, jamais des
    contacts** (décision de Louis du 14/12/2026, `services/vues-contacts.ts`).
    Une vue = un nom et des filtres de l'onglet Contacts (recherche, statut,
    séniorité, source, société — `parametresDeVue`, `filtres-contacts.ts`,
    réécrits dans un ordre fixe), que TOUT LE MONDE voit et ouvre d'un clic
    (`VuesContacts`, `src/app/comptes/vues-contacts.tsx`). L'ouvrir ne fait
    que remplir l'adresse : la liste reste celle de `listerContacts`, dans le
    périmètre et les sociétés de qui regarde (règles 17, 32, 81). Elle vit
    dans `filtres_prospection` (`ecran: "CONTACTS"`, migration additive
    `20261231280000_vues_contacts_partagees`) ; les filtres du Mode appel
    restent `ecran: "PROSPECTION"`, privés à leur auteur, et leur porte de
    suppression refuse une vue. Créer, renommer, archiver, restaurer :
    `GERER_VUES_CONTACTS` (COSMIC FOUNDER, Founder, Admin CRM), par
    `exigerPermission` — donc rien en « voir comme » —, journalisés (objet
    `VUE_CONTACTS`), rien ne se supprime (règle 8). « Nouvelle liste avec ces
    filtres » ne change pas. `tests/services/vues-contacts.test.ts` ;
    `npm run test:ecrans` (contrôle 80).
84. **La bulle d'actions se déplace, et reste toujours visible** (décision
    de Louis du 14/12/2026, `src/components/layout/bulle-actions.tsx`, règles
    pures dans `src/lib/position-bulle.ts`). Elle se glisse à la souris et au
    doigt (événements de pointeur, `touch-none`) ; sous `SEUIL_GLISSE`
    pixels le geste est un CLIC et ouvre le menu, au-delà un GLISSÉ qui
    n'ouvre rien et ferme le menu ouvert. Sa place se mémorise PAR NAVIGATEUR
    (`localStorage`, `CLE_POSITION_BULLE`) — un confort d'écran, pas une
    donnée du CRM — et se ramène dans l'écran (`ramenerDansLEcran`) à la
    reprise et au redimensionnement ; une valeur illisible est ignorée.
    Double-clic, ou « Remettre la bulle à sa place » dans son menu, la ramène
    en bas à droite. Le panneau reste le `Flottant` de la règle 28 : rouvert,
    il se place sous ou sur la bulle selon la place. La bulle garde son rôle,
    son libellé et une aide (`aria-describedby`). `tests/position-bulle.test.ts` ;
    `npm run test:ecrans` (contrôle 81) ; le glissé se vérifie au navigateur.
85. **« Rencontré » se pose au RDV RÉALISÉ, et « Mes RDV » les montre tous**
    (décisions de Louis du 16/12/2026). Un rendez-vous PRIS laisse le contact
    « Contacté » : le résultat d'appel « RDV pris » ne pose plus de statut
    (`ISSUES_APPEL`, `statutContact` vide — l'appel fait « À contacter » →
    « Contacté »), et Flunter « RDV pris » / « meeting » range en `CONTACTE`
    (`statutParDefaut`). SEUL UN RDV RÉALISÉ fait « Rencontré » (`RENCONTRE`
    depuis le 18/12/2026, règle 14 ; `INTERESSE` avant) :
    `conclureRendezVous` avec « Réalisé », ou `creerActivite` d'un P+ passé
    saisi réalisé — dans LEUR transaction, journalisé ; « Non honoré » et
    « Annulé » ne changent rien. Le statut ne fait que MONTER
    (`statutApresRendezVousRealise`, `business.ts`, pur) : « Rencontré » reste
    tel quel, un « Pas intéressé » reste un refus. Un RDV se conclut depuis
    l'historique de la fiche contact (`ConclusionRendezVous`, « Ce
    rendez-vous a-t-il eu lieu ? », dès que son heure est passée) comme depuis
    Ma journée (`listerRendezVousAConclure`, inchangé). Le code RDV d'un panel
    d'import (règle 5) n'a pas changé.
    - **« MES RDV »**, onglet du Tableau de bord (`?onglet=rdv`,
      `ONGLETS_TABLEAU_DE_BORD` ; aucune entrée de menu, règle 34) :
      `lireMesRendezVous` (`services/mes-rendez-vous.ts`), seul lecteur — les
      P+ dont l'AUTEUR est moi (« Moi », par défaut) ou ma descendance (« Mon
      équipe », `descendanceDe` : la pyramide, jamais la portée), chacun LU
      COMME SON CONTACT (`filtreContacts`, sinon son compte). Colonnes Date ·
      Client (et sa maison-mère : le compte PROPRE du RDV, sinon le compte
      ACTUEL du contact — repli d'AFFICHAGE du 20/12/2026, `compteAffiche` ;
      `Activite.compteId` ne bouge pas et reste seul lu par le périmètre et
      les comptages) · Contact · Fonction · Statut · Information
      (le compte rendu) · Action (la relance OUVERTE la plus proche du contact
      — une tâche n'est pas liée à l'échange qui l'a fait naître). Aucun
      chiffre financier. Libellés par état dans `ETATS_MES_RENDEZ_VOUS`
      (`referentiels.ts`, mêmes valeurs que `ETATS_RENDEZ_VOUS`) : Prévu,
      Effectué, No-show, Annulé — aucun « Reporté ». Chaque ligne est teintée
      par jeton (`bg-succes-doux`, `bg-danger-doux`, couples AA ajoutés). Les
      « Prévu » à venir d'abord, du plus proche ; puis le passé, du plus
      récent. Filtre d'état et de portée dans l'adresse (`schemaMesRendezVous`,
      une valeur inconnue retombe sur le défaut) ; `LIGNES_MES_RDV_MAX` (50)
      lignes, « Voir plus » en ajoute autant. Rien n'est stocké (règle 20).
    - `tests/services/rdv-rencontre.test.ts`, `tests/services/mes-rendez-vous.test.ts` ;
      `npm run test:ecrans` (contrôle 87).
86. **« Comptes & contacts » : une recherche, deux sections** (décision de
    Louis du 16/12/2026). Remplie, la recherche du haut (`/comptes?q=…`, sans
    onglet choisi ni filtre de statut, de type ou d'archives) montre
    « Comptes (N) » puis « Contacts (N) », chaque ligne vers sa fiche
    (`RechercheCombinee`, `src/app/comptes/recherche-combinee.tsx`). Tout vient
    de `rechercherComptesEtContacts` (`services/recherche-comptes-contacts.ts`),
    qui rappelle `listerComptes` et `listerContacts` avec la MÊME saisie
    (règle 21) — aucune troisième requête, donc le même périmètre et les mêmes
    sociétés (règles 17, 32, 81) ; les contacts avec les défauts de l'onglet
    (`filtresContactsDeLAdresse`). `RESULTATS_PAR_SECTION` (10) lignes, « Voir
    les N » ouvre l'onglet (`onglet=comptes|contacts&q=…`), qui garde sa
    liste filtrée, ses filtres, ses vues partagées et l'export. Les comptes
    ARCHIVÉS qui répondent se disent en nombre (« Voir les archivés (n) »,
    règle 70). Vide : les onglets. Les deux listes cherchent PAR MOTS (`clausesRechercheMots`,
    règle 2) ; `listerComptes` pose sa clause et le filtre de prospection
    sous `AND`, jamais étalés. ⌘K n'a pas changé.
    `tests/services/recherche-comptes-contacts.test.ts` ; `npm run test:ecrans`
    (contrôle 88).
87. **Une liste a un BM** (lot « Listes par BM », décisions de Louis du
    16/12/2026 ; PARTOUT depuis le 18/12/2026, interrupteur `LISTES_PAR_BM`
    retiré). **« UN CONTACT DANS UNE SEULE LISTE ACTIVE, UN COMPTE CHEZ UN
    SEUL BM » EST SUPPRIMÉ** (décision de Louis du 18/12/2026) : un contact
    peut être dans plusieurs listes, et seule l'opposition refuse l'entrée
    (règle 80). `refusDeListeActive` et `refusDeChevauchement` n'existent
    plus ; la situation d'un contact (`situationsDesContacts`) ne sert plus
    qu'à PLANIFIER une répartition.
    - **LE BM D'UNE LISTE** : `Liste.proprietaireId` (à défaut, qui l'a
      créée — `bmDe`, reprise de la migration additive
      `20261231310000_listes_par_bm`). Il se change d'un clic par un Founder
      (`REPARTIR_SES_COMPTES`) qui peut modifier la liste
      (`changerBmDeLaListe`, `services/listes-par-bm.ts`), jamais en « voir
      comme », journalisé (« BM de la liste ») ; l'aperçu
      (`apercuChangementDeBm`) NOMME d'abord les contacts dont le compte est
      attribué à un autre BM. Les résultats passés restent à leur auteur.
    - **UNE LISTE ACTIVE** = ordinaire (`role` vide, donc jamais « Déjà
      rencontré ») et non terminée (`CLAUSE_LISTE_ACTIVE`,
      `services/listes-actives.ts`). « Terminer » (`termineeLe`,
      `termineeParId`) libère ses contacts, aussi EN MASSE
      (`terminerListesEnMasse`, Founders, aperçu des contacts libérés).
      « Rouvrir » est un geste MANUEL qui revérifie chaque contact : seul
      celui devenu OPPOSÉ SORT de la liste, nommé et journalisé ; refusé si la
      même répartition a déjà une liste active pour ce BM.
    - **UNE PERMISSION, ET LA CASCADE** (correctif du 16/12/2026) : changer
      le BM d'une liste, « Répartir » et « Réattribuer les comptes » se
      décident sur `REPARTIR_SES_COMPTES`, jamais sur le nom d'une
      habilitation (règle 15), et ne confient qu'à une personne active DE SON
      ÉQUIPE : `estDeSonEquipe` (`src/lib/perimetre.ts`), la vérification
      même d'`attribuerComptes`, lue par `refusHorsEquipe` (refus qui NOMME :
      « X n'est pas dans votre équipe ») et `gardeSonEquipe` (les menus de BM
      n'offrent que ce que le service accepte), `services/perimetre.ts`. Un
      manager qui reçoit la permission répartit son équipe sans une ligne de
      code ; un Founder (périmètre total) garde tout.
      `tests/services/repartition-perimetre.test.ts`.
    - **LES CHEVAUCHEMENTS** ne sont jamais corrigés tout seuls :
      Administration › Chevauchements des listes (`lireChevauchements`,
      Founders) les montre, contact par contact, avec chaque liste et son
      BM — une information depuis le 18/12/2026, plus une anomalie.
    - **« RÉPARTIR ENTRE BM »** (`/listes/repartir`, depuis Comptes &
      contacts et le Mode appel, Founders seulement, jamais en « voir
      comme ») : la sélection de l'onglet Contacts (`idsDesContacts`,
      plusieurs statuts permis), des BM, parts égales ou un nombre par BM.
      Le calcul est PUR (`planifierRepartition`, `src/lib/repartition.ts`) :
      un compte n'est JAMAIS coupé, un compte attribué va à son BM, un
      compte déjà en liste reste chez ce BM, une réservation (règle 54)
      entraîne le compte chez qui la tient sauf conflit — alors écartée et
      nommée. Par défaut, seuls les contacts hors de toute liste active ;
      « redistribuer » déplace, de préférence chez un autre BM. L'APERÇU
      (`apercuRepartition`) n'écrit rien ; l'exécution refait le calcul
      puis écrit BM par BM, une transaction chacun, journal compris. Chaque
      BM a au plus une liste ACTIVE par répartition (index unique partiel
      `(repartition, proprietaireId)` sur les listes non terminées) :
      relancer le même nom COMPLÈTE la liste active, n'y ajoute que les
      nouveaux ; une liste terminée ne se rouvre JAMAIS ainsi, une nouvelle
      naît (« (2) »). Elle ne change JAMAIS le porteur d'un compte. Chaque
      écarté est NOMMÉ avec sa raison.
    - **LES PORTEURS DES COMPTES** (`/comptes/porteurs`, Founders,
      `services/reattribution-comptes.ts`) : la répartition par porteur, et
      la RÉATTRIBUTION EN MASSE — porteur d'origine, recherche, BM ; calcul
      pur `planifierReattribution` (un BM de la société du compte, le moins
      chargé) ; aperçu, puis `attribuerComptes` par paquets (règle 29 : même
      droit, même journal, même cascade aux contacts). Les CLIENTS ne sont
      jamais réattribués en masse : nommés, un par un depuis leur fiche.
      **ET « LIBÉRER »** (18/12/2026, `apercuLiberation`,
      `executerLiberation`) : rendre NON ATTRIBUÉS des comptes (et leurs
      contacts) de son équipe, par la même recherche ou par les fiches d'UN
      IMPORT (`importBatchId`) — `REPARTIR_SES_COMPTES`, jamais en « voir
      comme », aperçu d'abord, clients exclus et nommés, journalisé fiche par
      fiche. `tests/services/liberation-comptes.test.ts`.
    - **FLUNTER PAR BM** (lots 2 et 3, 16/12/2026, même interrupteur,
      `docs/DECISIONS.md`). La campagne d'une liste est au BM de la liste
      (`alignerCampagneSurLeBm`, `services/flunter-campagne-bm.ts` : la
      sienne, sinon la plus récente confiée ; les autres « remplacées » et
      vidées, jamais supprimées chez Flunter ; propriétaire relu, changé,
      relu — sinon la consigne « Dans Flunter, campagne X → Propriétaire :
      Y »). TOUTE sortie d'une liste (retirer, déplacer, P+, terminer,
      rouvrir, supprimer) passe par `services/flunter-sorties.ts` : retrait
      immédiat borné, le reste « à faire », rattrapé à chaque envoi et
      relecture ; une suppression est refusée tant que ses membres restent
      chez Flunter. « Appels Flunter de l'équipe » (Founders, au bouton,
      `services/flunter-equipe.ts`) consigne chaque appel à son AUTEUR RÉEL
      (correspondance `correspondances_flunter`, sinon l'adresse), JAMAIS par
      défaut : inconnu = mis de côté (`appels_flunter_sans_auteur`), aucun
      échange jusqu'à confirmation ; un résultat qui DIT « ne plus appeler »
      (`libelleDitOpposition`, `src/lib/flunter/opposition.ts`) pose
      l'opposition tout de suite ; la provenance (liste, BM) se garde
      (`provenances_appels_flunter`) et se lit sur la fiche contact. La clé
      de production doit être celle d'un MANAGER Flunter.
      `tests/services/listes-par-bm-flunter.test.ts` ; `npm run test:ecrans`
      (contrôle 91).
    - `tests/repartition.test.ts`, `tests/services/listes-par-bm.test.ts` ;
      `npm run test:ecrans` (contrôle 90).
88. **Un bonus ou un malus de challenge se pose à la main, se voit par tous,
    et s'ajoute au score sans le recalculer** (décision de Louis du
    18/12/2026, `ajustements_challenge`). `ajouterAjustementChallenge` et
    `retirerAjustementChallenge` (`services/challenges.ts`) :
    `GERER_CHALLENGES` par `exigerPermission` (rien en « voir comme »), motif
    obligatoire, points entiers non nuls, participant du challenge seulement,
    jamais sur un challenge financier, figé ou échu (règle 20), journalisés
    (objet `AJUSTEMENT_CHALLENGE`). Un retrait ARCHIVE (règle 8). Le total
    s'ajoute dans `classementVrai`, le seul calcul du score (règle 21) — en
    direct, au J-7 et au gel —, une équipe recevant ceux de ses membres.
    `lireClassementChallenge` rend les ajustements actifs et leur motif à
    TOUS ceux qui voient le challenge : pas de bonus opaque.
    `tests/services/ajustements-challenge.test.ts` ; `npm run test:ecrans`
    (contrôle 93).
    **UN CHALLENGE EN COURS SE MODIFIE, UN CLÔTURÉ JAMAIS** (18/12/2026) :
    « Modifier » sur sa page (`GERER_CHALLENGES`, challenge non clôturé)
    ouvre `/challenges/[id]/modifier`, le formulaire de création PRÉ-REMPLI
    (`FormulaireChallenge` avec `challenge`, `lireChallengePourModification`,
    `null` pour un clôturé), qui soumet à `modifierChallenge` — inchangé dans
    ses refus. Rien ne se recalcule à part : un participant ajouté compte sur
    toute la fenêtre, un retiré quitte le classement. Participants, équipes et
    barème sont des LIGNES FILLES réécrites de zéro : le journal les compare
    comme trois champs calculés (`etatJournaliseDuChallenge`), les participants
    en lien `multiple` vers des utilisateurs (`JOINDRE_LIENS`, lu en noms,
    compté comme trace au départ d'un collaborateur, règle 31).
    `tests/services/editer-challenge.test.ts` ; `npm run test:ecrans`
    (contrôle 104).

89. **Un rendez-vous de l'agenda Outlook se confirme en P+, il ne s'écrit
    jamais tout seul** (18/12/2026, coupe-circuit `AGENDA_OUTLOOK`, allumé
    en recette et en production le 18/12/2026 ; `services/rdv-outlook.ts`). Le jumeau du RDV Flunter (règle 25) :
    les rendez-vous de SON agenda (14 jours en arrière, UN AN devant depuis le
    22/12/2026 — `JOURS_AVANT`, `JOURS_APRES` ; les gestes sur les RDV
    inconnus relisent la même fenêtre par `candidatsDe`) avec un
    contact du CRM apparaissent dans SA Ma journée (« Rendez-vous Outlook à
    confirmer », lus APRÈS l'affichage par `lireMesRdvOutlook`, jamais en
    « voir comme »). **LA FENÊTRE EST TENUE PAR LE CRM** (correctif du
    21/12/2026, `listerRendezVous`, `src/lib/graph/outlook.ts`) : requête
    ENCODÉE (`requeteGraph`), lecture du plus ANCIEN au plus récent
    (`start/dateTime asc`) avec un plafond propre à l'agenda
    (`PAGES_MAX_AGENDA`, 2 000 occurrences ; les emails gardent le leur), et
    un FILET : un événement dont le début sort de la fenêtre n'est jamais
    rendu, même si Graph le renvoie. Trié à l'envers, un agenda chargé
    remontait septembre 2027 et perdait la semaine.
    `tests/services/rdv-outlook-fenetre.test.ts`. Rien n'est stocké (règle 20) : un rendez-vous consigné
    disparaît parce que son identifiant Outlook est en base (`sourceExterneId`
    unique, source `OUTLOOK_RDV`). « Consigner le P+ » (`confirmerRdvOutlook`)
    RELIT l'agenda — objet, contact, compte ne viennent jamais de la
    demande — et passe par `creerActivite` au nom de qui confirme. **LE
    FORMULAIRE EST CELUI DU RDV FLUNTER** (19/12/2026, `FormulairePPlus`,
    `src/components/journee/formulaire-p-plus.tsx`, partagé) : la DATE,
    pré-remplie depuis l'agenda (`versValeurDateHeure`,
    `src/lib/date-heure-saisie.ts`) et modifiable (`dateRendezVous`, absente
    = celle de l'agenda), et une note facultative — jamais de « prochaine
    action » ni de formulaire de conclusion : l'état suit la date
    (`etatInitialRendezVous` : à venir « pris », passée « réalisé »).
    `tests/services/rdv-outlook-formulaire.test.ts` ; `npm run test:ecrans`
    (contrôle 109). Participants internes ignorés ; un
    contact opposé fait taire le rendez-vous ; un contact hors de vue n'est pas
    nommé (« interlocuteur inconnu », non consignable). Ni description ni lieu
    ne sont lus. **L'ADRESSE DE RETOUR MICROSOFT EST CELLE DU NAVIGATEUR**
    (`src/lib/graph/adresse-retour.ts`) : derrière App Service, l'adresse de
    la requête est celle du conteneur, et Microsoft refusait toute connexion
    (AADSTS50011) — jamais `nextUrl.origin` pour une adresse déclarée chez un
    tiers. Le coupe-circuit ferme aussi *Mes échanges*. La manip Entra est
    dans `docs/EXPLOITATION.md` (§ 3, « Ouvrir Microsoft Graph en ligne »).
    **LES RDV INCONNUS SONT ACTIONNABLES, LES RECONNUS S'ÉCARTENT** (lot
    « Outlook : RDV inconnus actionnables », 18/12/2026,
    `services/rdv-outlook-inconnus.ts`) : un rendez-vous dont aucun invité
    EXTERNE n'est un contact porte ses invités inconnus (un domaine d'une
    société du groupe, lu sur les adresses des collaborateurs, n'en est jamais
    un ; plusieurs externes se choisissent). Trois gestes, chacun RELIT
    l'agenda, rien en « voir comme » : LIER à une fiche existante
    (`lierRdvOutlook` : P+ sur elle, et l'adresse écrite SEULEMENT si son email
    est vide — règle 5 —, dédoublonnée par `verifierEmailLibre`, journalisée) ;
    CRÉER le contact (« Nouveau contact » `?rdvOutlook=…&invite=<rang>`, jamais
    l'email dans l'adresse ; entreprise PROPOSÉE d'après le domaine,
    `src/lib/domaines-email.ts`, aucune pour une messagerie grand public ;
    `creerContactPrerempli` : dédoublonnage, opposition, puis le P+) ; IGNORER.
    Un rendez-vous RECONNU se retire aussi (« Déjà consigné », « Ignorer »), et
    il est PRÉ-MARQUÉ « déjà consigné » quand le contact a un P+ à un jour près
    (`FENETRE_DEJA_CONSIGNE_MS`, calculé à l'affichage).
    **JAMAIS DE DOUBLON SILENCIEUX** (19/12/2026, `services/rdv-deja-bookes.ts`,
    une seule détection pour Outlook ET Flunter, règle 21) : à la CONSIGNATION,
    le service relit les P+ non annulés du contact (`rdvBookesDesContacts`) et,
    s'il en est un à un jour près de la date retenue (`rdvProche` — même
    heure ou quelques minutes), refuse en le NOMMANT (`doublonAConfirmer`,
    `EchecService.rdvExistant`, « Un rendez-vous existe déjà le … : consigner
    quand même ? ») ; l'écran repart avec `confirmerDoublon` — deux vrais RDV
    le même jour restent possibles. Le lien d'un invité le demande AVANT
    d'écrire l'adresse. Sous chaque ligne, les cartes Outlook et Flunter de Ma
    journée montrent les RDV déjà bookés du contact (date, heure, qui le
    suit ; `bookesAffiches`, `RdvDejaBookes`), le proche mis en évidence, et
    « déjà consigné » en un clic. `tests/services/rdv-deja-bookes.test.ts` ;
    `npm run test:ecrans` (contrôle 116). Un rendez-vous écarté a sa ligne
    technique (`rdvs_outlook_traites`, `sourceExterneId` UNIQUE, issue `IGNORE`
    ou `DEJA_CONSIGNE`, aucune identité ; règle 31 : `REFERENCES_A_UN_UTILISATEUR`)
    et ne revient ni dans Ma journée ni dans la remontée. Un rendez-vous lié ou
    créé disparaît par son P+, comme avant. **`porteesManquantes` ignore
    `offline_access`, `openid`, `profile`, `email`** : Microsoft ne les recopie
    jamais dans `scope`, et `demanderJeton` exige déjà le jeton de
    rafraîchissement qui prouve `offline_access`.
    `tests/services/rdv-outlook.test.ts`, `tests/adresse-retour-microsoft.test.ts` ;
    `npm run test:ecrans` (contrôles 96 et 103) ; `tests/services/rdv-outlook-inconnus.test.ts`,
    `tests/domaines-email.test.ts`.

90. **Le suivi des candidats et les régions : lire, jamais fermer**
    (retours de Sophie, décisions de Louis du 19/12/2026).

    - **LE SUIVI DES CANDIDATS** : `listerSuiviCandidats`
      (`services/candidats.ts`) est le seul calcul — mêmes filtres et même
      vivier que `listerCandidats` (règle 17), tri en mémoire (nom, étape,
      dernier entretien, disponibilité, source) puis la page relue par
      `listerCandidats` : aucun masque écrit deux fois. Au-delà de
      `SUIVI_TRI_MAX` (5 000), il refuse de trier plutôt que de trier une
      partie. `TableauSuiviCandidats` (`src/components/recrutement/`), lignes
      DENSES — une ligne de texte par candidat, aucune cellule ne passe à la
      ligne (`whitespace-nowrap`, nom et source coupés avec leur texte au
      survol, dates courtes) —, un clic → la fiche ; SEULEMENT sur
      `/candidats/suivi` (200 par page, total annoncé), ouverte depuis la page
      Candidats et ⌘K — JAMAIS sur le tableau de bord, aucun onglet, Ma journée
      comprise (décision de Louis du 19/12/2026, contrôle 110). L'issue se lit (`issueDuCandidat`), rien n'est stocké.
      **POSTE ET PRÉTENTION** (21/12/2026) : le métier (`titre`) et la
      prétention selon le contrat — salaire pour un salarié, TJM pour un
      freelance ou un porté, les deux pour « ouvert aux deux »
      (`remunerationDe`, règle 35) — avec l'étiquette CDI / CDD / Freelance /
      Porté (`pretentionDeSuivi`, `src/lib/suivi-candidats.ts`, pur). Le
      MASQUE n'est pas refait : le service a déjà vidé la prétention de qui ne
      la voit pas (`masquerRemunerationRecrutement`, règle 55), l'écran lit
      « réservé » ; absente, « — ». `npm run test:ecrans` (contrôle 124).
    - **LA RÉGION SE DÉDUIT** (`src/lib/regions.ts`, pur) : code postal du
      COMPTE → département → l'une des 13 régions (Corse « 20 », DOM exclus),
      sinon la ville du compte si son nom ne laisse aucun doute. La règle
      s'écrit deux fois — `regionDuCompte` en mémoire, `clauseRegions` en SQL
      (filtre « Région » du Mode appel, `FiltresBase.regions`, `?region=`) —
      et un test les confronte. Sans code postal ni ville sûre, pas de
      région : le prospect reste à tous.
    - **LE RÉFÉRENT EST UNE INFORMATION** (`referents_regions`,
      `services/referents-regions.ts`) : « Région X — référent : … » sur la
      carte du Mode appel et la fiche contact. Il ne refuse, ne réserve ni
      n'attribue rien. Réglé dans Administration › Territoires (audit du
      19/12/2026, `/administration/territoires`, tuile `territoires`)
      (`GERER_MODELES_ACCROCHE`, `exigerPermission`, donc rien en « voir
      comme »), journalisé (objet `REFERENT_REGION`), retiré par `retireLe`.
    - `tests/services/retours-sophie-suivi.test.ts`, `tests/regions.test.ts`,
      `tests/services/regions-referents.test.ts`,
      `tests/services/retours-sophie-recrutement.test.ts`,
      `tests/services/retours-sophie-compte.test.ts` ; `npm run test:ecrans`
      (contrôles 110 à 114).

91. **Le placement éclair parcourt le process en un écran, il ne le
    contourne pas** (décision de Louis du 19/12/2026,
    `services/placement-eclair.ts`, page `/missions/placement`).
    « Mettre en mission » (fiche candidat, pour qui peut modifier la fiche :
    son porteur, sa ligne, les Founders) et « Placer un candidat
    directement » (fiche besoin actif, pour qui peut modifier le besoin) ;
    aucune entrée de menu (règle 34).

    - **UNE TRANSACTION, TOUT OU RIEN** (règle 37) : compte nouveau
      (`preparerCreationCompte`, dédoublonné, nom voisin → filiale ou entité
      distincte), besoin (`preparerCreationBesoin`, option
      `compteCreeDansLaTransaction`), positionnement au R+ et sa mission
      (`creerMissionDuRPlus`, règle 18), passages Propal → RH+, pièces, puis
      `ecrireDPlus`. Les fichiers sont rangés avant, retirés si tout échoue.
    - **LES RÈGLES DU D+, AVANT TOUTE ÉCRITURE** : `analyserDemarragePrevu`
      (`demarrage.ts`) juge la mission à naître avec le MÊME `analyser` que le
      D+ ordinaire. Contrat signé, vigilance d'un sous-traitant (règle 51),
      autorisation de travail, accord du n+1 bloquent ; SIRET, ordre de
      mission, EC1 d'un freelance sont des rappels (règle 63). Sans D+ coché,
      la mission naît « à démarrer » et seuls les passages Propal → RH+ sont
      jugés. Les EC sautés se journalisent (`etapesSautees`), aucun entretien
      fictif.
    - **UNE DATE PAR ÉTAPE** (R+, RH+, D+), aujourd'hui par défaut, le passé
      permis, jamais le futur : besoin, CV envoyé, RT et R+ prennent la date
      du R+, Propal et RH+ celle du RH+, le D+ et l'OUVERTURE du compte celle
      du démarrage (`ecrireDPlus(…, { ouvertLe })`). Une reprise ne gonfle
      donc pas le mois en cours.
    - **UNE REPRISE EST SILENCIEUSE** (règles 29, 30, 69) : seul un R+ daté
      AUJOURD'HUI part sur le bus (et peut se montrer en ouverture de compte) ;
      daté dans le passé, rien en direct, rien au rattrapage d'un écran
      endormi (`rPlusDepuisLe` ne rejoue que les R+ datés le jour de leur
      écriture), aucune célébration à l'auteur ; le D+ n'annonce jamais rien.
    - **LES DOCUMENTS APRÈS, JAMAIS BLOQUANTS** (`lireDocumentsDuPlacement`) :
      PTF depuis le besoin, ordre de mission pour un salarié, contrat par la
      bibliothèque (CDI → Payfit, `etapeHorsCrm`), générés par les services
      ordinaires en BROUILLON ; « Aucun modèle déposé » est dit, jamais tu.
    - Rien en « voir comme » (`exigerDroit`). `tests/services/placement-eclair.test.ts` ;
      `npm run test:ecrans` (contrôle 115).

92. **Comment un candidat est arrivé n'est pas d'où il vient** (décision de
    Louis du 21/12/2026). `Candidat.typeAcquisition` — `ANNONCE` (il a
    répondu à une annonce), `SOURCING` (on est allé le chercher),
    `NON_PRECISE` par défaut (`TYPES_ACQUISITION`, `referentiels.ts`, aucune
    reprise devinée, migration additive `type_acquisition_candidat`) — est
    ORTHOGONAL à la source (l'outil, règle 72) : une annonce LinkedIn est
    « LinkedIn » ET « Annonce ». Choisi en puces au sourcing éclair (« Arrivé
    par »), modifiable sur place (`modifierChampCandidat`, journalisé, jamais
    en « voir comme »), repris par l'import dans une fiche « Non précisé »
    SEULEMENT (règle 5). Il se ventile là où « Par source » se lit
    (`lireOriginesEtSources`, `tableauParTypeAcquisition`, pur, mêmes faits :
    les deux totaux de sourcés sont égaux, règle 21).
    `tests/services/type-acquisition.test.ts` ; `npm run test:ecrans`
    (contrôle 120).

93. **Une référence de candidat est une fiche légère, appelée avec son
    accord, et ce n'est pas de la prospection** (décision de Louis du
    21/12/2026, `ReferenceCandidat`, `services/references-candidat.ts`,
    migration additive `references_candidats`).

    - **AU NIVEAU DU CANDIDAT** : nom, relation, téléphone, email, statut
      (`STATUTS_REFERENCE` : À prendre, Prise, Pas de réponse, À relancer),
      note, accord, prise par / le, contact lié. Se lit comme la fiche
      (règle du vivier), s'écrit avec le droit de la MODIFIER
      (`exigerDroitSurFiche`, jamais en « voir comme »), journalisée (objet
      `REFERENCE_CANDIDAT`), archivée, jamais supprimée (règle 8).
    - **L'ACCORD AVANT L'APPEL** : tout statut autre que « À prendre » exige
      `accordReference = OUI` sur la référence (règle 43). **JAMAIS VERS UN
      OPPOSÉ** (règle 4) : `refusSiReferenceOpposee` lit les empreintes
      (illisibles = refus) et les contacts opposés en base, par adresse ou
      numéro, à l'ajout, à la correction et à chaque appel.
    - **CONSIGNER L'APPEL** (`changerStatutReference`) écrit le statut et une
      note DATÉE sur la référence — AUCUN échange : rien ne réserve un
      contact (règle 54), rien ne compte en cold call.
    - **CONVERTIBLE, JAMAIS D'OFFICE** : à la prise, le service rend
      `suggererContact` et l'écran propose « Créer un contact »
      (`creerContactDepuisReference`, par `preparerCreationContact` :
      dédoublonnage, opposition) ou « Lier à un contact existant »
      (`lierReferenceAContact` : un contact visible, non opposé ; rien
      n'est écrit sur lui). Les deux restent offerts à tout moment.
    - **« RÉFÉRENCES À PRENDRE »** : `lireReferencesAPrendre`, calculé à
      l'affichage (règle 20) — les références « À prendre » ou « À relancer »
      des candidats dont je suis le PORTEUR —, famille `REFERENCES` de Ma
      journée (`FAMILLES_SUIVI`) et séance `/candidats/references` (Ma
      journée, ⌘K, aucune entrée de menu, règle 34). Prise ou « Pas de
      réponse », elle disparaît.
    - **RGPD** : données d'un TIERS — anonymisées avec le candidat
      (`rgpd-candidats.ts`, journal compris), rendues par son export sans le
      nom ni les coordonnées du tiers, masquées à la suppression définitive ;
      `REFERENCES_A_UN_UTILISATEUR` porte ses trois colonnes.
    - `tests/services/references-candidat.test.ts` ; `npm run test:ecrans`
      (contrôle 121).

94. **Un contact n'est JAMAIS dans deux campagnes Flunter à la fois, et un
    contact déjà rencontré n'est jamais rappelé à froid** (conditions
    absolues de Louis, 21/12/2026 ; elles complètent les règles 25, 54, 79,
    80 et 87 — « seule l'opposition refuse » s'y lit avec ces deux exceptions).

    - **L'EXCLUSIVITÉ À L'ENVOI** (`services/campagnes-exclusives.ts`) :
      `campagnesFlunterAilleurs` est la SEULE vérification (règle 21) — « dans
      une campagne » = une ligne `membres_campagnes_flunter` sans `retireLe`,
      l'état même que tiennent envoi, retraits et sorties ; rien de stocké à
      part (règle 20). `envoyerListeAFlunter` RÉSERVE la place de chaque
      contact AVANT de parler à Flunter (`reserverPlaceDansLaCampagne` : une
      transaction, verrou `pg_advisory_xact_lock` par contact, vérification,
      ligne de membre) et la REND si Flunter refuse. **C'EST UNE GARANTIE DU
      CODE, PAS UNE CONTRAINTE DE LA BASE** : deux envois simultanés se
      sérialisent sur le verrou, donc pas de course ENTRE EUX ; elle ne tient
      que parce que ce fichier est la SEULE porte d'entrée dans une campagne
      (`tests/architecture.test.ts` refuse toute autre création ou remise en
      campagne). Un index unique partiel (`contactId` où `retireLe` est vide)
      la porterait en base, mais la base réelle peut déjà contenir des doublons
      d'avant la règle : `scripts/sql/doublons-campagnes-flunter.sql` les
      compte, l'index se pose quand il rend zéro. SEULES LES CAMPAGNES ACTIVES
      RETIENNENT : un membre d'une campagne terminée, remplacée ou qui ne doit
      plus le porter (`membresASortir`) en sort d'abord, puis la place se
      redemande. Premier arrivé garde le contact ; les suivants
      l'écartent, code `CAMPAGNE_AILLEURS`, motif « Déjà dans la campagne de X
      (liste « Y ») ». Les campagnes REMPLACÉES de la liste rendent leurs
      contacts au premier lot, avant le remplissage. On déplace un contact en
      le retirant de A (ou par « Répartir entre BM ») ; changer le BM d'une
      liste n'y touche pas.
    - **DÉJÀ RENCONTRÉ = MEMBRE D'UNE LISTE DE RÔLE `DEJA_RENCONTRE`**
      (règle 79), lu par `contactsDejaRencontres` (`reservations.ts`) — on ne
      recalcule jamais « a-t-il un P+ ». Il passe par la porte unique
      `blocagesDeDemarchage` (règle 54), option `destination` : DONNÉE, la
      porte écarte (type `DEJA_RENCONTRE`) — sauf quand la destination est
      elle-même une liste « Déjà rencontré », la relance tiède de son BM.
      Absente (fiche, doublon, import des appels, intelligence de compte),
      rien n'est écarté : sa fiche reste ouverte et appelable. Le Mode appel
      (`selectionnerProspects`, donc « À recontacter » et l'export aussi)
      passe la destination de son filtre « Liste » ; l'envoi Flunter celle de
      la liste envoyée (`reservationsIgnorees` : la liste part toujours en
      entier pour le reste, règle 25). **LA RELANCE TIÈDE LES GARDE**
      (correction du 21/12/2026) : « À recontacter » de Ma journée et son
      « Appeler » sont une session de RELANCE (`FiltresBase.relance`,
      `?relance=1`, posée par `filtresARecontacter`) — destination tiède,
      comme une liste « Déjà rencontré ». Seule la prospection FROIDE les
      écarte : Mode appel ordinaire, envoi Flunter, composition d'une liste.
      **RENCONTRÉ APRÈS LE LANCEMENT** : `membresASortir`
      (`flunter-sorties.ts`) compte un déjà rencontré dans une campagne
      FROIDE parmi les membres à sortir, et `creerActivite` appelle
      `retirerDeFlunterApresSortie` après tout P+ (fiche, Mode appel, RDV
      Flunter ou Outlook confirmé) : il quitte la campagne tout de suite, reste
      dans la liste du CRM (règle 79) ; une panne de Flunter laisse le retrait
      « à faire », rattrapé au prochain envoi ou à la relecture automatique.
    - **À LA COMPOSITION** (`refusDeComposition`, la même lecture) : un
      déjà rencontré est un BLOCAGE DUR, comme l'opposé (« Ajouter quand
      même » ne le lève pas), sauf vers une liste « Déjà rencontré » ;
      « Exclure ceux déjà dans une autre campagne Flunter »
      (`exclureDansAutreCampagne`) est une CASE cochée par défaut, qui ne
      compte que les campagnes VIVANTES (liste non terminée, campagne non
      remplacée) hors de la liste visée et, dans un déplacement, de celle
      qu'on quitte (`sortantDe`). Toute porte passe la liste visée
      (`listeId`).
    - **À L'ÉCRAN** : le panneau « Ce que la liste écarte » porte « Déjà
      rencontrés — toujours exclus » ; le bilan d'envoi GROUPE les écartés par
      code (`grouperEcartes`, `src/lib/flunter/lots.ts`), les deux garanties
      en tête ; le Mode appel compte « N déjà rencontrés » parmi les non
      affichés. L'onglet Contacts de Comptes & contacts filtre par RÉGION
      (`?region=`, `filtresContactsDeLAdresse`, `clauseRegions` — la règle du
      Mode appel, rien de dupliqué), page, export et listes compris.
    - `tests/services/flunter-exclusivite-deja-rencontre.test.ts` ;
      `npm run test:ecrans` (contrôle 125).

95. **Le département d'un contact : son code postal, sinon le siège de son
    compte** (lot « Territoires », partie A, 21/12/2026). `Contact.codePostal`
    (cinq chiffres ou vide, Zod `codePostalOptionnel`, migration additive
    `code_postal_contact`) — ni `localisation` (texte libre) ni
    `departement` (le MÉTIER). Rien de dérivé n'est stocké :
    `departementDuContact` et `regionDuContact` (`src/lib/regions.ts`, purs)
    lisent le code propre, sinon le siège (un code propre hors métropole ne
    retombe PAS sur le compte) ; leurs jumeaux SQL `clauseDepartementsContact`
    et `clauseRegionsContact` sont confrontés par un test. Les filtres Région
    et Département (`?dep=`, `ListeChoix` multiple) du Mode appel et de
    l'onglet Contacts, l'étiquette de région, l'export (colonnes « Code
    postal », « Département » après « Sociétés ») et la réservation
    territoriale (règle 96) les lisent. Saisi au formulaire et sur place
    (`CHAMPS_CONTACT_SUR_PLACE`), journalisé, vidé à l'anonymisation, rendu
    par l'export RGPD. L'import lit la colonne « Code postal du contact »
    (un « Code postal » seul reste celui du siège), sinon un code UNIQUE dans
    la localisation (`codePostalDansUnTexte`) ; vide plutôt qu'inventé, et
    jamais un code saisi remplacé (règle 5).
    `tests/services/departement-contact.test.ts` ; `npm run test:ecrans`
    (contrôle 126).

96. **Une zone réservée est une PRIORITÉ, pas une prison** (lot
    « Territoires », partie B, 21/12/2026). Dans une société, un département
    se réserve à UN Business Manager (`reservations_territoire`, index unique
    PARTIEL sur (société, département) actifs, migration additive) — réglé
    dans Administration › Territoires par `REPARTIR_SES_COMPTES`, à une
    personne active de son équipe et de la société (`fixerTerritoireDuBm`,
    `services/reservations-territoire.ts`), journalisé (objet
    `RESERVATION_TERRITOIRE`), retiré (`retireLe`), jamais supprimé ; un
    département déjà à un autre BM est REFUSÉ et nommé. Stocké au
    département, montré en ZONES (`zonesDe`, `src/lib/territoires.ts` :
    région entière, ancienne région entière, sinon le département).
    Le contact se situe par `departementDuContact` (règle 95). La porte
    UNIQUE `blocagesDeDemarchage` (règle 54) l'écarte — type `TERRITOIRE`,
    motif « Réservé à Alexis Martin — Occitanie » — de la prospection FROIDE
    seulement (une `destination` non tiède : Mode appel, envoi Flunter jugé
    pour le BM de la LISTE, `appelantId`) ; à la composition d'une liste,
    c'est une CASE cochée par défaut (« Exclure les zones réservées à un
    autre Business Manager », règle 80). Jugement pur
    `territoireReserveAUnAutre` : rien pour le réservataire, rien si le
    contact ou son compte est attribué à l'appelant (règle 29), rien pour un
    département libre ou illisible ; seules comptent les réservations des
    sociétés du contact que l'appelant porte. Calculé à la lecture (règle
    20). Un BADGE, jamais un masquage : la fiche le dit
    (`lireTerritoireDuContact`), le Mode appel compte « N dans la zone
    réservée à … » parmi les non affichés, et qui voit les réservés
    (`VOIR_CONTACTS_RESERVES`) appelle avec le badge. Une fiche, un doublon,
    une relance tiède ne sont jamais arrêtés.
    `tests/territoires.test.ts`, `tests/services/reservations-territoire.test.ts` ;
    `npm run test:ecrans` (contrôle 127).

97. **Un BM voit les contacts de sa société ; il ne voit les COORDONNÉES
    que des siens et des libres** (lot « Territoires », partie C,
    21/12/2026). Dans Comptes & contacts, un contact suivi par un collègue
    se LISTE (nom, poste, entreprise, « Suivi par », règle 17) et sa fiche
    montre un résumé — poste, métier, séniorité, entreprise, département,
    qui le suit, et les missions EN COURS de son compte en résumé (société,
    consultant, intitulé ; ni chiffre ni date, comme `lireMissionsDuGroupe`) —
    avec « Demander l'accès ». La frontière des sociétés ne bouge pas (règles
    32, 81). Email, fixe, mobile (et LinkedIn, notes, colonne générée de
    recherche, qui recopie l'email) ne partent que si
    `coordonneesVisiblesPour` (`services/coordonnees-contacts.ts`, jugement
    pur `voitLesCoordonnees`) le dit : sa fiche (`contactVisible`, accès
    partagé compris), ou un LIBRE (`CLAUSE_CONTACT_LIBRE`) que personne hors
    de sa ligne n'a rencontré (liste « Déjà rencontré » d'un autre BM, règle
    79) ; un client qui n'est pas à lui ne l'est jamais. UNE décision, lue par
    `listerContacts` (donc l'écran, l'export et l'API `chercher_contacts`),
    `lireFicheContact` (`coordonneesMasquees`, API `lire_contact`),
    `lireResumeContactAilleurs` (qui ne SÉLECTIONNE aucune coordonnée), la
    carte (`lireProspect`) et la liste (`decrireLignesAppel`) du Mode appel,
    et l'export de la sélection (`detaillerProspects`) — par UNE application,
    `selonLeLecteur`, comme un salaire (règle 19), jamais par l'écran. Le
    masque (`masquerCoordonnees`, `services/masque-coordonnees.ts`, importé
    par ce seul fichier — un test le vérifie) vide les champs connus PUIS
    BALAIE : tout autre champ texte qui contient l'email, le profil LinkedIn
    ou un numéro du contact est vidé aussi — un champ dérivé de demain ne fuit
    pas. Un test cherche « @ » et tout numéro dans la ligne d'API et d'export
    d'un contact masqué. LA RECHERCHE SUIT LE MASQUE : un mot à « @ » ne fait
    pas remonter un contact dont on ne voit pas les coordonnées
    (`clauseRechercheEmailSelonLecteur`, même décision ; au-delà de 5 000
    candidats, repli sur ses fiches) — Comptes & contacts, ⌘K, API, Mode
    appel. Son nom le trouve toujours ; le dédoublonnage (`verifierEmailLibre`)
    dit toujours « déjà pris, suivi par X ». L'ÉCRITURE reste cloisonnée
    (`exigerDroitSurFiche`). Une nouvelle lecture qui rend les coordonnées
    d'un contact passe par cette décision. `tests/services/coordonnees-contacts.test.ts` ;
    `npm run test:ecrans` (contrôle 128).

98. **L'auteur d'un échange ne change que par un geste réservé, et le contact
    suit** (décision de Louis du 23/12/2026, `reassignerAuteurActivite`,
    `services/activites.ts`). Un rendez-vous consigné par qui importe un panel
    au lieu du vrai BM se RECRÉDITE : permission RÉSERVÉE
    `REATTRIBUER_ACTIVITES` (règle 61 : COSMIC FOUNDER, Founder, Admin CRM ;
    migration additive `reattribuer_activites`), par `exigerPermission`, donc
    jamais en « voir comme », puis le droit de modifier le CONTACT de
    l'échange (`exigerDroitSurFiche`, l'échange lui-même s'il n'a pas de
    contact). Le nouvel auteur est un utilisateur ACTIF de son équipe
    (`refusHorsEquipe`, la cascade de la règle 29) ; un échange ou un contact
    archivé est refusé. Dans UNE transaction, journalisés : l'auteur ; pour un
    P+, le contact entre dans « Déjà rencontré » du nouvel auteur
    (`rangerDansDejaRencontre`, règle 79) et sort de celle de l'ancien
    (`sortirDeDejaRencontre`, `services/listes.ts`) — sauf si l'ancien garde
    un autre P+ avec lui —, puis quitte Flunter après le commit
    (`retirerDeFlunterApresSortie`) ; un contact SANS porteur reçoit le nouvel
    auteur (règle 29), un porteur existant ne bouge jamais ici. Les
    indicateurs et la réservation (règles 21, 54) suivent seuls, à la lecture.
    `modifierActivite` ne touche toujours pas à l'auteur (règle 82). HORS de
    l'API, avec son menu `auteursPossibles` (`null` sans la permission) —
    `tests/architecture.test.ts` les nomme. À l'écran, « Changer l'auteur »
    sur la ligne de l'historique (`JournalActivite`, fiches contact, compte,
    besoin, candidat), une `ListeChoix` des personnes que le service
    accepterait. `tests/services/auteur-activite.test.ts` ; `npm run
    test:ecrans` (contrôle 134).

99. **Un recrutement chez un client n'est jamais un besoin, et son fee est un
    CA à part** (décisions de Louis du 23/12/2026). Un client recrute EN
    INTERNE un candidat que nous lui présentons (chasse de tête) :
    `RecrutementClient` (`recrutements_clients`, migration additive
    `recrutement_client_mail_no_go`), service `services/recrutements-clients.ts`.

    - **UN OBJET À PART** : client, qui recrute (contact du client), poste,
      fourchette (centimes, règle 27), candidat présenté, statut (`EN_COURS`,
      `RECRUTE`, `ABANDONNE`) et étape légère (`PRESENTE`, `ENTRETIEN`) —
      jamais le funnel RT / R+ / CV. Le porteur est `proprietaireId` (le BM),
      la société `entite`. Il se lit par la pyramide de son porteur et sa
      société, JAMAIS par un accès partagé (`filtreRecrutementsClients`,
      `estDansSonPerimetre(…, "RECRUTEMENT_CLIENT")`) ; il s'écrit par
      `exigerDroitSurFiche` (rien en « voir comme »), journalisé (objet
      `RECRUTEMENT_CLIENT`), archivé, jamais supprimé.
    - **ZÉRO STATISTIQUE, PAR CONSTRUCTION** : aucun compteur (entonnoir,
      recrutement, objectifs, point hebdo, grille) ne lit la table —
      `tests/services/recrutement-client.test.ts` nomme les SEULS fichiers qui
      y touchent ; un nouveau lecteur doit y être ajouté, avec sa raison.
    - **LA VICTOIRE** (`conclureRecrutementClient`) : salaire d'embauche et
      pourcentage de fees (CENTIÈMES de point, « 18,5 » → 1850), date jamais
      future. Le candidat passe « Recruté chez le client » (`RECRUTE_CLIENT`,
      jamais consultant, freelance ni porté — un statut qui ne se pose JAMAIS à
      la main, `STATUTS_CANDIDAT_NON_SAISISSABLES`) dans la même transaction,
      comme une conséquence. AUCUNE mission, aucun positionnement (règle 18).
      Refusé pour un candidat en mission chez nous.
    - **LE CA RECRUTEMENT** : `feeDuRecrutement` (`src/lib/recrutements-clients.ts`,
      pur, le seul calcul) = salaire × %, un arrondi, payé en UNE fois à la
      date du recrutement. `lireChiffresFinanciers` le rend à part
      (`caRecrutementCentimes`, `recrutementsConclus`), attribué au PORTEUR
      (mêmes filtres de société, d'agence, de comptes, de candidats), JAMAIS
      ajouté au CA réalisé, facturé ou prévisionnel ; `lireCaEstime` aussi
      (carte « CA recrutement » de Finance). **AUCUN DOUBLE COMPTE AVEC
      QONTO** : le fee n'est jamais écrit dans `factures_clients` ; une
      facture Qonto de ce fee, sans mission, reste « non affectée » dans le CA
      facturé, jamais rapprochée d'office.
    - **À L'ÉCRAN** : un ONGLET « Recrutement » de Besoins & RT
      (`?onglet=recrutement`, `ONGLETS_BESOINS`, plan du site), aucune entrée
      de menu (règle 34) ; sa création passe par le choix de la règle 100
      (`/besoins/recrutements/nouveau`) et sa fiche (`/besoins/recrutements/[id]`).
      La fiche candidat porte DEUX boutons séparés, « Besoin de prestation »
      (positionner) et « Recrutement » (le choix, candidat emporté). Une
      MENTION, sans chiffre, sur le client et le candidat (« Recrutement — X
      recruté par Y », `lireMentionsRecrutement`).
    - **LE VARIABLE N'EN SAIT RIEN** : rien n'est calculé ni branché ; le
      recrutement reste identifiable (porteur, date, statut) pour une future
      prime forfaitaire.
    - **RGPD** : anonymiser le candidat vide les notes (journal compris), garde
      le fait et le fee ; l'export du droit d'accès rend ses recrutements
      (salaire d'embauche selon la règle 19).
    - **ET DEUX PETITES CHOSES DU MÊME LOT** : le « Profil recherché » d'un
      besoin est une grande zone de texte (le champ `competences`, plusieurs
      lignes ; la correspondance lit virgules et retours à la ligne). Un
      candidat en no go (`ECARTE`) offre « Ouvrir le mail » : un `mailto:`
      pré-rempli (`lienMailNoGo`, `src/lib/mail-no-go.ts`, pur) depuis un
      MODÈLE (`modeles_mails_no_go`, Administration › Modèles de mail no go,
      permission `GERER_MODELES_MAILS` — Founders et Admin CRM —, journalisés,
      objet `MODELE_MAIL_NO_GO`) avec {prénom}, {poste} (dernier besoin où il
      a été présenté, sinon son poste) et {entreprise} (sa société du groupe).
      LE CRM N'ENVOIE RIEN (règle 25). **EN UN GESTE DEPUIS LE 24/12/2026**
      (décision de Louis, qui retire « Marquer comme envoyé ») : OUVRIR le mail
      pose seul la trace « mail de no go ouvert le … par … »
      (`tracerMailNoGoOuvert`, `services/mails-no-go.ts` — « ouvert », jamais
      « envoyé » : le CRM ne sait pas s'il est parti), dans la colonne d'avant
      (`mailNoGoEnvoyeLe` / `…ParId`, valeur inchangée, règle 14 ; seul le
      libellé journalisé change). Sur un candidat en recrutement (en process,
      en veille), « Écarter et répondre » (`ecarterEtRepondre`) vérifie tout
      (droit, adresse, modèle) puis écarte par le chemin ORDINAIRE
      (`changerStatutCandidat` — ses droits, son journal ; aucun chemin
      parallèle) et pose la même trace ; un candidat déjà écarté garde la carte
      « Ouvrir le mail ». Un modèle : le geste agit ; plusieurs : on choisit sur
      place, aucun par défaut ; aucun : le geste le dit et mène à Administration
      › Modèles de mail no go. Droit de modifier la fiche
      (`exigerDroitSurFiche`) : en « voir comme », ni bouton ni trace, un simple
      lien `mailto:` qui n'écrit rien. `tests/services/recrutement-client.test.ts` ;
      `npm run test:ecrans` (contrôles 138 et 141).

100. **Créer un besoin : UN point d'entrée, un choix qu'on ne peut pas
     confondre** (décision de Louis du 24/12/2026, `src/lib/choix-type-besoin.ts`,
     page `/besoins/creer`). Une PRESTATION (règles 18, 33) et un RECRUTEMENT
     chez un client (règle 99) restent deux objets séparés — aucun modèle,
     service, droit ni onglet de liste n'a changé ; seule l'ENTRÉE change.
    - **TOUT LIEN DE CRÉATION MÈNE AU CHOIX** (`ADRESSE_DU_CHOIX`,
      `adresseDuChoix`, qui emporte le compte ou le candidat d'où l'on vient) :
      l'action principale « Créer un besoin » de Besoins & RT (les deux
      onglets, état vide compris), ⌘K (`ALLER_A`), la bulle d'actions, la
      fiche et la préparation d'un compte, le bouton « Recrutement » de la
      fiche candidat. Seul `choix-type-besoin.ts` nomme les deux formulaires
      (`adresseDuFormulaire`), avec leur type (`?type=prestation`,
      `?type=recrutement`) ; un formulaire ouvert sans le bon type RENVOIE au
      choix (`formulaireOuvertParLeChoix`, `redirect`) — un lien écrit demain
      à côté tombe sur le choix, jamais sur un type « par défaut ». Le contrôle
      140 refuse tout autre lien littéral vers un formulaire dans `src/`.
    - **DEUX CARTES DÉCRITES, RIEN DE PRÉ-COCHÉ** (`CarteTypeBesoin`,
      `src/components/besoins/type-de-besoin.tsx`, textes dans
      `DESCRIPTION_DES_TYPES`) : titre, « c'est quoi », « ce que ça fait »
      (les stats) ; prestation en jetons `marque`, recrutement en `dore`
      (règle 1). Ni menu déroulant, ni case, ni carte marquée.
    - **LE TYPE SE LIT EN PERMANENCE** (`BandeauTypeBesoin`, `data-type-besoin`) :
      en tête des deux formulaires (« BESOIN DE PRESTATION » / « RECRUTEMENT —
      LE CLIENT EMBAUCHE LE CANDIDAT ») et des deux fiches. Il ne se change pas
      depuis le formulaire. **AUCUNE CONVERSION** d'un type vers l'autre : une
      erreur s'archive et se recrée (sinon le risque de fuite dans les stats
      reviendrait).
    - Hors de cette porte, et voulu : le placement éclair (règle 91), l'API
      (`creer_besoin`) et les créations implicites d'un rendez-vous créent un
      besoin de PRESTATION par leur propre flux ; aucun ne crée de recrutement.
    - `npm run test:ecrans` (contrôle 140 : les entrées, les deux cartes sans
      pré-sélection, chaque formulaire et son bandeau, les renvois au choix,
      aucun lien direct dans le code, un recrutement créé par ce chemin hors de
      tout compteur, le type sur les deux fiches) ; le contrôle 138 reste vert.

101. **La disponibilité d'un candidat se dit en DÉLAI ; une date précise
     prime quand elle est connue** (décision de Louis du 29/12/2026,
     `src/lib/disponibilite.ts`). `Candidat.delaiDisponibilite` — Immédiate ·
     Sous 1 mois · Sous 3 mois · Sous 6 mois · Au-delà de 6 mois
     (`DELAIS_DISPONIBILITE`, avec leurs `jours`) — est l'entrée principale
     (fiche, liste, formulaire, sourcing éclair, « débloquer » de l'EC1) ;
     `disponibleLe` reste la date PRÉCISE, facultative. Migration additive
     `20261231500000_disponibilite_delai_nationalite`.
     - **UNE DATE INDICATIVE, JAMAIS INVENTÉE** : `disponibiliteDe` rend la
       date précise, sinon le JOUR DE SAISIE du délai
       (`delaiDisponibilitePoseLe`, posé par le service — `poseDuDelai` —
       quand le délai CHANGE, jamais reçu) + ses jours, marquée
       `approximative` (« ≈ » à l'écran, « vers le » dans une raison) ; sans
       l'un ni l'autre, AUCUNE date — ni aujourd'hui, ni zéro. Compter depuis
       la saisie garde la date stable d'un jour à l'autre. « Au-delà de 6
       mois » se lit « ≈ pas avant le ».
     - **ÉCRITE DEUX FOIS, CONFRONTÉE** : `clauseDisponibleAvant` (SQL : la
       date précise, OU saisie ≤ limite − jours) pour les listes, et
       `disponibleAvant` en mémoire ; un test les compare sur les mêmes
       fiches. Le filtre « disponible sous 30 / 90 jours », le tri et
       l'affichage du suivi, les correspondances d'un besoin (règle 59), les
       valeurs par défaut du R+, le tableau de recrutement et le texte envoyé
       à Claude les lisent ; aucune lecture de `disponibleLe` seul pour juger
       une disponibilité. Le rappel de l'EC1 se lève par un délai OU une date
       (`disponibiliteRenseignee`). L'intercontrat et le staffing (« disponible,
       puis pris le JJ/MM », règle 19) se calculent sur les missions, inchangés.
     - L'import lit un délai (« Immédiate », « ASAP », « sous 3 mois »,
       « 6 mois ») comme un délai et une date comme une date
       (`lireDisponibilite`) ; un délai complété part du jour de l'import.
     - `tests/services/disponibilite-delai.test.ts` ; `npm run test:ecrans`
       (contrôle 142).

## Avant de livrer

```bash
npm run typecheck && npm run lint && npm test && npm run test:import && npm run build && npm run test:ecrans
```

Les tests ont besoin de la base locale : `npm run db:local` d'abord. `npm test`
tourne sur la base `vectio_test` du conteneur, dont il recrée la structure,
jamais sur la base de développement. `tests/architecture.test.ts` vérifie
mécaniquement les règles 1, 7, 8, 9, 15, 16, 17, 21, 22, 23, 24, 25, 26, 27, 28, 31, 32, 34, 39, 41, 43, 46, 52, 53 et 64 (et `tests/plan-du-site.test.ts`, les points d'accès de chaque page ; `tests/mise-en-ligne.test.ts` et `tests/interrupteurs.test.ts`, la règle 40) :
s'il échoue, ce n'est pas le test qu'il faut corriger. Il lit le code SANS ses
commentaires — un mot écrit dans un commentaire a déjà suffi à faire passer un
test que le code ne respectait pas. Les entrées de test sont minimales, comme
le sont les appels de l'API : un champ facultatif ABSENT doit être accepté au
même titre qu'un champ vide.

`npm run test:ecrans` est la réponse mécanique au paragraphe suivant : il
ouvre chaque écran de l'application RÉELLE et vérifie ce qu'elle affiche. Il
se sert du serveur de développement s'il tourne, sinon il démarre la version
construite — d'où sa place en dernier. Il ne vérifie jamais une VALEUR, qui
changerait au prochain jeu de démonstration, mais un INVARIANT : un total non
nul n'a jamais un détail vide, la marge réelle reste masquée dans CHAQUE ligne
de comparaison, une vue ne s'obtient pas en tapant son adresse. Chacun de ces
contrôles a été vérifié dans les deux sens — on casse le code, il devient
rouge. Un contrôle qui ne sait pas devenir rouge ne prouve rien.

**Et pourtant les tests ne suffisent pas.** Chaque écran du lot 7 a été ouvert
dans un navigateur après ses tests, et sept défauts n'étaient visibles que là :
une fonction fléchée passée à un composant client, une règle de rapprochement
qui n'attachait rien, un nom légal qu'aucune proposition ne retrouvait, un
filtre de factures écrit deux fois, un total dont le détail affichait « aucune
facture », une fenêtre de comparaison à cheval sur deux mois, et une vue de
direction atteignable en tapant son adresse. Tous ont ensuite reçu un test de
non-régression. La suite verte dit que le code fait ce qu'on lui a demandé,
pas que l'écran dit la vérité.

## Pièges connus

- Un enfant direct du conteneur flex de `layout.tsx` a besoin de `shrink-0`,
  sinon il est écrasé quand le contenu dépasse la hauteur de l'écran.
- La base de développement tourne dans Docker : sans `npm run db:local`, toute
  commande Prisma échoue sur un refus de connexion, ce qui ressemble à tort à
  un problème de configuration.
- `docker compose down -v` supprime le VOLUME, donc la démo ET la base
  réelle du Mac de Louis d'un coup. Sur ce poste, `npm run db:local:arret`
  (sans `-v`), jamais autre chose ; la sauvegarde quotidienne est le filet.
- Après `npm run base:reelle` ou `base:demo`, l'application reste branchée sur
  l'ANCIENNE base jusqu'à ce qu'on relance `npm run dev` (`db.ts` garde sa
  connexion sur `globalThis`). Le badge de base interroge donc la connexion
  (`src/lib/base-active.ts`), jamais le `.env` — qui, lui, a déjà changé.
- Un script lancé par **launchd** ne peut pas LISTER un dossier OneDrive
  (« Operation not permitted »), mais peut y écrire un fichier nommé ; et il
  ne peut pas supprimer un fichier qu'une autre application (le Terminal) y a
  créé. D'où l'index local de `scripts/sauvegarde/commun.sh` et la rotation
  qui tolère un refus. `2>/dev/null` avait masqué le premier : la sauvegarde
  automatique se croyait sans sauvegarde et en refaisait une à chaque passage.
- Dans un script shell lancé hors terminal (locale C), `"$NOM…"` colle le
  premier octet de « … » au nom de la variable (« unbound variable ») : écrire
  `${NOM}` devant tout caractère non ASCII.
- Lucide v1 ne fournit plus les logos de marque : voir
  `src/components/ui/icone-linkedin.tsx`.
- PostgreSQL tient compte de la casse là où SQLite l'ignorait : une recherche
  écrite `{ contains: q }` ne retrouve plus « SOCIETE GENERALE ». Passer par
  `contientTexte()`.
- Un tri `orderBy: { nom: "asc" }` dépend de la collation de la base. Le
  conteneur local utilise la même qu'Azure (`en_US.utf8`) : ne pas remplacer
  l'image Debian du `docker-compose.yml` par une variante Alpine, qui trierait
  en ordre binaire.
- Les sessions parallèles de Claude Code créent leurs copies de travail dans
  `.claude/worktrees/`, À L'INTÉRIEUR du dépôt. ESLint et `tsconfig.json`
  excluent `.claude/` : sans cela, le lint analyse le build des autres copies
  et remonte des milliers d'erreurs qui ne sont pas les nôtres.
- Les tons de badge suivent la palette du thème actif. Ne jamais colorer un
  badge d'entité : « MISTRAL » s'afficherait en vert dans le thème CONSULTING.
  Les entités ont le ton « neutre », le libellé porte l'information.
- Le clic sur le logo change d'entité ET rafraîchit les données
  (`router.refresh()`) : les listes filtrées par portée doivent suivre.
- Après un `prisma generate` (nouveau modèle, nouveau champ), **redémarrer**
  `npm run dev` : le client Prisma est gardé en mémoire entre deux
  rechargements, et l'ancien ignore les nouveaux modèles (`db.candidat` vaut
  `undefined`).
- En SQL, `NOT (condition)` sur une colonne vide vaut NULL, pas VRAI : un
  `NOT: { … }` Prisma qui touche une date facultative fait disparaître les
  lignes où elle est vide. Calculer l'ensemble à exclure, puis l'écarter
  (`id: { notIn: … }` ou un filtre en mémoire) — voir `listerConservation`.
- Une action serveur refuse par défaut tout envoi de plus d'1 Mo :
  `experimental.serverActions.bodySizeLimit` de `next.config.ts` est relevé à
  16 Mo pour les imports (15 Mo) et les CV (10 Mo). Un test le vérifie.
- Un menu déroulant de modification doit conserver la valeur actuelle même si
  elle est archivée (paramètre `conserver` de `src/lib/options-formulaire.ts`),
  sinon enregistrer la fiche la détache silencieusement.
- Le SDK MCP passe aux outils des valeurs DÉJÀ TRANSFORMÉES par le schéma Zod
  qu'on lui donne. Un service qui attend `"2026-10-18"` recevrait alors un
  `Date`, et le refuserait. Les outils décrivent donc leur entrée sans la
  transformer : `z.any().meta(jsonSchema)` (`src/lib/mcp/schema.ts`).
- `RouteContext<"/api/...">` n'existe qu'après la génération de types de Next
  (`next dev`, `next build`, `next typegen`) : sur un dépôt fraîchement cloné,
  `npm run typecheck` échoue dessus. Écrire le type du contexte à la main.
- Une différence en JOURS se calcule en jours civils (`joursEntre`,
  `src/lib/missions.ts`), jamais en millisecondes divisées : à l'heure d'été,
  une journée fait 25 heures, et « dans 40 jours » s'affiche 41 le lendemain.
  Dans l'autre sens, une date qui recule de N jours passe par `reculerDe` :
  `fin − 90 × 24 h` tombe le 2 mars à 23 heures au lieu du 3 mars à minuit,
  et l'alerte est posée un jour trop tôt. Le fuseau des tests est fixé à
  `Europe/Paris` (`vitest.config.mts`) : sans lui, ces régressions ne se
  voient pas sur une machine réglée en UTC.
- **Une lecture partagée par les blocs d'une page passe par `unParRendu`**
  (`src/lib/lecture-par-rendu.ts`, 11/12/2026) : réglages du pilotage et de
  la qualité, calendrier, objectifs, taux de l'entonnoir, dossiers RH, demandes
  d'accès. La CLÉ porte tout ce qui fait la requête ; seules des lectures
  qu'un rendu n'écrit pas y passent. Hors d'un rendu (tests, actions), rien
  n'est mémorisé. Un aller-retour traverse deux nuages : une page de deux
  cents requêtes en paie le prix, même en parallèle (six connexions).
- **L'heure se transmet, elle ne se relit pas** (17/11/2026) : un service
  qui a besoin de l'heure la reçoit (`maintenant = new Date()` en dernier
  paramètre, ou `options.maintenant ?? new Date()`) et la PASSE à ce qu'il
  appelle. Le résultat d'un appel jugeait un rendez-vous « à venir » avec son
  heure, puis `preparerCreationActivite` relisait l'horloge et le jugeait
  « réalisé » : invisible en production (quelques millisecondes), rouge en
  test le jour où l'heure réelle a dépassé celle du rendez-vous figé.
  `tests/architecture.test.ts` compte, fichier par fichier, toute autre
  lecture de l'horloge dans `src/lib/services/` (`HEURE_REELLE_PERMISE`,
  avec la raison de chacune).
- `normaliserVide` (`validations.ts`) ramène `null` à la chaîne VIDE :
  combinée à `.nullable()` sur un champ à format (une date « AAAA-MM-JJ »),
  elle fait REFUSER un `null` légitime — « Certains champs sont invalides »,
  sans dire lequel. Pour « absent = par défaut », passer par une conversion
  vers `null` (`versNull`, schémas du point hebdo).
- Le cookie d'identité posé par l'application est `httpOnly` : dans le
  navigateur de prévisualisation, `document.cookie` ne peut pas changer
  d'identité une fois qu'il existe. `test:ecrans` envoie le cookie
  lui-même, à chaque requête.
- `prisma migrate dev` devient INTERACTIF dès qu'il veut confirmer une
  contrainte d'unicité, et il crée alors parfois plusieurs dossiers pour une
  seule modification. Écrire le SQL à la main dans un dossier daté, puis
  `prisma migrate deploy`, et vérifier `git status` avant de livrer.
- **Une migration n'efface rien** (audit I9) : à partir du 17/11/2026,
  `tests/migrations-additives.test.ts` refuse `DROP TABLE`, `DROP COLUMN`,
  `ALTER TABLE … RENAME`, `DELETE FROM`, `TRUNCATE` et tout changement de
  type sauf vers `TEXT` ou `BIGINT`. Une migration destructrice voulue porte
  `-- destructif-assume : <la raison>`, et se lance après une sauvegarde. Le
  chemin normal : ajouter la nouvelle colonne, recopier, laisser l'ancienne.
- Un 403 de Microsoft Graph est le plus souvent une CONFIGURATION à corriger,
  pas une panne : le code interne (`GraphAccessToTranscriptsDisabled`, par
  exemple) est remonté tel quel par `src/lib/graph/appel.ts` pour qu'on en
  fasse une phrase qui dit où aller cliquer.
- `npx tsx -e "…"` ne rend aucune sortie dans cet environnement : écrire un
  fichier dans le répertoire temporaire, avec `import "dotenv/config"` et le
  code dans une fonction `async` (le `await` de premier niveau n'y passe pas).
- `lireNombre` du noyau d'import termine par un `Math.round` : parfait pour un
  TJM ou une prétention, destructeur pour une facture — « 1 200,50 € »
  devient 1 201, et la somme des lignes ne retombe plus sur le total. Un
  montant passe par `lireMontantCentimes` (`src/lib/finance/valeurs.ts`).
- Un outil de facturation émet au nom LÉGAL — « MERIDIEN TECH SAS » — là où le
  CRM porte le nom commercial, « Méridien Tech ». Sans retirer la forme
  juridique finale (`nomCommercial`, `src/lib/finance/rapprochement.ts`),
  aucune des deux ne contient l'autre et l'écran de rapprochement ne proposait
  RIEN sur le cas le plus courant de tous.
- Une fonction fléchée fabriquée dans un composant SERVEUR ne traverse pas la
  frontière vers un composant client : React la refuse (« Functions cannot be
  passed directly to Client Components »). Une action serveur se lie à sa
  ligne par `.bind(null, …)` avec des arguments sérialisables — voir
  `src/app/pilotage/rapprochement/`. Le typecheck ne l'attrape pas : seul
  l'écran le dit.
- Un paramètre d'URL peut arriver PLUSIEURS FOIS (`a=1&a=2`) : Next le rend
  alors en tableau, et un `Array.isArray(v) ? v[0] : v` écrit sans y penser
  jette tout le reste en silence. C'est ce qui faisait n'afficher qu'un
  indicateur sur trois dans l'explorateur (`lireListe`, lot 9a).
- `lireReferentielLibre` cherche ses synonymes en SOUS-CHAÎNE. C'est un piège
  pour les statuts de facture : « unpaid » contient « paid », donc une facture
  impayée se lirait payée, et du CA facturé deviendrait du CA encaissé. Les
  connecteurs financiers traduisent donc par correspondance EXACTE
  (`STATUTS_FACTURE_RECONNUS`).
- **Une zone de dépôt qui affiche un fichier choisi n'a rien envoyé**
  (03/12/2026). Sur Administration › Modèles de documents, huit zones et un
  bouton « Déposer » à part : des modèles glissés semblaient déposés, rien
  n'était parti, la recette n'en gardait ni ligne ni journal. Une zone seule
  dans une liste dépose DÈS LE CHOIX (`surChoix` → `requestSubmit()`, voir
  `depot-modele.tsx`) ; un formulaire qui demande d'autres champs le dit.
- Un `useState` initialisé depuis une propriété NE SUIT PAS le serveur : il
  garde sa valeur tant que le composant n'est pas remonté. `SelecteurRapide`
  affichait donc un statut périmé après qu'un AUTRE geste de la même ligne
  l'eut changé (le cold call de la vue de prospection). Sur une fiche, où le
  sélecteur est seul à écrire son champ, le défaut ne pouvait pas se voir. Le
  remède est le motif officiel de React — ajuster l'état PENDANT le rendu,
  jamais dans un `useEffect`, qui ajouterait une passe et ferait clignoter
  l'ancienne valeur.
- `optionsDeFiches` est exporté d'un module `"use client"` : l'appeler depuis
  une PAGE fait tomber l'écran en 500 (« impossible d'invoquer une fonction
  client depuis le serveur »). Le serveur passe la donnée brute
  (`OptionSimple[]`), le composant client convertit. Les quinze autres appels
  du projet sont tous dans des composants client, et c'est la convention.
- **Appeler une VRAIE action serveur depuis `npm run test:ecrans`**
  (contrôle 83) : son identifiant se lit dans
  `.next/server/server-reference-manifest.json` (fichier + nom exporté), et
  le corps suit l'encodage de React. Pour `action(id, donnees)` : d'abord les
  champs du FormData préfixés `_1_` (pas `1_`), PUIS `0` =
  `["<id>","$K1"]`. Dans l'autre ordre, ou sans le `_` de tête, l'action
  reçoit un FormData VIDE et répond 200 avec un refus de validation — le
  statut seul ne prouve rien, relire la base.
- Le `<header>` d'`EnTetePage` porte `overflow-hidden` : un panneau en
  position absolue ouvert depuis un bouton d'en-tête de page est COUPÉ, sans
  la moindre erreur. Depuis le 13/11/2026, tout panneau passe par `Flottant`
  (règle 28), qui sort du conteneur ; le piège ne revient que si l'on écrit
  un panneau à la main.
- Une réponse en flux (SSE) n'est pas considérée comme ouverte par le
  navigateur tant qu'AUCUN octet n'a été écrit : `EventSource` rouvre alors en
  boucle. Écrire une ligne de commentaire (`: …`) à la connexion suffit. Ce
  n'est pas un « ping » périodique, et cela ne contredit pas la règle 20.
- React échappe l'apostrophe en `&#x27;` dans le HTML envoyé : un contrôle de
  `npm run test:ecrans` qui cherche « à quelqu'un » ne trouvera jamais rien.
  Chercher un fragment sans apostrophe.
- Dans le HTML envoyé, React sépare un texte et la valeur qu'on y insère par
  un commentaire (`<!-- -->`) : « Appeler cette sélection · 4 contacts » se
  lit en trois morceaux une fois les balises retirées. Un contrôle de
  `npm run test:ecrans` qui lit un nombre dans une phrase doit tolérer des
  blancs (`\s*`) de part et d'autre.
- Une écriture qui en compose plusieurs (le résultat d'un appel : appel,
  rendez-vous, besoin, relance) passe par les `preparerCreation…` des
  services (`activites.ts`, `besoins.ts`, `taches.ts`) : ils vérifient tout
  sans écrire et rendent l'écriture à lancer dans UNE transaction. Appeler
  `creerActivite` puis `creerBesoin` laisserait, à la première panne, un
  appel « besoin détecté » sans besoin.
- `npm run test:ecrans` se sert de l'application qui répond déjà sur le port,
  quelle que soit la version qu'elle sert. Un `next start` resté en arrière-plan
  après un échec précédent lui fait donc contrôler du code périmé, et le
  contrôle passe au VERT sans avoir rien vérifié. Avant de conclure qu'un
  contrôle « ne sait pas devenir rouge », vérifier CE QUI répond sur le port.
- Un `OR` Prisma qui contient une clause vide (`OR: [{}, …]`) ne se lit PAS
  comme « tout » : la liste des comptes revenait vide pour qui voyait toutes
  les sociétés. Quand une branche n'a rien à restreindre, rendre `{}` pour le
  filtre entier, pas pour la branche (`filtreComptes`).
- Étaler un objet de type GÉNÉRIQUE en remplaçant un champ
  (`{ ...mission, marge: null }`) produit une intersection où ce champ
  devient impossible : TypeScript ne signale alors plus aucun écran qui le lit
  sans vérifier. Écrire le type de retour à la main (`ChiffresMasquables`,
  `missions.ts`) — la première version du masque compilait, et la fiche
  mission aurait planté.
