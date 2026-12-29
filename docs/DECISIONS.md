# Décisions, idées et ce qui reste à vérifier

> **Ce document est le seul endroit où vivent les choses PAS ENCORE TRANCHÉES.**
> Quand une ligne est tranchée, elle quitte ce fichier pour rejoindre celui qui
> fait autorité sur son sujet. Un document qui garde tout finit par ne plus rien
> dire.

| Ce document | Ce qu'il contient | Qui fait autorité |
|---|---|---|
| `docs/VISION.md` | Ce qu'on veut : principes, glossaire, règles de passage, définitions des indicateurs, feuille de route | **Le métier** |
| `AGENTS.md` | Comment on code : 37 règles, dont 16 vérifiées par un test | **Le code** |
| `README.md` | Comment on s'en sert | — |
| `docs/EXPLOITATION.md` | Comment on l'exploite : jour J, pannes, sauvegardes, coûts | **L'hébergement** |
| **`docs/DECISIONS.md`** | **Ce qui n'est pas encore décidé, et ce qui reste à vérifier** | — |

Six états, et un seul fichier pour les quatre du milieu.

| État | Ce que ça veut dire | Où ça finit |
|---|---|---|
| 1 · Exigence validée | Décidé, à faire | → `VISION.md` |
| 2 · Idée à étudier | Pas tranché, pas urgent | reste ici |
| 3 · Décision en attente | Attend un arbitrage, **avec une date** | reste ici |
| 4 · Modification approuvée | Validée, pas encore codée | reste ici jusqu'au commit |
| 5 · Fonctionnalité livrée | Codée et testée | → feuille de route de `VISION.md` |
| 6 · À tester / surveiller | Livrée, pas encore vue à l'écran | **reste ici jusqu'à validation** |

---



## Candidats : disponibilité en délai, nationalité en choix (29/12/2026)

Branche `lot/disponibilite-nationalite`, pas encore fusionnée. Règles 16
(nationalité) et 101 (disponibilité) d'AGENTS.md. Trois choix techniques :

- **Le délai compte depuis le jour où il est SAISI**, pas depuis aujourd'hui
  (`delaiDisponibilitePoseLe`) : sinon « sous 1 mois » dit le 1er décembre
  glisserait chaque jour et le candidat ne deviendrait jamais disponible. Le
  jour se repose quand le délai change, jamais quand on réenregistre la fiche.
  Durées : 0, 30, 90, 180 jours ; « Au-delà de 6 mois » prend aussi 180, la
  borne BASSE (« pas avant le »), plutôt qu'une date inventée plus loin.
  Jours, pas mois : la clause SQL et le calcul en mémoire restent exactement
  équivalents (un mois de 28 à 31 jours aurait fait diverger les deux).
- **La nationalité choisie est une NOUVELLE colonne** (`nationaliteCategorie`)
  et non la réécriture de `nationalite` : le texte libre d'origine reste tel
  quel, donc la reprise ne détruit rien et se vérifie (règle 8). La reprise
  est une migration SQL dont les motifs sont ceux de `src/lib/nationalite.ts`,
  écrits pour se lire pareil en JavaScript et en PostgreSQL ; un test vérifie
  qu'ils y sont mot pour mot et rejoue la reprise sur des fiches d'essai.
  Classement : une double nationalité française est « Française », une
  nationalité de l'Union l'emporte sur une extérieure, « hors UE » écrit en
  toutes lettres l'emporte sur le « UE » qu'il contient ; EEE et Suisse sont
  « Hors UE » (l'autorisation de travail, elle, garde « UE / EEE / Suisse »).
- **Aucune déduction nationalité → autorisation de travail**, voulu : c'est
  l'utilisateur qui tranche sur la fiche ; un test casse si un code la remplit.

### À vérifier à l'écran (recette)

- Fiche candidat : le délai se choisit dans « Disponibilité », la date
  indicative s'affiche dessous (« Sous 3 mois · ≈ … ») ; la date précise prime.
- Liste Candidats, filtre « disponible sous 30 / 90 jours » avec des fiches
  qui n'ont qu'un délai.
- Fiche d'un candidat repris « À préciser » : le choix se fait, la saisie
  d'origine reste lisible.

## Écarter et répondre, trace automatique du mail no go (24/12/2026)

Branche `lot/ecarter-et-repondre`, fusionnée le 24/12/2026. Règle 99 d'AGENTS.md
(paragraphe du mail no go). Le geste vérifie TOUT avant d'écarter (adresse,
modèle choisi, droit) : un candidat sans adresse ne se retrouve jamais écarté
sans mail. Écart et trace restent deux écritures successives, chacune dans sa
transaction et son journal, parce que l'écart DOIT passer par
`changerStatutCandidat` (aucun chemin parallèle) ; si la trace échouait après
l'écart, le candidat resterait écarté et la carte « Ouvrir le mail » permet de
reprendre. En « voir comme », la carte montre des liens `mailto:` simples :
ouvrir sa messagerie n'écrit rien dans le CRM. Au passage, les actions de
l'en-tête d'une page passent à la ligne au lieu de déborder (`EnTetePage`,
`max-w-full`) : la fiche candidat débordait déjà à 1 024 px.

## Créer un besoin : un seul point d'entrée (24/12/2026)

Branche `lot/choix-type-besoin`, fusionnée le 24/12/2026. Règle 100 d'AGENTS.md.
Le type ne se transmet pas par un champ du formulaire (on pourrait le
changer) mais par l'ADRESSE (`?type=…`) que seule la carte du choix pose :
c'est la page qui décide quel formulaire elle montre, et elle renvoie au
choix sinon. Le bouton « Recrutement » de la fiche candidat passe lui aussi
par le choix (le brief : aucun chemin ne crée un type en direct) ; le
candidat suit la carte « Recrutement », la carte « Prestation » ne l'emporte
pas (un besoin ne connaît pas de candidat à sa création). Laissés tels quels
car ils ne passent pas par un formulaire : placement éclair, API, rendez-vous.

## Flèches de l'entonnoir vers R+ (23/12/2026)

Branche `lot/fleches-entonnoir`, fusionnée le 23/12/2026. Le glyphe des flèches
du bandeau des Objectifs passe de → à ← (vers R+). Laissés tels quels, parce
qu'ils ne disent pas un sens de conversion : les ▲ / ▼ des jauges du Cockpit
(un taux meilleur ou moins bon que la cible), les ← / → du tableau Besoins &
RT (reculer ou avancer un positionnement d'une étape), du point hebdo
(semaine précédente / suivante) et de Ma journée (« Décider », « Ouvrir »).

## Recrutement chez un client et mail no go (23/12/2026)

Branche `lot/recrutement-nogo`, fusionnée le 23/12/2026. Migration additive
`20261231490000_recrutement_client_mail_no_go` (deux tables, deux colonnes,
une permission). Aucun interrupteur. Règle 99 d'AGENTS.md.

- **Tranché** : objet `RecrutementClient` à part (jamais un besoin), hors de
  toute statistique ; victoire = « Recruté chez le client », aucune mission ;
  fee = salaire × %, en une fois, « CA recrutement » du porteur, distinct.
  Mail no go = `mailto:` pré-rempli, le CRM n'envoie rien.
- **À valider par Louis** : (a) **Qonto** : le fee vit sur le recrutement,
  jamais dans `factures_clients`. La facture que vous émettrez dans Qonto,
  une fois synchronisée, n'aura pas de mission : elle restera « non
  affectée » du CA FACTURÉ — à ne pas rapprocher d'une mission. Le CA
  recrutement, lui, ne lit jamais les factures : aucun double compte, mais le
  CA facturé et le CA recrutement se recouvrent de ce montant. (b) Le CA
  recrutement est compté à la DATE DU RECRUTEMENT (paiement en une fois), pas
  à l'encaissement. (c) {poste} = l'intitulé du dernier besoin où le candidat
  a été présenté, sinon son poste ; {entreprise} = sa société du groupe
  (Mistral, Consulting). (d) Le champ « porteur » s'appelle `proprietaireId`
  (comme partout), pas `porteurId`, pour réutiliser le cloisonnement existant.
  (e) La permission des modèles, `GERER_MODELES_MAILS`, n'est pas « réservée
  au créateur » : un Admin CRM peut la donner. (f) Les mentions sur le client
  et le candidat ne se voient que dans le périmètre du porteur (comme le
  recrutement lui-même).

## Taux à double sens, « Réglages généraux » réduits (23/12/2026)

Branche `lot/taux-double-sens-reglages`, fusionnée le 23/12/2026. Aucune
migration (les colonnes des seuils et des probabilités dorment), aucun
interrupteur. Règles 21, 33, 38 et 63 d'AGENTS.md. Catégorie 6.

- **Tranché** : sur le bandeau d'une société, le dernier tapé fait foi —
  une valeur tapée recalcule le taux entrant, un taux tapé (avec la période
  affichée) retire la valeur aval tapée de cette période, qui se re-déduit.
  « Réglages généraux » garde cinq blocs ; la jauge de charge, les
  probabilités d'aboutir et les écrans de conversion sont retirés.
- **À valider par Louis** : (a) le taux est celui de la SOCIÉTÉ : taper une
  valeur en vue Semaine ou Mois change aussi les propositions des autres
  périodes. (b) Un taux tapé ne retire que la valeur tapée de LA période
  affichée : si elle vient de mois tapés (un trimestre somme de ses mois),
  elle ne bouge pas. (c) La case « Annoncer les ouvertures à tout le groupe »
  est GARDÉE (rangée avec les cinq blocs) : elle n'était pas dans la liste.
  (d) La conversion du lot 10a n'a plus d'écran ; son service reste pour le
  jeu de démonstration. Avant la mise en production, lancer en lecture seule
  `scripts/sql/objectifs-a-convertir.sql` sur la recette et la production :
  « jamais » + des anciens objectifs actifs voudrait dire qu'il resterait
  une conversion à faire (la décision du 16/11 sur la base réelle du Mac
  est concernée). (e) L'ancien rythme reste lu en silence (filet) : en démo,
  8 personnes actives s'appuient encore dessus, et ne perdent rien.

## Objectifs : grille en dégradé, « Total du périmètre » en somme (23/12/2026)

Branche `lot/objectifs-grille-total`, fusionnée le 23/12/2026. Aucune
migration, aucun interrupteur. Règles 21 et 33 d'AGENTS.md. Catégorie 6.

- **Ce qui se passait** (reproduit le 23/12) : un Founder qui avait choisi
  sa part perso sans périmètre tapé n'avait AUCUN objectif hors de l'écran
  Objectifs — la lecture sautait la colonne ; et les semaines à venir de la
  grille n'avaient jamais d'objectif (écrit en dur). D'où des semaines grises.
- **Tranché** : pour une colonne de l'entonnoir, le périmètre de qui a une
  équipe est la SOMME part perso + périmètres des N-1, en lecture seule et
  refusé à la saisie ; la grille colore en cinq bandes ; « RDV planifiés »
  suit P+ ; les semaines à venir portent leur objectif.
- **À valider par Louis** : (a) les périmètres déjà TAPÉS pour un manager
  sont ignorés (pas effacés) — sans part perso, son objectif à lui devient
  vide ; à reprendre en recette sur la base réelle. (b) La ligne d'un N-1
  qui a lui-même une équipe est en lecture seule : on ne fixe plus son
  total d'en haut, seulement via sa part perso ou ses N-1 ; le haut-bas
  passe par la cible société. (c) « Reconduire » recopie la part perso, ce
  que seul l'intéressé ou un Founder peut écrire : un manager non Founder
  ne reconduit plus celle de ses N-1 managers (comptés « non reconduits »).
  (d) D+ reste neutre sans objectif de D+ (hors entonnoir). (e) Les cases à
  venir sans planifié (calls, besoins…) montrent l'objectif, sans couleur.
  (f) Le total d'une semaine additionne des propositions arrondies au-dessus
  (mois ÷ semaines) : il peut dépasser d'une ou deux unités le mois ÷
  semaines du total.

## Objectifs : un Founder fixe les siens, la période se relit, l'échelle se dit (23/12/2026)

Branche `lot/objectifs-founder-periodes`, fusionnée le 23/12/2026. Aucune
migration, aucun interrupteur. Règle 33 d'AGENTS.md. Catégorie 6, à voir à
l'écran en recette.

- **Ce qui se passait** (reproduit en démo le 23/12) : (1) la part perso du
  titulaire, tapée alors que son périmètre de la colonne était vide, était
  ENREGISTRÉE mais ne se relisait pas — la lecture sautait toute colonne sans
  périmètre ; une ligne de N-1 montre son périmètre, d'où « ça marche pour
  mon N-1 ». (2) En Trimestre / Année, la valeur tapée n'écrivait dans les
  mois ouverts que leur part de la division (année ÷ 4 ÷ 3, arrondie
  au-dessus) : le 23 décembre, seul décembre est ouvert, et « 24 » sur
  l'année se relisait 2. (3) Le tableau SOMMAIT bien ses mois, comme le
  bandeau ; mais la démo n'a d'objectifs qu'en décembre, et rien ne disait
  l'échelle : l'année se lisait comme un mois.
- **Tranché** : la lecture rend la part perso sans périmètre (à l'écran
  Objectifs seulement) ; une valeur de trimestre ou d'année retire ce que les
  mois figés comptent déjà et partage EXACTEMENT le reste entre les mois
  libres ; l'échelle (« Objectifs annuels — la somme des 12 mois ») est sur
  le tableau et chaque bandeau. Le bandeau société ne change pas.
- **À valider par Louis** : (a) la répartition EXACTE remplace l'arrondi
  au-dessus pour les objectifs PERSONNELS (120 sur l'année avec mars à 2 :
  11 ou 10 par mois, l'année vaut 120 — avant 10 partout, l'année valait
  112) ; la société garde sa division arrondie au-dessus. (b) Taper moins que
  ce que les mois passés comptent est REFUSÉ, avec le chiffre. (c) L'unité
  de plus va aux PREMIERS mois libres.

## Changer l'auteur d'un échange (23/12/2026)

Fusionnée dans main le 23/12/2026. Une migration ADDITIVE
(`20261231480000_reattribuer_activites` : la permission posée sur COSMIC
FOUNDER, Founder et Admin CRM), aucun interrupteur. Règle 98 d'AGENTS.md.
Catégorie 6, à voir à l'écran en recette.

- **Le besoin** : un RDV d'un panel importé consigné au nom de qui importe
  au lieu du vrai BM. L'auteur n'était modifiable nulle part ; c'est
  désormais un seul chemin, `reassignerAuteurActivite`.
- **Permission RÉSERVÉE** `REATTRIBUER_ACTIVITES` (règle 61) : seul le
  compte créateur la compose ou l'attribue ailleurs ; le socle du Founder
  livré la porte, donc un Admin CRM gère toujours le Founder.
- **Choix faits sans consigne explicite, à valider** :
  - « dans le périmètre » = l'ÉQUIPE de qui recrédite (`refusHorsEquipe`,
    la cascade qui sert déjà à confier des comptes et des listes) — tout le
    monde pour un Founder ;
  - « Déjà rencontré » ne bouge que pour un rendez-vous (P+), comme à sa
    création ; un appel ou un email change d'auteur sans toucher aux listes ;
  - l'ancien auteur GARDE le contact dans sa liste s'il a un autre P+ avec
    lui (annulé compris, cohérent avec la règle 79) ;
  - le porteur se pose pour TOUT échange recrédité dont le contact n'a pas
    de porteur ; un porteur existant ne change jamais par ce geste ;
  - un échange sans contact (candidat, besoin) se juge sur lui-même
    (droit de modifier l'ACTIVITÉ).
- **Hors de l'API** : un recrédit déplace des chiffres d'une personne à
  l'autre, il se fait à l'écran.
- `tests/services/auteur-activite.test.ts` (rouge vérifié : permission,
  équipe, sortie de liste cassées exprès) ; contrôle 134 de
  `npm run test:ecrans`.

## Jauges du Cockpit et taux réel des Objectifs (23/12/2026)

Branche `lot/jauges-cockpit`, fusionnée dans main le 23/12/2026. Aucune migration, aucun
interrupteur. Purement visuel : aucun calcul ni aucune donnée ne change.
Catégorie 6, à voir à l'écran en recette.

- **Jauge sans objectif** : un anneau en pointillés, vide, et « pas
  d'objectif » — plus le trait bleu qui ne voulait rien dire. Une jauge avec
  objectif mais à zéro ne dessine plus de point non plus : la piste seule.
- **Dépassement** : anneau vert plein, halo doré FIXE (`halo-dore`,
  `globals.css`), badge « +X » (réalisé − cible) en haut à droite.
- **Badge de conversion** : « Y % » en haut à droite, ▲ vert ou ▼ rouge.
  **Point à valider** : « bon » veut dire « au moins le taux que supposent les
  deux objectifs » (cible de l'étape ÷ cible de l'étape d'avant,
  `tonDeLaConversion`, pur). Sans les deux objectifs, le badge reste NEUTRE,
  sans flèche : on ne juge pas sans référence. P+ porte « entrée ». L'étape
  d'avant passe en info-bulle et en nom accessible.
- **Barre prospects / clients** : P+ et RDV seulement (les seuls que le
  service ventile), jamais sur un objectif « prospects seulement » ni sur les
  ETP. « dont N prospects » ne s'écrit plus en phrase.
- **Trois jetons** : `dore` (remplissage), `dore-texte` (badge, légende,
  contrôlé AA dans les quatre combinaisons), `dore-doux` (fond du badge).
- **Le bloc Recrutement garde sa phrase « Y % des … »** (demande : ne pas y
  toucher). Il prend seulement le nouvel anneau sans objectif, la jauge étant
  un composant commun.
- **Objectifs, le réel sous la cible** : `retenirTaux` rend aussi
  `reelPourMille`, le taux MESURÉ sur les six derniers mois clos — les mêmes
  comptages, rien de recompté. Vert ou rouge SEULEMENT face à une cible
  SAISIE ; cible rabattue sur le réel ou le défaut : ton neutre, rien à
  battre (demande de Louis du 23/12/2026) ; « — »
  sous `MINIMUM_POUR_UN_TAUX_REEL` faits à l'entrée ; 0 % quand il y a assez
  d'entrées et aucune sortie (un vrai résultat).
- Contrôle 133 de `npm run test:ecrans`, éprouvé rouge (anneau rempli sans
  objectif, halo retiré, barre sur les ETP) ; il pose lui-même un objectif de
  1 pour provoquer un dépassement, puis le retire.
  `tests/jauges-cockpit.test.ts`.

## Candidats : recherche sans accent, vocabulaire du business, mobilité, diplôme (22/12/2026)

Branche `lot/candidats-recherche-vocabulaire`, fusionnée dans main le 22/12/2026. Deux
migrations additives (`recherche_sans_accents_candidats`,
`diplome_candidat`), aucun interrupteur. Catégorie 6, à voir à l'écran.

- **A · Recherche sans accent** : `candidats.rechercheSansAccents`, colonne
  GÉNÉRÉE (prénom, nom, email, titre, compétences, nationalité), le
  mécanisme exact des contacts. La liste Candidats et les colonnes du
  pipeline la lisent. Non fait : la liste Consultants cherche encore ses
  compétences avec les accents (hors du périmètre demandé).
- **B · Les mots du business** : chaque présentation de la fiche candidat
  se lit « CV envoyé le … · RT le … · R+ le … · D+ le … », libellés lus dans
  `ETAPES_POSITIONNEMENT` et `STATUTS_BESOIN` (`src/lib/presentation-candidat.ts`).
  Le business écrit « CV envoyé » (l'étape `SHOOTE`, « Shooté » ne parlant
  qu'aux initiés depuis le lot I) : c'est ce mot qui est repris, pas
  « shooté ». « Présenter à un client » (`#presenter`) choisit un besoin actif
  du périmètre (`listerBesoinsOuPresenter`) et passe par `positionnerCandidat`.
  **Point de design** : c'est l'ACTION PRINCIPALE seulement quand il n'y a
  ni D+ à faire ni étape de recrutement à franchir (règle 64 : une seule par
  écran) ; sinon un bouton secondaire, toujours visible. Il remplace
  « Trouver un besoin » après le RH+. EC1 / EC2 gardent leur nom ; l'aide
  dit « Entretien Candidat 1 / 2 ».
- **C · Filtre « Mobilité »** : une valeur exacte de `MOBILITES`, une clause
  de plus sous le vivier, dans la liste et l'API. « Toute la France » ne
  s'étend pas aux autres valeurs : un candidat « Toute la France » ne sort pas
  sur « Certaines régions ».
- **D · Le diplôme, séparé du dossier RH** (point de design à valider) : la
  table `formations` reçoit une `nature` — « FORMATION » (dossier RH, Q3b,
  toutes les lignes existantes) ou « DIPLOME » — et une `annee`. Le dossier
  RH, l'archivage RH, les indicateurs GRH, le dossier ISO et la visibilité du
  journal RH ne lisent QUE « FORMATION » ; `services/diplomes-candidat.ts` ne
  lit QUE « DIPLOME », comme la fiche du candidat (règle du vivier), écrit
  avec le droit de modifier la fiche (jamais en « voir comme »), journalisé
  sous son propre objet `DIPLOME`. L'année est facultative. Anonymisation :
  l'intitulé reste (statistique), l'école et l'année partent ; l'export RGPD
  les rend dans « Diplômes », à part des « Formations ».

## Tableau de bord : le détail d'une case suit la portée « groupe » (22/12/2026)

Branche `claude/correctif-detail-portee-groupe-78390c`, fusionnée dans `main` le 22/12/2026.
Aucune migration, aucun interrupteur. Catégorie 6, à voir à l'écran.

- **Le défaut (prod)** : un Founder en portée « groupe » voyait Gaëtan
  (rattaché à Sophie) dans « Mon équipe » et dans la grille, mais la case de
  la grille « Détail par semaine » répondait « Cette personne n'est pas dans
  votre équipe ». `lireCaseTableauDeBord` ne lisait que la cascade directe,
  là où `resoudreVue` ouvre tout le monde en portée groupe.
- **Le choix** : une seule fonction, `quiJePeuxRegarder`, lue par les deux
  (règle 73). Rien d'autre ne bouge : le périmètre et les sociétés bornent
  toujours les chiffres (règle 32), aucun masque touché (règle 19).
- **Conséquence voulue** : toute habilitation en portée « groupe » ouvre la
  case de quiconque est actif, comme elle ouvre déjà son tableau. Un ancien
  test attendait l'inverse pour un Directeur (portée groupe) : il porte
  désormais sur un Manager.

## Import de panel : RDV consigné en P+, « Intéressé » retiré des sélecteurs (22/12/2026)

Branche `lot/import-panel-codes-suivi`, fusionnée dans `main` le 22/12/2026. Aucune
migration, aucun interrupteur.

- **RDV → un P+ CRÉÉ, pas un ajout direct à la liste** (point de design à
  valider par Louis). Le P+ passe par `creerActivite` : droits, journal,
  « Déjà rencontré » (règle 79) et « Rencontré » (règle 85) viennent du
  service, sans second chemin ; le rendez-vous existe aussi dans « Mes RDV »,
  l'entonnoir et l'historique. Un ajout direct à la liste aurait sorti le
  contact du froid sans rendez-vous nulle part — un fait sans trace.
- **Conséquence voulue, à confirmer** : le P+ COMPTE dans les indicateurs de
  son auteur (P+ et RDV), à sa date. Daté par le commentaire, il tombe dans le
  mois du rendez-vous ; sinon, le jour de l'import gonfle le mois courant.
- **Le statut suit le service** : un P+ réalisé fait « Rencontré » même sur un
  contact déjà « Contacté » (le statut ne fait que monter, un refus reste) —
  une exception assumée à « un statut ne se pose que sur un À contacter ».
- **Pas de relance par défaut** (`sansRelanceParDefaut`) : la règle 63 en pose
  une après chaque RDV réalisé ; sur un panel, ce serait des dizaines de
  « Relancer » que personne n'a décidées.
- **Auteur** : le BM de la ligne, sinon le porteur de la fiche, sinon qui
  importe (compté au bilan) — il faut quelqu'un dans la liste « Déjà
  rencontré » de qui ranger le contact.
- **RDV daté dans le futur** (ajustement du 22/12/2026) : P+ PRIS, à venir —
  pas un RDV réalisé, pas « Rencontré » ; il se conclura comme tout P+ (Ma
  journée le propose à son auteur une fois l'heure passée). Il entre quand
  même dans « Déjà rencontré » et sort du froid.
- **« Intéressé »** : retiré des sélecteurs et refusé par les services qui
  posent un statut à la main, gardé là où l'on lit (filtres, API).
- **Flunter aligné** (même jour, décision de Louis) : « warm / hot lead »,
  « gagné », « qualifié », un résultat « Intéressé » font « Contacté ».
  « Intéressé » quitte les choix du réglage ; un réglage ancien qui le visait
  se lit « Contacté » sans réécrire la table. **Point d'attention** : ces
  leads gardent leur PRIORITÉ sur l'issue du dernier appel
  (`leadDitDeLInteret`) — sinon, ramenés à « Contacté », ils seraient traités
  comme un simple « on a appelé » et un « Pas de réponse » en ferait « Ne
  répond pas ».

## Agenda Outlook à un an ; compte rendu d'un échange remonté (22/12/2026)

Branche `lot/outlook-horizon-compte-rendu`, fusionnée dans `main` le 22/12/2026. Aucune
migration, aucun interrupteur (`AGENDA_OUTLOOK` inchangé).

- **Un an devant** (`JOURS_APRES` 90 → 365) : un RDV d'avril pris en
  décembre n'entrait pas. Une seule fenêtre ; les gestes sur les RDV inconnus
  la relisent. Le tri ascendant et `PAGES_MAX_AGENDA` (2 000 occurrences)
  restent : sur un agenda très chargé, c'est le LOINTAIN qui attend, jamais
  le proche. « Mes échanges » garde sa fenêtre.
- **Le compte rendu d'un échange remonté se corrige** (règle 82 assouplie) :
  un RDV confirmé depuis Outlook est un échange « remonté », donc il était
  entièrement figé, alors que son compte rendu est la note tapée dans le CRM.
  Aucun import n'écrit ce champ et aucune relecture ne le réécrit : on peut
  le corriger sans contredire l'outil. Date, objet, nature, résultat restent
  figés.
- **À surveiller (6)** : vérifier en recette, sur un agenda réel chargé, que
  les RDV des 15 prochains jours remontent toujours (plafond d'occurrences).

## Territoires & visibilité : département, zones réservées, coordonnées (21/12/2026)

Fusionné dans `main` le 21/12/2026 (branche `lot/territoires-visibilite`). Deux migrations
additives (`code_postal_contact`, `reservations_territoire`), aucun
interrupteur. Règles 95, 96, 97.

- **Le département ne se stocke pas** : il se déduit du code postal du
  contact, sinon du siège (règle 95). Un code propre hors métropole ne
  retombe PAS sur le compte : on ne devine pas.
- **Une zone se stocke au département, se montre en régions** : réserver
  « l'Occitanie » écrit ses treize départements ; la zone affichée se
  recompose (région entière, ancienne région entière, sinon le département).
- **Une zone est une priorité** : elle n'arrête que la prospection froide.
  Une fiche, un doublon, une relance tiède ne sont jamais bloqués, et qui
  voit les réservés (Founders) appelle avec le badge.
- **Les coordonnées se masquent dans le SERVICE**, comme un salaire. La
  colonne générée `rechercheSansAccents` recopie l'email : elle est vidée
  avec le reste (le test l'a trouvée dans le JSON de l'API).
- **Durci le 21/12/2026** : une seule application du masque
  (`selonLeLecteur`), un masque qui BALAIE tout champ texte contenant une
  coordonnée du contact, un test anti-fuite (« @ » et numéros dans l'API et
  l'export) prouvé en remettant la fuite. La recherche par email ne confirme
  plus l'adresse d'un contact masqué (décision de Louis) ; son nom le trouve
  toujours, le dédoublonnage nomme toujours qui suit la fiche.

## Flunter : un contact, une seule campagne ; un déjà rencontré jamais rappelé à froid (21/12/2026)

Fusionné dans `main` le 21/12/2026 (branche `lot/flunter-exclusivite-deja-rencontre`). Aucune
migration, aucun interrupteur (l'envoi reste sous `ENVOI_FLUNTER`). Règle 94.

- **Garantie du CODE, pas de la base** (précisé le 21/12/2026) : la place
  d'un contact se réserve sous un verrou PostgreSQL propre au contact
  (`pg_advisory_xact_lock`), dans une transaction, AVANT l'appel à Flunter.
  Deux envois simultanés se sérialisent sur ce verrou : pas de course entre
  eux. La garantie suppose que `campagnes-exclusives.ts` reste la seule porte
  d'entrée, ce qu'un test d'architecture tient. **Index unique partiel
  proposé, pas posé** : `CREATE UNIQUE INDEX … ON membres_campagnes_flunter
  ("contactId") WHERE "retireLe" IS NULL` la porterait en base, mais une
  migration échouerait (et bloquerait la mise en production) s'il reste des
  doublons d'avant la règle. `scripts/sql/doublons-campagnes-flunter.sql`
  (lecture seule) les compte : à zéro en production, la migration additive se
  pose sans risque. À décider par Louis.
- **Rencontré après le lancement** : le P+ le retire tout de suite de ses
  campagnes FROIDES (`creerActivite` → `retirerDeFlunterApresSortie`) ;
  `membresASortir` le compte comme « à sortir », donc une panne de Flunter
  se rattrape au prochain envoi ou à la relecture automatique (toutes les
  cinq minutes d'activité). Il reste dans la liste du CRM.
- **À l'envoi, l'état PHYSIQUE** (tout membre non retiré, même d'une liste
  terminée en attente de retrait) ; **à la composition, les campagnes
  VIVANTES** seulement : une liste terminée ne retient personne, ses membres
  sortent au prochain passage.
- **Choix pris sans attendre, à confirmer** :
  - un déjà rencontré est un BLOCAGE DUR à l'entrée d'une liste ordinaire (la
    ligne « toujours exclus » du panneau), pas une case ;
  - ~~le Mode appel l'écarte de TOUTES les sélections, « À recontacter »
    compris~~ — **corrigé le 21/12/2026 (Louis)** : seule la prospection
    FROIDE l'écarte. « À recontacter » et son « Appeler » sont une session de
    relance (`?relance=1`) qui le garde ;
  - le Mode appel sur une liste « Déjà rencontré » lève l'exclusion, comme
    l'envoi de cette liste ;
  - la fiche, le message de doublon, l'import des appels Flunter et
    l'intelligence de compte n'appliquent PAS l'exclusion (aucune destination).

## « Mon équipe » : le lecteur en racine, des frères jamais nichés ; Cockpit (21/12/2026)

Fusionné dans `main` le 21/12/2026 (branche `lot/mon-equipe-hierarchie-cockpit`). Aucune migration,
aucun interrupteur ; le menu de gauche ne change pas (règle 34).

- **Le bug** : Gaëtan, Mathys et Alexis, tous rattachés à Sophie, se
  dessinaient Mathys et Alexis sous Gaëtan. Pour une portée « groupe », les
  profondeurs étaient celles de l'organigramme brut (les n-1 de Sophie à 1)
  et la ligne de Sophie était retirée : le dessin ramenait la première à 0 et
  nichait les suivantes sous elle. Les données et `arborescence.ts` étaient
  justes. **Correctif** : `rangerMonEquipe` compte la profondeur sur les lignes
  affichées ; invariant « même responsable, même profondeur ».
- **Choix pris sans attendre** : pour une portée « groupe », les personnes hors
  de ma descendance (un autre Founder et son équipe) restent listées, en arbres
  à part APRÈS le mien ; le total reste la somme des lignes affichées, donc le
  total de mon périmètre (tout le groupe pour un Founder). Le lecteur garde sa
  ligne même si la société choisie ne le compte pas ; un profil hors pilotage
  n'en a toujours pas. Le style « manager » (pastille teintée) vaut aussi pour
  « Autres objectifs » : un seul composant (règle 77).
- **Nom court** (21/12/2026) : chaque ligne de « Mon équipe » dit « Prénom N. »
  (`nomCourt`), le nom complet au survol — la marque « moi » ne coupe plus
  rien. Les pastilles gardent les initiales du nom complet.
- **Suivi des candidats, Poste et Prétention** : l'étiquette du contrat suit le
  contrat RECHERCHÉ (`typeContrat`), pas celui d'une Propal ; elle reste
  affichée quand le montant est « réservé » (un type de contrat n'est pas une
  rémunération). Montants compacts : « 45 k€/an », « 550 €/j ». Pour tenir
  sans défiler à 1 280 px (mesuré : 964 px pour 964 disponibles), les colonnes
  Nom, Poste, Suivi par et Source et la marge des cellules ont été resserrées.
- **Cockpit** : seul le libellé de l'onglet change ; ⌘K le lit
  « Tableau de bord · Cockpit ». « Détail par semaine » s'ouvre déplié.
- **À voir en recette** : Tableau de bord › Cockpit, en Founder puis en
  « voir comme » un manager : sa ligne en tête marquée « moi », ses n-1 au même
  niveau, « Total · moi + mon équipe », la grille par semaine dépliée.

## Objectifs : un onglet « Mon point hebdo » (21/12/2026)

Fusionné dans `main` le 21/12/2026 (branche `lot/objectifs-acces-point-hebdo`). Aucune
migration, aucun interrupteur ; le menu de gauche ne change pas (règle 34).

- **Choix pris sans attendre** : l'onglet mène à `/pilotage/point-hebdo` SANS
  paramètre, comme ⌘K et la bulle. La page ouvre alors le point de la personne
  connectée pour la dernière semaine ÉCOULÉE — celle qu'on remplit et que le
  n+1 valide —, pas la semaine qui court, dont le point ne se fait qu'ensuite.
  Les trois entrées mènent ainsi au même endroit.
- **À voir en recette** : Management › Objectifs, en Founder puis en
  « voir comme » un Business Manager : l'onglet « Mon point hebdo » est à côté
  de « Objectifs » et ouvre « Point hebdo · <son nom> ».

## Candidats : recherche, EC, type d'acquisition, références (21/12/2026)

Fusionné dans `main` le 21/12/2026 (branche
`lot/candidats-recherche-ec-acquisition-references`, quatre commits). Les
contrôles d'écran 118 et 121 ont été éprouvés dans les deux sens (code cassé :
rouges ; restauré : verts). Une migration additive par partie concernée
(`20261231420000_type_acquisition_candidat`,
`20261231430000_references_candidats`), aucun interrupteur. Règles 2, 92 et
93 d'AGENTS.

- **Recherche « Prénom Nom »** : `rechercheMultiMots` (une clause, chaque mot
  dans au moins un champ) partout où l'on cherche une personne — candidats,
  consultants, Mode appel, membres d'une liste, missions, utilisateurs,
  « Positionner un candidat ». GARDENT leur logique propre, voulue : besoins
  et tableau des besoins (titre, compétences, description), bibliothèque
  (nom de fichier), comptes « ailleurs » du Mode appel, sourcing (déjà mot à
  mot sur `cleNom`), opposition (profil LinkedIn), correspondances d'un
  besoin (UN mot suffit, c'est un classement). Comptes & contacts y étaient
  déjà.
- **Corriger un EC** : compte rendu, avis, date, intervieweur — jamais le
  niveau. Un « no go » posé à la correction écarte un candidat en process ;
  un « go » ne le rouvre PAS (« Remettre en process » reste le geste).
- **Type d'acquisition** (Annonce / Sourcing / Non précisé) : orthogonal à la
  source. Choix pris sans attendre : défaut « Non précisé » pour toutes les
  fiches existantes (aucune reprise devinée) ; l'import ne remplit qu'une
  fiche « Non précisé » ; la ventilation est sur la page Indicateurs qualité,
  à côté de « Par source », avec le même total.
- **Références** : une fiche légère par référence, au niveau du candidat.
  Choix pris sans attendre :
  - l'ACCORD se porte sur la référence elle-même (la case de l'expérience
    reste pour la prise de référence d'une expérience, lot « Intelligence de
    compte », qui elle consigne un échange sur le contact) ;
  - « consigner l'appel » = statut + note datée sur la référence, SANS échange
    — sinon l'appel réserverait le contact et compterait en cold call ;
  - l'opposition se vérifie par les empreintes ET les contacts opposés en
    base (adresse, numéro) ;
  - à l'anonymisation : nom remplacé, relation, coordonnées et note vidés,
    journal compris ; l'export RGPD rend la relation, le statut, l'accord, la
    date et la note, pas le nom ni les coordonnées du tiers.
- **À voir en recette** : fiche d'un candidat en process — carte
  « Références », ajouter une référence avec accord, « Prise » propose « en
  faire un contact » ; Ma journée › Suivi & administration › « Références à
  prendre » ; `/candidats/references` ; « Modifier » sur un EC ; « Arrivé
  par » sur la fiche et au sourcing éclair ; Indicateurs qualité › « Par type
  d'acquisition » ; chercher « Prénom Nom » dans Candidats.

## Agenda Outlook : la fenêtre tenue (21/12/2026)

Fusionné dans `main` le 21/12/2026, sans migration ni interrupteur
(le coupe-circuit `AGENDA_OUTLOOK` ne change pas). Règle 89 d'AGENTS.

- **Le défaut** : Ma journée montrait des RDV de septembre 2027 et ratait
  ceux de janvier. La lecture triait l'agenda du plus lointain au plus proche
  et s'arrêtait à 250 occurrences : un agenda plein de réunions internes ne
  laissait remonter que l'avenir lointain.
- **Ce qui change** : requête encodée ; lecture du plus ancien au plus
  récent ; plafond de l'agenda porté à 2 000 (les emails gardent 250) ; filet
  qui écarte tout événement hors fenêtre ; fenêtre devant portée de 30 à
  90 jours.
- **Limite honnête** : sans tenant de test, on n'a pas prouvé que l'encodage
  était LA cause côté Graph (`fetch` répare d'ordinaire un blanc brut). Le
  filet et le tri ascendant garantissent le résultat quelle que soit la
  réponse de Graph.
- **À voir en recette** : Ma journée d'un compte connecté à Microsoft, avec un
  RDV client dans 6 à 10 semaines : il apparaît ; aucun RDV au-delà de trois
  mois n'apparaît.

## Import de candidats : « Rapprocher par nom », opt-in (20/12/2026)

Fusionné dans `main` le 21/12/2026, sans migration ni interrupteur. Règle 5
d'AGENTS (dernier paragraphe).

- **Pourquoi une exception** à « le nom seul ne fusionne jamais » : reprendre
  un fichier historique de recrutement qui n'a ni email, ni LinkedIn, ni
  téléphone. Sans elle, chaque ligne aurait CRÉÉ un doublon de la fiche
  existante.
- **Ce qui la borne** : une case, décochée par défaut ; seulement après
  l'échec des trois clés ; nom EXACT normalisé (`cleNom`) ; UNE seule fiche
  ACTIVE ; non destructif ; homonymes jamais touchés, listés ; aucune
  création, les inconnus listés.
- **Choix pris sans demander** (à confirmer) :
  - par le nom, le PORTEUR ne se remplit pas même vide (le nom ne prouve pas
    assez pour attribuer une fiche) — l'import ordinaire, lui, le remplit ;
  - le dernier contact ne se pose que s'il est vide (l'import ordinaire le
    fait suivre la date la plus récente) ;
  - une fiche ARCHIVÉE ne se retrouve pas par le nom (l'import ordinaire la
    restaure quand une clé la désigne) : elle est « non trouvée » ;
  - homonymes et non trouvés comptent dans « lignes ignorées ».
- **À voir en recette** : Import › Candidats, déposer un fichier sans
  email, cocher « Rapprocher par nom », lancer : le compte rendu dit « N fiche(s)
  complétée(s) par le nom » et liste homonymes et non trouvés.

## Placement éclair : une mission de bout en bout en un écran (19/12/2026)

Même branche que les retours de Sophie (`lot/retours-sophie`), sans
migration. Règle 91 d'AGENTS.

- **Réutiliser, pas réécrire** : le service n'a aucune règle propre du D+ — il
  appelle `analyser` (via `analyserDemarragePrevu`) sur une mission « à
  naître » aux identifiants provisoires, puis écrit avec `creerMissionDuRPlus`
  et `ecrireDPlus`. Deux options minimales ont été ouvertes pour cela :
  `preparerCreationBesoin(…, { compteCreeDansLaTransaction })` (et une
  surcharge `compteId`, `creeLe` à l'écriture) et `ecrireDPlus(…, { ouvertLe })`.
- **Qui** : depuis un candidat, le droit de MODIFIER sa fiche (le vivier se lit
  par tous, il ne se place pas par n'importe qui) ; depuis un besoin, celui de
  modifier le besoin. C'est la lecture retenue de « réservé aux porteurs
  concernés et aux Founders ».
- **Sans D+ coché**, la mission naît « à démarrer » : contrat signé et
  vigilance attendront le D+ ordinaire de la mission (son panneau habituel).
- **Les pièces** se rangent sous la fiche du candidat (la mission n'a pas de
  référence avant la transaction) et sont RATTACHÉES à la mission en base ;
  le rangement par mission (M-) ne vaut donc pas pour elles.
- **Une reprise est silencieuse** (demande de Louis du 19/12/2026) : le
  direct ne partait déjà que pour un R+ du jour, mais le RATTRAPAGE après une
  veille (`rPlusDepuisLe`, règle 69) rejouait tout R+ daté après le curseur
  de l'écran — une reprise datée d'hier aurait fêté un écran endormi depuis
  deux jours. Il ne rejoue plus qu'un R+ daté le jour de son écriture
  (`etapeLe` et `modifieLe` le même jour) : pas de colonne de plus. Contrepartie
  assumée : un R+ RÉÉCRIT un autre jour n'est plus rattrapé — il a été annoncé
  en direct le jour de son arrivée.
- **Limite connue** : un conflit (le candidat en RT ou en mission ailleurs)
  demande la case « Je confirme malgré ces engagements » ou l'accord du n+1,
  comme au D+ ordinaire ; une demande d'accord ne se pose pas depuis le
  placement — on laisse alors la mission « à démarrer ».

## RDV déjà bookés : jamais de doublon silencieux (19/12/2026)

Décision de Louis. Consigner un RDV Outlook (ou un RDV pris via Flunter) ne
refusait un doublon que pour le même événement Outlook ; un P+ saisi autrement
n'était vu qu'à l'affichage. Désormais le SERVICE relit les P+ du contact et
demande une confirmation qui nomme le rendez-vous existant.

- **Une seule détection** (`services/rdv-deja-bookes.ts`) pour les deux portes
  et les deux cartes : le pré-marquage et la confirmation ne peuvent plus
  diverger.
- **Un P+ ANNULÉ ne compte pas** : un rendez-vous annulé puis repris dans
  l'agenda n'est pas un doublon. (Avant, le pré-marquage les comptait.)
- **La date retenue est celle de l'écran** quand on l'a corrigée, sinon celle
  de l'agenda.
- **Flunter** : le rendez-vous n'a pas de date avant la saisie ; sur la carte,
  un RDV déjà planifié À VENIR est donc mis en évidence (c'est presque
  toujours le même), en plus de la fenêtre d'un jour autour de l'appel.
- **Le suivi des candidats** quitte le tableau de bord : seule la page
  `/candidats/suivi` le montre (décision de Louis, même jour).

## Retours de Sophie : compte en ligne, autorisation, process allégé, suivi, régions (19/12/2026)

**Audit avant fusion (19/12/2026, à la demande de Louis)** — A ✅, C ✅, et :
- **B** : la colonne de la liste s'appelait « Travail en France » ; elle dit
  désormais « Autorisation de travail », comme le cahier des charges. Test des
  cinq cas au RH+ (vide, « À vérifier », « Non » bloquent ; UE et « Titre de
  séjour » passent, sans date ni copie).
- **D** : le tableau était juste mais pas DENSE — trois lignes de texte par
  candidat sur le tableau de bord (noms et en-têtes repliés), contre une pour
  « Rendez-vous à confirmer ». Cellules sur une ligne, dates courtes, nom et
  source coupés au survol ; seuls les en-têtes peuvent se replier. Mesuré :
  61 → 38 px par ligne, le tableau tient dans la carte (708 px).
- **E** : le réglage des référents quitte « Aide à l'appel » pour une tuile
  à lui, **Administration › Territoires** (Founders, même permission).

Branche `lot/retours-sophie`, migration additive
`20261231410000_referents_regions`.

- **Compte en ligne (A)** : `creerCompteRapide` (`services/comptes.ts`) — nom,
  société si plusieurs ; même `cleEntreprise` qu'un compte VISIBLE → on rend
  celui-là ; nom voisin → choix « filiale / entité distincte » comme
  `preparerCreationCompte`. Le compte est sélectionné dans le formulaire du
  besoin sans navigation (`NouveauCompteEnLigne`).
- **Autorisation de travail (B)** : `AUTORISATIONS_TRAVAIL` gagne « Non ».
  Décision de Louis (AskUserQuestion) : le RH+ et le D+ BLOQUENT toujours sur
  une autorisation vide, « À vérifier » ou « Non » (L5221-8) ; seul le TITRE DE
  SÉJOUR n'exige plus rien — ni date de validité, ni copie, ni alerte (familles
  d'alertes et tableau de recrutement retirés). La colonne
  `titreSejourJusquau` reste en base, ni lue ni écrite. La nationalité existait
  déjà (`Candidat.nationalite`) : pas de seconde colonne, elle se cherche par
  la recherche de la liste.
- **EC3 (C)** : `NIVEAUX_ENTRETIEN` valait déjà 2 — EC3 n'était plus proposé
  hors données anciennes. Nouveau : `sautPermis` (parcours express) autorise
  toute étape EN AVANT (EC2 depuis Sourcing compris) ; `verifierPassage` rend
  `sauts`, et la fiche offre EC1, EC2, Propal, RH+ en un clic (Propal et RH+
  demandent leurs champs). Rappels / blocages (règle 63) et décomptes
  inchangés ; une étape sautée s'enregistre au journal comme avant.
- **Suivi des candidats (D)** — revu en cours de lot à la demande de Louis :
  un VRAI tableau dense (style « Rendez-vous à confirmer »), colonnes Nom,
  Étape, Dernier entretien, Suivi / rencontré par, Source, Disponibilité,
  Issue ; Secteur et Salaire souhaité retirés. Un seul service,
  `listerSuiviCandidats` : vivier (règle 17), tri en mémoire sur des champs
  légers puis la page relue par `listerCandidats` (masques inchangés) ; au-delà
  de 5 000 candidats il REFUSE de trier et demande d'affiner. Affiché sous le
  bloc Recrutement du tableau de bord (15 lignes, en process) et en entier sur
  `/candidats/suivi` (200 par page, total annoncé). Aucune entrée de menu.
- **Régions (E)** : `src/lib/regions.ts`, pur — code postal du COMPTE →
  département → région (13, Corse « 20 », DOM exclus), sinon la ville du
  compte si son nom ne laisse aucun doute. La localisation libre d'un contact
  n'entre pas, pour que l'étiquette et le filtre SQL (`clauseRegions`) disent
  toujours la même chose (un test les confronte). Filtre « Région » dans
  « Plus de filtres » du Mode appel. Référents : table `referents_regions`
  (une ligne par région et personne, `retireLe`), réglés dans Administration ›
  Aide à l'appel (`GERER_MODELES_ACCROCHE`, les Founders — pas de nouvelle
  tuile), journalisés (objet `REFERENT_REGION`). Une INFORMATION : aucun
  refus, aucune réservation, aucune attribution.

## « Consigner le P+ » d'un RDV Outlook : le formulaire simple (19/12/2026)

Branche `lot/rdv-outlook-formulaire`, aucune migration. Règles 20, 33 et 89
d'AGENTS.md.

- Le formulaire fautif n'était pas `conclusion-rendez-vous.tsx` : c'était un
  formulaire écrit dans `rdv-outlook-a-confirmer.tsx` même (compte rendu,
  « Prochaine action », « Pour le » vide). Il est remplacé par
  `FormulairePPlus` (`src/components/journee/formulaire-p-plus.tsx`), extrait
  du formulaire du RDV Flunter et partagé par les deux : date obligatoire,
  note facultative, rien d'autre. Flunter démarre la date vide ; Outlook la
  pré-remplit avec celle de l'agenda (`versValeurDateHeure`, heure locale).
- `confirmerRdvOutlook` accepte une `dateRendezVous` (« AAAA-MM-JJTHH:mm »),
  corrigée par la personne ; absente, c'est la date de l'agenda, relue chez
  Microsoft comme avant. Objet, contact et compte restent relus, jamais pris
  dans la demande. Le service accepte toujours une prochaine action (API,
  invité lié) ; l'écran ne la propose plus.
- `test:ecrans` ne peut pas ouvrir le formulaire sans compte Microsoft : le
  contrôle 109 lit le code que Ma journée envoie au navigateur (formulaire
  simple présent, ancien formulaire absent). La date pré-remplie et le P+
  « pris » sont éprouvés contre un faux Microsoft
  (`tests/services/rdv-outlook-formulaire.test.ts`).

## RH : date d'entrée future, et pas de bilan sans date d'entrée (19/12/2026)

Branche `lot/rh-date-entree`, aucune migration. Règles 42 et 76 d'AGENTS.md,
R2 de `docs/ISO9001-CORRESPONDANCE.md`.

- Une date d'entrée FUTURE s'enregistre : le champ du dossier RH
  (`dossier-rh.tsx`) perd sa borne `max`, et `definirDateEntree`
  (`services/competences.ts`) ne refuse plus une date future — l'écran ET le
  service la refusaient, retirer la seule borne de l'écran n'aurait rien
  changé. Les autres dates (entretien tenu, compte rendu remis, réclamation,
  audit, évaluation) gardent leur borne : une date future n'y a pas de sens.
- `bilanAttendu` (`src/lib/entretiens-parcours.ts`) rend `null` sans date
  d'entrée : la personne ne reçoit que « date d'entrée à renseigner », comme
  `prochainEntretien`. Une fois la date saisie, le bilan revient selon la
  règle (entré avant le 1er octobre de l'année du bilan).
- `tests/services/rh-date-entree.test.ts` ; `npm run test:ecrans`
  (contrôle 108).
- Au passage, un test FRAGILE du lot précédent est corrigé
  (`tests/services/taux-intercontrat.test.ts`, « aucun chiffre financier ») :
  il cherchait le montant 401 comme un morceau du texte, et l'a trouvé dans le
  code d'une société de test tirée au hasard (« p401042053 »). Il compare
  désormais des VALEURS.

## Un seul taux d'intercontrat (19/12/2026)

Branche `lot/un-seul-taux`, aucune migration. Règles 19 et 21 d'AGENTS.md.

- La tuile « Intercontrat » du tableau de bord (`lireChiffres`) ne calcule
  plus rien elle-même : elle lit `lireEffectifSuivi` (`consultants.ts`), la
  même clause des consultants SUIVIS que la carte « Toi » et le même
  `effectifDe`. Son ancien calcul (tous les consultants au dénominateur,
  « à démarrer » hors intercontrat) est supprimé.
- **Changements visibles, à confirmer** :
  - le texte sous le chiffre devient « X % des N salariés » (il disait « sur
    N consultants », ce qui n'était plus le dénominateur) ; la place, la
    taille et le lien de la tuile ne changent pas ;
  - un consultant dont la mission est TERMINÉE n'est plus compté par qui
    portait cette mission, seulement par qui le SUIT (son porteur) — comme
    sur la carte ; un consultant sans porteur et sans mission en cours ne
    compte que dans le taux du groupe ;
  - les comparaisons « Par entité » et « Par agence » relisent la même
    tuile, donc changent de la même façon.

## Taux d'intercontrat : le sien, le groupe, par société (19/12/2026)

Branche `lot/taux-intercontrat`, aucune migration. Règle 19 d'AGENTS.md.

- **Le calcul retenu est celui de la page Consultants** (`effectifDe` : part
  des SALARIÉS sans mission aujourd'hui, « à démarrer » compris ; un
  freelance ou un porté n'est jamais en intercontrat). Les trois taux en
  sortent.
- **Tranché le 19/12/2026 (lot « Un seul taux d'intercontrat »)** : le
  tableau de bord lit désormais le calcul de la carte. Voir ci-dessus.
- **« Toi »** = les consultants que l'on SUIT : sa pyramide, ou le porteur
  d'une de leurs missions en cours ou à démarrer (sans accès partagé, règle
  32). Pour un Founder au périmètre total, c'est le groupe.
- La carte REMPLACE l'ancienne tuile « Taux d'intercontrat » (le taux du
  groupe, déjà en %) : le même chiffre y reste, sous « Groupe ».

## Missions : le comptage du groupe en tête de page (19/12/2026)

Branche `lot/missions-groupe-carte`, aucune migration. Décision de Louis :
le comptage était juste, mais en bas de page, sous l'état vide « Aucune
mission » — un BM sans mission à lui ne le voyait pas sans faire défiler.

- **En tuiles, en tête** : « Missions en cours » (les siennes), « À démarrer »,
  « Tout le groupe », puis une tuile par société. Pour tout le monde, quel
  que soit le filtre de statut ou la portée.
- **Choix pris sans attendre** (à confirmer) : chaque société figure MÊME À
  ZÉRO (le Groupe excepté, qui ne porte pas de missions) ; les tuiles mènent
  au résumé plus bas (`#missions-du-groupe`),
  jamais à une liste filtrée — le détail reste cloisonné.
- **Les tuiles comptent des MISSIONS en cours** (confirmé par Louis le
  19/12/2026). Chaque mission appartient à UNE société (règles 11 et 32) :
  « Tout le groupe » = Mistral + Consulting, exactement. La petite ligne
  « N consultants » du groupe est elle aussi la somme des sociétés, sans
  déduplication entre elles.
- **Pas à l'écran de la recette** : la carte avait été vue absente pour un BM
  en « voir comme ». En local, avec le même code, elle s'affichait ; elle ne
  disparaissait que sous un filtre de statut autre que « En cours », ou
  quand le groupe n'avait aucune mission en cours. Les deux cas sont
  supprimés.

## Missions : exister pour tout le groupe, détail réservé au rattachement (18/12/2026)

Branche `lot/missions-groupe`, aucune migration. Règles 17, 19 et 32 d'AGENTS.md.

- **Un calcul à part** (`services/missions-groupe.ts`) plutôt qu'un
  `listerMissions` élargi : le détail ne change pas, et le résumé ne peut
  porter que ce que son `select` nomme.
- **Choix pris sans attendre** (à confirmer) :
  - la liste résumée contient toute mission EN COURS que l'on ne peut pas
    OUVRIR — celles des autres sociétés, mais aussi celles d'un collègue de
    sa propre société hors de sa ligne : la même règle des deux côtés ;
  - seules les missions EN COURS sont comptées et résumées (ni « à
    démarrer », ni terminées) ;
  - le comptage par société porte sur TOUT le groupe, les mêmes chiffres
    pour tous (comme l'effectif des consultants) ;
  - ~~la carte n'apparaît que sans filtre de statut ou sur « En cours »~~
    — remplacé le 19/12/2026 (section suivante) : le comptage est en tête,
    quel que soit le filtre ; la recherche de la page s'applique au résumé ;
  - hors de l'API : le catalogue n'a pas d'entrée pour ce résumé.

## Éditer un challenge en cours (18/12/2026)

Branche `lot/editer-challenge`, aucune migration. Règle 88 d'AGENTS.md.

- **Écart au prompt, assumé** : « le service ne change pas » — sauf le
  JOURNAL. `modifierChallenge` ne comparait que la fiche : ajouter ou retirer
  un participant (ou changer le barème) ne laissait AUCUNE trace, ce que la
  règle 9 interdit et que le test demandé exigeait. Il compare désormais aussi
  trois valeurs calculées — participants, équipes, barème —, sans changer
  ses refus ni ses écritures.
- **Choix pris sans attendre** (à confirmer) :
  - les participants sont journalisés par IDENTIFIANTS (un lien `multiple`)
    et lus en noms : un partant anonymisé change de nom jusque dans cette
    liste (règle 31), et sa présence y compte comme une trace ;
  - un participant actuel HORS du périmètre de qui modifie reste affiché dans
    le formulaire : à l'enregistrement, le service refuse plutôt que de le
    retirer en silence ;
  - « Modifier » est un bouton secondaire (règle 64), dans l'en-tête, à côté
    de « Rendre public/privé ».

## Outlook : alerte offline_access + RDV inconnus actionnables (18/12/2026)

Branche `lot/outlook-rdv-inconnus`, migration additive
`20261231400000_rdvs_outlook_traites`. Règle 89 d'AGENTS.md.

- **Choix pris sans attendre** (à confirmer) :
  - les gestes vivent dans **Ma journée** (carte « Rendez-vous Outlook à
    confirmer »), pas dans *Mes échanges*, masqué (règle 34) : c'est là que
    l'inconnu s'affichait. La remontée de *Mes échanges* ne recompte plus un
    rendez-vous écarté ;
  - la table ne garde que les rendez-vous ÉCARTÉS (`IGNORE`,
    `DEJA_CONSIGNE`) : un rendez-vous lié ou créé disparaît déjà par son P+
    (`sourceExterneId` de l'échange). `sourceExterneId` est unique seul (le test
    d'architecture l'exige), un identifiant d'occurrence Outlook étant propre à
    chaque agenda ;
  - « Lier » à une fiche qui a DÉJÀ un email : le P+ est consigné, l'email
    gardé, et l'écran le dit — l'adresse de l'invité n'est pas mise en
    `emailPerso` (une adresse pro n'a rien à y faire) ;
  - « Lier » refuse un contact opposé au démarchage, et ne propose ni les
    fiches grisées d'un collègue ni les opposés ;
  - l'entreprise proposée : le compte que portent déjà les contacts du même
    domaine s'il est UNIQUE, sinon le nom tiré du domaine
    (« acme-industrie.fr » → « Acme Industrie ») — seulement une proposition,
    `preparerCreationCompte` tranche ;
  - « déjà consigné » automatique : un P+ (non archivé) du contact à 24 h
    près de l'heure de l'agenda, quel que soit son état ou son auteur ;
  - un domaine du groupe = celui d'une adresse de collaborateur (hors
    messagerie grand public) : rien à régler quand une société s'ajoute.
- **Limite connue** : sur le poste, sans compte Microsoft connecté, le
  contrôle d'écran 103 n'éprouve que les refus et la page vide ; les chemins
  réussis le sont contre un faux Microsoft. À voir en recette avec un vrai
  agenda.

## Le CRM ne refuse rien PARTOUT, et un contact peut être dans plusieurs listes (18/12/2026)

Suite de la décision du même jour (section suivante) : le principe « le CRM
ne refuse rien tout seul, sauf l'opposition » vaut pour TOUTE entrée dans une
liste. Branche `lot/listes-sans-refus`, aucune migration.

- **Une seule porte, `refusDeComposition`** (`services/porte-des-listes.ts`) :
  la case de la fiche contact, l'ajout en masse de Comptes & contacts,
  l'import dans une liste, le déplacement et la composition. Mêmes quatre
  cases (réservé par un collègue cochée par défaut), opposition et archive
  toujours exclues. La fiche offre « Ajouter quand même » sur un refus de case
  ; l'ajout en masse et l'import nomment chaque écarté avec le même bouton.
- **Un contact peut être dans plusieurs listes** : `refusDeListeActive` et
  `refusDeChevauchement` sont supprimés. « Rouvrir » une liste n'en sort plus
  que l'opposé. Administration › Chevauchements des listes reste, comme
  information.
- **Règle 79 revue** : un P+ AJOUTE le contact à « Déjà rencontré » de son
  auteur, sans le retirer de ses autres listes (ni de leur campagne Flunter).
  Ne pas rappeler un contact qui a un RDV passe par la case « Exclure les RDV
  à venir ».
- **Choix pris sans attendre** (à confirmer par Louis) :
  - une ESN concurrente reste tenue hors de la liste à l'IMPORT et au
    déplacement des contacts d'un import (règle 5) : elle n'était pas dans
    les quatre cases, et c'est une règle d'import, pas un refus de liste ;
  - l'import juge sa liste EN FIN de fichier, en une seule passe de la porte
    (un import de 2 000 lignes ne fait pas 2 000 lectures des réservations) ;
  - la répartition entre BM (« une liste active par BM et par répartition »,
    un compte jamais coupé) n'est pas une porte d'entrée : elle ne change pas ;
  - un contact OPPOSÉ n'est plus sorti de ses listes par un P+ (rien ne sort
    plus personne d'une liste à un P+) ; les campagnes Flunter le retirent
    toujours (`signalerOppositionsAFlunter`).
- **À tester à l'écran** : la case d'une liste sur une fiche contact (un
  réservé refusé, puis « Ajouter quand même ») ; dans Comptes & contacts,
  cocher des contacts, ouvrir « Ce que la liste écarte » et ajouter ; l'import
  vers une liste (les cases sous « Ajouter à la liste », le bloc « Hors de la
  liste » au bilan) ; un RDV pris dans le Mode appel garde le contact dans sa
  liste.

## Flunter & composition de liste : le CRM ne refuse rien tout seul (18/12/2026)

Suite de l'incident du même jour (457 contacts retirés d'une campagne live).
Décision de Louis : à la composition d'une liste et à l'envoi vers Flunter, le
CRM n'exclut RIEN automatiquement, SAUF l'opposition au démarchage (règle 4).

- **La réservation ne retire plus personne d'une campagne** :
  `retirerLesReservesDesCampagnes` est supprimée, et l'envoi ne saute ni ne
  retire plus un réservé. Restent les retraits de l'opposé
  (`signalerOppositionsAFlunter`) et du sorti de la liste
  (`retirerLesSortisDesCampagnes`). Règles 25 et 54.
- **Quatre cases à la composition** (Mode appel et onglet Contacts) : clients,
  RDV à venir, appelés ces 14 derniers jours, réservés par un collègue ; seule
  la dernière est cochée par défaut. « Ajouter quand même » fait entrer un
  écarté d'un clic. Règle 80.
- **Choix pris sans attendre** (à confirmer par Louis) :
  - « appelé récemment » = un APPEL consigné par N'IMPORTE QUI dans les
    14 derniers jours (la fenêtre « sans réponse » de la réservation), quelle
    qu'en soit l'issue ;
  - la réservation d'un collègue se juge du point de vue du BM de la liste
    (qui la crée, ou son BM pour une liste existante), et suit la définition
    de la règle 54 (vrai échange 90 jours, sans réponse 14 jours) ;
  - l'archive reste exclue (une fiche archivée n'est plus suivie) ;
  - la règle « un contact dans UNE seule liste active, un compte chez un seul
    BM » (règle 87) restait un refus, et la case de la fiche, l'ajout en masse,
    le déplacement et l'import gardaient leur porte — DEUX CHOIX REMPLACÉS le
    même jour par la section précédente.
- **À tester à l'écran** : les cases sous « Nouvelle liste depuis cette
  sélection » et « Ajouter ces N contacts », le bilan nommé, « Ajouter quand
  même ». Après la mise en production : renvoyer la liste depuis la prod — les
  457 contacts doivent revenir dans la campagne.

## RDV plus clairs, statuts de contact, code couleur (18/12/2026)

Branche `lot/rdv-statuts-couleurs`, migration additive
`20261231390000_statuts_contact_rencontre`.

- **Tranché par Louis en cours de lot** (le prompt supposait des libellés
  d'avant le 14/12) :
  - les contacts affichés « Rencontré » (valeur `INTERESSE`) sont RECALCULÉS :
    avec un P+ effectué → `RENCONTRE`, sans → restent `INTERESSE` (« Intéressé ») ;
  - « À relancer » (`EN_DISCUSSION`) passe en « Contacté », et « Rappeler le… »
    pose « Contacté » (pas « Intéressé ») : un rappel n'est pas encore de
    l'intérêt.
- **Choix pris sans attendre** (à confirmer) :
  - Flunter : « Warm / Hot lead », « Intéressé » et un succès (gagné,
    qualifié) font « Intéressé » ; rappel, relance, discussion, RDV pris font
    « Contacté ». Le code de panel ECHANGE (« échange intéressant ») fait
    « Intéressé » ; RDV reste « Intéressé » (la règle 85 veut un RDV effectué
    dans le CRM pour « Rencontré ») ;
  - **jamais vers le bas** : un appel (Mode appel, Flunter) ne fait pas
    redescendre Contacté → Intéressé → Rencontré. Avant, « Rappeler » faisait
    repasser un « Rencontré » en « À relancer » ;
  - « Mes RDV » garde ses libellés (Prévu, Effectué, No-show, Annulé,
    décision du 16/12) ;
  - **effet sur le Mode appel** : les anciens « À relancer » devenus
    « Contacté » entrent dans le filtre « À relancer » (tout contacté sans
    suite y est, règle 74). C'est ce que Louis avait retiré le 15/12 pour
    `EN_DISCUSSION` ; à surveiller à l'écran.

## Import CV robuste : nom du fichier, zéro doublon (18/12/2026)

Louis ré-importe ses ~436 CV, dont ~40 déjà créés par un premier import raté
(noms bidon pris dans le texte, fiches sans clé). Branche
`lot/import-cv-robuste`, migration additive `20261231380000_empreinte_document`.

- **Le nom vient du nom du fichier, en premier** (`src/lib/cv/nom-du-fichier.ts`).
  Nom et prénom sont rangés comme le reste du CRM : capitalisés
  (« DUPONT Jean.pdf » → prénom « Jean », nom « Dupont »).
- **Zéro doublon** : empreinte SHA-256 du fichier (nouvelle colonne sur les
  documents) OU nom du fichier déjà attaché (les CV du premier import n'ont
  pas d'empreinte), en plus de l'email, du téléphone et du profil.
- **Choix pris sans attendre** (à confirmer par Louis) :
  - la réparation du nom exige trois choses : fiche retrouvée PAR SON FICHIER,
    nom qui ne partage AUCUN mot avec celui du fichier, aucune modification de
    « prénom » ou « nom » au journal. Un nom tapé à la main qui partage un mot
    (« Jean-Pierre Durand » / « DURAND JP.pdf ») n'est jamais touché ;
  - un fichier sans nom de personne (« CV.pdf », « scan_0001.pdf »,
    « Ingénieur DevOps.pdf ») retombe sur le nom lu dans le texte ; sans l'un
    ni l'autre, c'est un échec nommé ;
  - un faux « .pdf » est repassé sous l'extension que dit son contenu
    (Word, image) : le fichier rangé porte cette extension. Un contenu
    qu'aucun format accepté ne reconnaît reste un échec — la fiche n'est PAS
    créée sans CV, sinon un ré-import la recréerait ;
  - une fiche ARCHIVÉE retrouvée par son fichier n'est ni touchée ni recréée ;
  - deux CV DIFFÉRENTS d'une même personne (« DUPONT Jean.pdf » et
    « Jean Dupont v2.pdf ») font encore deux fiches s'ils n'ont ni email, ni
    téléphone, ni profil en commun : le nom seul ne dédoublonne pas (un
    homonyme existe). Le bilan les montre côte à côte.
- **À tester à l'écran** : Import › Importer des CV, déposer un paquet, puis
  le même paquet une seconde fois — tout passe en « Déjà dans le CRM », et
  « Noms corrigés » liste les fiches réparées.

## Import de CV en masse (18/12/2026)

Besoin de Louis : reprendre ~300 CV de candidats déjà rencontrés sans passer
par le sourcing éclair un par un. **Ce n'est pas le moteur d'import Excel** :
chaque CV suit la porte du sourcing éclair (règle 71) — lecture
(`lireProfil`), dédoublonnage du lot 4, `sourcerCandidat` pour une fiche
nouvelle, rangement ordinaire pour une fiche connue.

- **Le dédoublonnage lit l'email, le téléphone ET le profil** : le prompt
  disait email puis profil ; le téléphone est une clé du lot 4 que
  `sourcerCandidat` refuserait de toute façon. Sans lui, un CV au même numéro
  tomberait en « échec » au lieu de compléter sa fiche.
- **« Recréable » = ni email, ni téléphone, ni profil** : ce cas se recréait
  au second passage — REMPLACÉ le même jour par l'import robuste (section
  précédente), qui retrouve la fiche par son fichier.
- **Une fiche connue qu'on ne voit pas** (vivier, règle 17) n'est pas
  touchée : « elle existe, suivie par X ». Deux fiches différentes pour les
  clés d'un même CV : rien n'est modifié, à trancher à la main.
- **Les compétences** ne se complètent que si la fiche n'en a AUCUNE
  (règle 5) : le sourcing éclair, lui, ajoute à la liste — ici personne ne
  relit.
- **Le parcours lu** naît avec la fiche nouvelle (30 lignes au plus), comme au
  sourcing éclair où il est gardé par défaut ; sur une fiche connue, il n'est
  pas ajouté.
- **SharePoint de la recette** : la recette n'a PAS de SharePoint (décision
  du 25/11/2026, EXPLOITATION étape 11) — `idBibliothequeSharePointRecette`
  est un paramètre à part, vide, et l'identité managée de la recette n'a
  aucun droit `Sites.Selected` sur le site de production. Ses dépôts vont sur
  le disque de son application. Aucun essai n'a touché le SharePoint de
  production.

## Incident Flunter du 18/12/2026 — la recette n'écrit plus chez Flunter

**Constat** : 457 contacts retirés d'une campagne Flunter LIVE entre 10 h 52 et
11 h 44, par la clé API, par le CRM.

**Ce qui retire un contact d'une campagne** (tout passe par
`retirerDeLaCampagne`, `src/lib/flunter/ecriture.ts`, `DELETE
/campaigns/{campagne}/contacts/{contact}`) :
- `signalerOppositionsAFlunter` (`flunter-envoi.ts`) — les contacts OPPOSÉS
  seulement (« ne pas appeler » puis retrait) ;
- `retirerLesReservesDesCampagnes` (même fichier) — tout membre RÉSERVÉ par un
  autre que le propriétaire de la campagne (règle 54) — SUPPRIMÉE le même jour
  (« Flunter & composition de liste », ci-dessus) ;
- `retirerLesSortisDesCampagnes` (`flunter-sorties.ts`) — tout membre sorti de
  la liste, d'une liste terminée ou d'une campagne REMPLACÉE ;
- le dernier lot d'un envoi (`envoyerListeAFlunter`) — sortis et réservés de
  cette campagne-là.

**Ce qui les déclenche** : chaque envoi d'une liste, et chaque relecture
`FLUNTER_AUTO` (ouverture de Ma journée ou du Mode appel, cinq minutes au moins
par personne) — `relireAppelsFlunterSiDu` appelle `signalerOppositionsAFlunter`,
qui enchaîne les deux autres rattrapages. Au plus 100 retraits par passage :
457 en 52 minutes, c'est cinq passages ou plus.

**Le mécanisme qui retire des contacts DÉJÀ APPELÉS** :
`retirerLesReservesDesCampagnes`. Un appel consigné réserve le contact à son
auteur (90 jours décroché, 14 sans réponse) ; si l'auteur n'est pas le
propriétaire de la campagne dans la base de CET environnement, le contact sort.
Les rattrapages jugent l'état de LEUR base : la base de recette ne sait rien
des appels, des listes ni des propriétaires de la production, et elle ne
devrait donc jamais écrire dans les campagnes que la production fait vivre.

**Décision** : tant que la recette partage l'organisation Flunter de la
production, `ENVOI_FLUNTER` et `FLUNTER_AUTO` y sont COUPÉS
(`coupeEnRecette`, `src/lib/interrupteurs.ts`) : plus aucune écriture chez
Flunter depuis la recette (envoi, « ne pas appeler », trois rattrapages,
propriétaire d'une campagne). La lecture à la demande (`CONNEXION_FLUNTER`,
bouton) reste. La production ne change pas.
`tests/services/recette-sans-ecriture-flunter.test.ts`. Le jour où la recette a
sa propre organisation Flunter, on rallume en retirant `coupeEnRecette`.

## 3 · Décisions en attente

Chacune bloque quelque chose. La date est celle où la question s'est posée.

| Depuis | Question | Ce qui en dépend | Qui tranche |
|---|---|---|---|
| 18/12/2026 | **Ouvrir Microsoft Graph en ligne pour l'agenda (lot « RDV Outlook à confirmer »)** — trois gestes de Louis, sur la manip d'EXPLOITATION (§ 3, « Ouvrir Microsoft Graph en ligne ») : (1) l'affectation de l'inscription Outlook — **A** ne plus l'exiger (recommandé, comme la connexion au CRM depuis le 04/12/2026), ou **B** y affecter chaque collaborateur ; (2) créer, ou non, une inscription « Outlook (recette) » pour vérifier en recette avant la production (sinon, la première vérification se fait en production) ; (3) rouvrir ensuite *Mes échanges* dans ⌘K et la bulle, ou la laisser masquée — les rendez-vous arrivent de toute façon dans Ma journée. | Le coupe-circuit `AGENDA_OUTLOOK` (allumé en recette et en production le 18/12/2026, branche `lot/allumer-agenda-outlook`) ; la connexion Microsoft de chacun en ligne, donc aussi l'email d'information RGPD (`Mail.Send`) | Le propriétaire |
| 09/12/2026 | **Attribuer chaque étape du recrutement à son auteur exact, et fixer des objectifs de recrutement ?** Le tableau de bord compte RT, R+ et D+ du recrutement pour le porteur du CANDIDAT, et un sourcé pour son porteur actuel : aucune colonne ne dit qui a créé un candidat, et `etapeParId` ne garde que la dernière étape d'un positionnement. Ajouter `rtParId`, `rPlusParId`… (migration additive, remplies à partir de leur mise en service) et des objectifs « Sourcés » / « Entretiens » au catalogue (`INDICATEURS_OBJECTIF`) rendrait « ce que J'AI fait » exact à l'étape près, et allumerait les anneaux du bloc Recrutement. | Bloc Recrutement du tableau de bord, « Mon équipe » | Le propriétaire |
| 25/11/2026 | **Quel service d'IA pour l'assistant de compte (point I2) ?** *Décision reportée par Louis le 25/11/2026 : `ASSISTANT_COMPTE` reste éteint.* L'interface est prête (`src/lib/ia/assistant-compte.ts`, `assisterSurUnCompte` dans `services/ia.ts`), branchée sur aucun adaptateur, derrière l'interrupteur `ASSISTANT_COMPTE` éteint partout. Ce qui partirait ne porte ni nom de personne ni donnée de candidat ou de consultant. Brancher = choisir le service, écrire `assisterSurUnCompte` dans son adaptateur, allumer l'interrupteur en recette. | Résumé de compte, questions sur la carte, suggestions | Le propriétaire |
| 25/11/2026 | **Revenir sur PostgreSQL Azure, et quand ?** La base est chez Supabase (Paris) depuis le 25/11/2026 : Microsoft n'a plus de capacité Burstable en France Central (support, demande n° 2611180050004621), et General Purpose coûte ≈ 10 fois plus. Le retour est écrit pas à pas (`EXPLOITATION.md` §3 bis) : `BASE_AZURE=true`, rôles, adresses au coffre, `transferer-la-base --source en-ligne`. Seule une création réussie prouve que la place est revenue. | Le coût (≈ 23 €/mois de Supabase Pro contre 0 € de B1ms pendant les gratuités) ; un seul fournisseur | Le propriétaire |
| 25/11/2026 | **Fermer la base Supabase par adresse IP (option B) ?** Option A retenue le 25/11/2026 : joignable depuis Internet, protégée par mot de passe long, chiffrement et rôles fermés. L'option B (adresses de sortie d'App Service seulement, migrations lancées depuis Azure) se fait sans rien défaire. | La surface d'attaque de la base | Le propriétaire |
| 18/11/2026 | **Rouvrir la remontée des emails et l'analyse de réunion en ligne ?** Le CRM ne demande que quatre droits Graph (`offline_access`, `User.Read`, `Calendars.Read`, `Mail.Send`) ; `Mail.Read`, `OnlineMeetings.Read` et `OnlineMeetingTranscript.Read.All` attendent le point I2 de l'audit. Rouvrir = déplacer la portée dans `PORTEES_DEMANDEES` (`jeton-graph.ts`) + nouveau consentement + réglage Teams des transcriptions. | *Mes échanges* (emails), *Réunions* | Le propriétaire |
| 28/10/2026 | **Autorise-t-on un service d'IA en ligne ?** `CLE_API_ANTHROPIC` est documentée dans le jour J, mais l'infrastructure ne la lit pas — volontairement : la règle 23 fait de cette activation une autorisation explicite. | L'analyse des réunions Teams en production | Le propriétaire |
| 28/10/2026 | **Faut-il avertir quand une facture est rattachée à la mission d'un AUTRE client ?** `affecterMissionAFacture` vérifie le droit, la facture, la règle de la référence et l'existence de la mission — mais jamais que la mission porte le même compte. Rien n'empêche donc de rattacher une facture Atlas à une mission Nova Retail. Un refus dur serait faux (un groupe facture pour sa filiale) ; un avertissement, peut-être pas. | Le « rapprochement faux » que la règle 26 redoute : il déplace du chiffre d'affaires d'un client à l'autre et ne se voit qu'à la fin du trimestre | Le propriétaire |
| 05/11/2026 | **Où est « Équipe interne support » ?** Cette fiche, à retirer du jeu de démonstration, n'est ni dans `prisma/seed.ts`, ni dans l'historique git, ni dans la base du Mac. L'ancien jeu avait une utilisatrice SUPPORT (Myriam Tissot), retirée au lot 8 ; la fiche vit sans doute dans la base locale du PC, désactivée par la migration du lot 8. | Le nettoyage demandé : sur le PC, `npm run db:seed` la fait disparaître, ou « Départ… » sur sa ligne | Le propriétaire |
| 16/11/2026 | **Convertir les objectifs de la base RÉELLE.** Aperçu calculé en lecture seule : 2 objectifs actifs (Antoine CERF, P+ 32 et RDV 25 en novembre), aucun conflit ; novembre repris à l'identique, puis 32 / mois et 25 / mois à partir du 1er décembre (décembre 33,5 et 26,2). La base réelle n'a pas encore les tables des lots 10f, 10g, 11b ni de ce lot : la migrer, puis cliquer « Convertir » dans Administration › Charge et point hebdo. | Les objectifs de la base réelle | Le propriétaire |
| 16/11/2026 | **Migrer la base RÉELLE pour le variable**, puis y saisir les barèmes, le poste de chacun et les lettres d'objectifs ; donner « voir les salaires et les TJM d'achat » aux habilitations business si le détail de la marge doit leur être lisible. | Le variable réel | Le propriétaire |
| 02/12/2026 | **Payfit : le journal comptable suffit-il ?** Décidé par Louis : ni bulletin PDF, ni notes de frais, ni CRA par l'API ; l'option « journal comptable » est PRÊTE (`src/lib/finance/payfit.ts`, interrupteur `CONNEXION_PAYFIT`, EXPLOITATION § 4.8). La documentation confirme le détail PAR SALARIÉ (`contractId`, `employeeFullName` sur chaque écriture) — À CONDITION que l'export comptable de Payfit soit réglé « par salarié ». Reste à vérifier avec une vraie clé : détail présent, montants en euros (déduit des exemples, non écrit), coût = débits − crédits des comptes 64 conforme au bulletin. Si non : on garde l'export déposé. Avant d'allumer en production : afficher la source du coût (« Payfit, reçu le … ») là où la marge réelle et le variable le montrent | Coût employeur réel, marge réelle, variable | Le propriétaire, avec une vraie clé |

## 4 · Modifications approuvées, pas encore faites

| Quoi | Pourquoi | Bloqué par |
|---|---|---|
| **Recopier `CLE_CHIFFREMENT_JETONS`** dans un gestionnaire de mots de passe | Elle ne vit que dans le `.env` du poste. Sa perte ne coûte qu'une reconnexion par personne, mais autant ne pas la payer. | Rien — deux minutes |
| **Passer `vectio-crm-prod` en Supabase Pro au plus tard 7 jours après l'ouverture à l'équipe**, puis vérifier le lendemain que la sauvegarde quotidienne apparaît (*Database → Backups*). Décision du 25/11/2026 : lancement en gratuit, tout configuré comme en Pro (`EXPLOITATION.md` §3, « Après l'ouverture à l'équipe ») | La sauvegarde quotidienne de Supabase sur les vraies données | Louis |
| **Écrire `sslmode=verify-full` dans les adresses de base rangées aux coffres** (aujourd'hui `sslmode=require`). Le pilote `pg` actuel traite déjà `require` comme `verify-full` (certificat vérifié), mais annonce qu'en version 9 il adoptera le sens de libpq, plus faible ; l'avertissement « SECURITY WARNING » s'affiche à chaque connexion. À changer dans `poser-la-base-supabase.sh` et dans les deux coffres, puis redémarrer les sites. Vérifier avant que Prisma (migrations) et `pg_dump` acceptent `verify-full` avec le certificat de Supabase | Que la vérification du certificat ne dépende pas d'une version de pilote | Claude Code, sur une branche |
| **Renouveler l'autorité de certification de Supabase avant le 26/04/2031** (`certificats/supabase-racine.crt`, « Supabase Root 2021 CA », ajoutée le 25/11/2026). Expirée, l'application refuserait la base | La connexion vérifiée à la base | Claude Code, si la base est encore chez Supabase |
| **Exécuter le lot 3b dans Azure** : les commandes Cloud Shell de `EXPLOITATION.md` §3, une par une, dans l'ordre (la base : §3 bis, Supabase). Le code, le Bicep, les scripts et les workflows sont prêts (18/11/2026) ; **le Bicep n'a encore été compilé par aucun outil Azure** — la première compilation est celle de l'intégration GitHub au premier push, puis le `what-if` de Cloud Shell | Mettre le CRM en ligne | Louis, en Cloud Shell ; l'associé pour les consentements, SharePoint et le MFA |
| **Tester une restauration de sauvegarde AZURE**, puis la noter au journal des opérations (`EXPLOITATION.md` §9). La sauvegarde LOCALE de la base réelle, elle, a été restaurée le 05/11/2026 (§2 quinquies) | On découvre qu'une sauvegarde ne marche pas le jour où on en a besoin | Le lot 3b |
| **Refaire la répétition de restauration une fois la base réelle remplie** (au premier mois) : celle du 05/11/2026 l'a faite sur une base réelle vide, et sur la démo pour les données | Une restauration de structure ne prouve pas qu'on retrouve SES données | Que la base réelle contienne des données |
## 2 · Idées à étudier

Aucune n'est urgente. Elles sont ici pour ne pas être réinventées.

- **L'information RGPD hors du sourcing éclair** (lot 10e) : faut-il poser
  aussi l'échéance d'un mois sur un candidat créé par le formulaire ou par
  l'import ? L'article 14 s'applique dès que les données ne viennent pas de
  la personne. Aujourd'hui non, pour ne pas mettre l'historique en alerte.
- **Le référentiel de compétences en table modifiable** (lot 10e) : il vit
  dans `referentiels.ts` ; une table l'ouvrirait au COSMIC FOUNDER.
- **Les limites connues du lot 9d** (sociétés et accès partagés) :
  - sur un compte partagé en LECTURE SEULE, les boutons « Modifier » et
    « Ajouter un contact » restent affichés ; le service refuse, mais l'écran
    ne grise pas encore ;
  - un compte se crée dans l'ENTITÉ ACTIVE (le logo) quand elle est l'une de
    vos sociétés : le formulaire de compte n'a pas encore de choix de
    société, à la différence de celui du besoin ;
  - une société AJOUTÉE prend le thème graphique par défaut : les couleurs de
    Mistral et de Consulting sont dans la charte, pas en base ;
  - un import qui rattache un contact au compte d'une autre société lui donne
    la société de ce compte, sans le dire dans le bilan ;
  - une demande d'accès n'envoie pas d'e-mail : le Founder la voit au
    compteur de « Demandes d'accès ». Le CRM ne fait que LIRE Microsoft.

- **Un navigateur piloté (Playwright) pour l'interactivité.** `npm run test:ecrans`
  couvre ce que le serveur rend ; il ne voit rien de ce qui se passe après
  l'hydratation — un bouton qui ne réagit pas, une mise en page qui déborde.
  Coût : ~300 Mo de navigateurs et une dépendance de plus.
- **Masquer les objets d'erreur dans les journaux de production.**
  `console.error(message, erreur)` peut y envoyer un extrait de requête Prisma.
  Sans gravité en local ; en ligne, cela part dans Application Insights.
- **Tests de migration** : appliquer les migrations à une base peuplée dans
  l'intégration continue. Aucune ne l'a jamais été.
- **Un nom de domaine propre** (`crm.vectio-consulting.fr`). L'infrastructure l'accepte
  déjà (`hotesMcpSupplementaires`), il n'y a qu'à le brancher.
- **`npm run test:ecrans` devrait refuser un serveur qu'il n'a pas démarré,
  ou au moins dire quelle version il interroge.** Il se sert de ce qui répond
  déjà sur le port — c'est ce qui le rend rapide —, mais un `next start`
  resté en arrière-plan après un échec lui fait contrôler du code périmé, et
  il passe au VERT sans avoir rien vérifié. Rencontré le 05/11/2026 en
  essayant de rendre un nouveau contrôle rouge : il restait vert alors que le
  code était cassé pour de bon. Une empreinte du build affichée au démarrage
  suffirait sans doute.

---

## Listes par BM — lot 1 sur 3 (16/12/2026)

Règle 87. Décisions de Louis du 16/12/2026 : liste active = liste ordinaire
non terminée ; Répartir ne change jamais le porteur d'un compte et reste aux
Founders ; un contact réservé par B va chez B sauf conflit (alors écarté et
nommé) ; on ne corrige pas les chevauchements d'avant.

**Choix pris en codant** (chacun se défait en un commit) :

- Une liste sans BM écrit (lignes d'avant la migration, ou créées sans) a
  pour BM celle ou celui qui l'a créée (`bmDe`) ; la migration recopie déjà
  `creeParId` dans `proprietaireId`.
- « Répartir » range les comptes libres du plus gros au plus petit chez le BM
  le moins chargé : les parts sont égales en CONTACTS, à un compte près.
- Un contact déjà dans une autre liste du MÊME BM n'est pas déplacé par
  « Répartir » (sans « redistribuer ») : il est compté « déjà en place ».
- ~~Relancer une répartition dont la liste d'un BM a été terminée la ROUVRE~~
  — **remplacé le 16/12/2026 par Louis** : une répartition ne rouvre JAMAIS
  une liste terminée, elle crée une nouvelle liste pour ce BM
  (« <nom> – <BM> (2) » ; l'index unique ne porte que sur les listes
  actives). « Rouvrir » reste un geste manuel qui REVÉRIFIE chaque contact :
  déjà chez un autre BM, compte attribué ailleurs ou opposé → il sort de la
  liste, nommé avec sa raison, journalisé. Rouvrir est refusé si la même
  répartition a déjà une liste active pour ce BM.
- Les BM proposés sont les personnes actives de la société filtrée, profils
  non commerciaux exclus ; on peut en ajouter d'autres.

**Ajouts du 16/12/2026 (demandes de Louis après les écrans)** :

- **Porteurs des comptes** (`/comptes/porteurs`, Founders, depuis l'onglet
  Comptes et la page « Répartir ») : combien de comptes, de clients et de
  contacts porte chacun, société par société. La production ne se lit pas
  depuis le poste (règle 40) : c'est cet écran qui donnera la répartition
  réelle, une fois en recette puis en production.
- **Réattribution des comptes en masse** (même page,
  `services/reattribution-comptes.ts`) : un porteur d'origine (ou « sans
  porteur »), une recherche facultative, des BM ; chaque compte va à un BM de
  sa société, le moins chargé en contacts ; un compte déjà chez un BM choisi
  ne bouge pas. Aperçu, puis écriture par `attribuerComptes` (paquets de 500,
  journal fiche par fiche, contacts qui suivent au choix). **Choix pris** : les
  CLIENTS ne sont jamais réattribués en masse (règle 29 : un compte ouvert
  appartient à qui l'a ouvert) ; ils sont nommés dans l'aperçu et se
  réattribuent un par un depuis leur fiche.
- **Terminer plusieurs listes** (page Listes, Founders) : on coche, l'aperçu
  dit combien de contacts seront libérés (dans aucune autre liste active),
  puis on confirme ; une liste du CRM ou déjà terminée est nommée et ignorée.

**Préalable aux lots 2 et 3** : `scripts/flunter/verifier-champs-api.sh`,
lancé par Louis dans Cloud Shell (la clé Flunter ne vit qu'au coffre de
recette). Il dit, sur les 20 derniers appels réels, si `user.uuid`,
`user.email`, `campaign.uuid` et `createdAt` sont présents, sans afficher de
donnée personnelle. Avec `--tester-proprietaire`, il DEMANDE l'uuid d'une
campagne de test et l'adresse d'un collègue, attend un « OUI », confie la
campagne au collègue, RELIT (Flunter ignore sans erreur le changement si la
clé n'est pas celle d'un manager), la rend à son propriétaire et relit encore.
Chaque `PUT` envoie le nom ET le propriétaire — les seuls champs que l'API
accepte, et seuls les champs fournis changent ; les contacts sont comptés
avant et après. Résultat à relire ensemble avant de coder.

**Résultat de la vérification (16/12/2026)** : Flunter a répondu **401** à
la clé de recette (`flunter-cle-api`, `kv-vectio-crm-recette`) — la clé est
refusée, donc **Flunter ne marche probablement pas en recette aujourd'hui**
(envoi, import). Louis a décidé de ne pas attendre : lots 2 et 3 codés avec
des lectures DÉFENSIVES (ci-dessous), à vérifier en recette quand la clé
sera remplacée.

## Objectifs personnels à toutes les échelles (18/12/2026)

Lot demandé par Louis : saisir l'objectif personnel comme celui d'une société.
Choix pris en le faisant :

- **ÉCRIRE LES MOIS, PAS RÉSOUDRE À LA LECTURE** : l'objectif d'une société se
  résout à la lecture ; celui d'une personne, lu par la cascade, le point
  hebdo, Ma journée et le variable, reste fait de lignes MENSUELLES. Une
  saisie de trimestre ou d'année y écrit sa part (origine `DIVISION`). Ainsi
  aucune lecture ne change, et un mois passé ne bouge pas (règle 38) — ce
  qu'une résolution à la lecture n'aurait pas garanti. La division est la
  même que celle de la société (`partsDesMois`, `src/lib/periodes-objectifs.ts`).
- **CONSÉQUENCE : l'année se lit comme la somme de ses mois**, donc la valeur
  tapée ARRONDIE AU-DESSUS (100 → 9 par mois → 108). Une année tapée en cours
  d'année ne remplit que les mois restants : elle se lit alors avec les mois
  passés tels qu'ils étaient.
- **« TAPÉ POUR LUI-MÊME » = protégé** : `SAISIE` et `ARRONDI` (la conversion
  de l'ancien rythme, qui était un objectif en vigueur). Seule une saisie au
  mois les change ; une nouvelle saisie de trimestre ou d'année remplace ses
  propres parts (`DIVISION`), et une saisie vide les retire.
- **EN NOIR** : toute valeur fixée par quelqu'un, à n'importe quelle échelle
  (y compris une part divisée) ; grise, seulement ce que le CRM propose
  (entonnoir, part du N+1, semaine ÷).
- **LIMITE VUE À L'ÉCRAN, ANTÉRIEURE AU LOT** : une part perso choisie sans
  objectif de périmètre n'est pas affichée (« — ») — ni au mois, ni à l'année
  — et ne peut donc pas être vidée depuis l'écran.

## RDV Outlook à confirmer dans Ma journée (18/12/2026)

**Le diagnostic.** Le jeton délégué Graph ne s'obtenait pas en ligne pour une
raison de CODE, pas d'Easy Auth : l'adresse de retour était calculée par
`requete.nextUrl.origin`, que la version construite (`node server.js`)
reconstruit derrière App Service avec l'hôte et le port du CONTENEUR.
Microsoft refusait donc toute connexion (AADSTS50011). Corrigé par
`src/lib/graph/adresse-retour.ts` (hôte et protocole transmis par le
frontal). S'y ajoutent deux points d'Entra, à faire par Louis : l'affectation
requise sur l'inscription Outlook (AADSTS50105) et l'absence d'inscription en
recette. Le magasin de jetons d'Easy Auth a été écarté (deux chemins de code,
renouvellement par le navigateur seulement, droits Outlook imposés à la
connexion au CRM). Détail : EXPLOITATION § 3, « Ouvrir Microsoft Graph en
ligne ».

**Choix pris sans attendre.**
- Fenêtre relue : 14 jours en arrière, 30 jours devant (90 depuis le
  21/12/2026, voir « Agenda Outlook : la fenêtre tenue »). Un RDV passé se
  consigne en P+ réalisé (compte rendu et prochaine action facultatifs,
  Business first — règle 63), un RDV à venir en P+ « pris ».
- La confirmation RELIT l'agenda : objet, date, contact et compte ne viennent
  jamais de la demande, seuls le compte rendu et la prochaine action.
- Une réunion sans participant EXTERNE (même domaine que le compte Microsoft
  connecté, ou collaborateur du CRM) est ignorée. Un contact opposé fait
  taire le rendez-vous entier, même comme « inconnu ». Un contact hors de vue
  n'est pas nommé : le rendez-vous se lit comme celui d'un inconnu.
- « Interlocuteur inconnu » : listé à part (replié), NON consignable ; pas de
  création de contact depuis la carte (le plus simple, à ajouter si besoin).
- Pas de « C'est déjà fait » (le RDV saisi à la main avant) : un RDV Outlook
  ne disparaît que consigné par la carte. À ajouter si le doublon gêne.
- Le coupe-circuit `AGENDA_OUTLOOK` ferme aussi *Mes échanges*
  (`remonterEchanges`, `consignerRendezVous`) : tout ce qui lit Graph en
  dehors de l'email RGPD. La connexion du compte et l'email RGPD ne sont PAS
  derrière lui (ils n'en dépendaient pas avant).
- `creerActivite` reçoit l'heure de l'appelant (quatrième paramètre
  facultatif), transmise à `preparerCreationActivite`.

## Attribution, visibilité, recherche, Flunter, interrupteurs (18/12/2026)

Lot demandé par Louis en sept parties (A à G). Choix pris en le faisant :

- **A — Import sans porteur** : le repli sur qui importe disparaît de TOUS
  les imports (contacts, signaux, panels). Un compte créé par l'import prend
  le porteur de la ligne qui le CRÉE : sans BM sur cette ligne, il naît sans
  porteur, même si une ligne suivante en désigne un (règle 5 : un porteur
  vide se remplit au réimport). La TÂCHE d'un signal reste assignée à qui
  importe : une tâche sans personne ne serait faite par personne.
- **B — « Libérer »** : seulement les comptes de SON équipe
  (`estDeSonEquipe`, comme `attribuerComptes`), clients exclus et nommés,
  par paquets de 500, journal fiche par fiche. Le mode « fiches d'un import »
  part des CONTACTS de ce lot et de leurs comptes.
- **C — Fiches d'un collègue grisées** : une recherche par email ou numéro
  trouve aussi la ligne grisée — elle ne dit que le nom, l'entreprise et qui
  suit, ce que le dédoublonnage disait déjà (règle 17). L'export de la liste
  garde ses coordonnées masquées. Une fiche compte s'ouvre en entier dès
  qu'on y voit un besoin, une mission ou un contact.
- **D — Sans accents par des colonnes GÉNÉRÉES** (`translate`, PostgreSQL de
  base), pas par l'extension `unaccent` : chez Supabase, le rôle de
  l'application ne peut pas créer d'extension, et Prisma ne sait pas appeler
  `unaccent` dans une clause. Les deux tables (migration, `sansAccents`) sont
  confrontées par un test. Étendue au Mode appel et à ⌘K (qui relit les
  listes). La migration, d'abord datée avant les lots fusionnés le même
  jour, a été redatée (`20261231360000`) pour s'appliquer après eux.
- **E — Première lecture Flunter sur 90 jours** : « première » = aucune ligne
  `lectures_flunter`. Une première lecture EN ÉCHEC retire la ligne, pour que
  la reprise de 90 jours ne se perde pas ; tant que Flunter est en panne, la
  relecture est donc retentée à chaque ouverture d'écran (une requête, qui se
  tait), au lieu de toutes les cinq minutes.
- **F — `LISTES_PAR_BM` retiré** : l'instantané « éteint = comme avant »
  (`flunter-sans-listes-par-bm.test.ts`) est supprimé, il décrivait un mode
  qui n'existe plus. Deux tests Flunter ont été réécrits : une liste n'a plus
  qu'UNE campagne (celle de son BM), donc « deux campagnes de la même liste »
  ne se produit plus ; et un sortant quitte la campagne par le rattrapage des
  sorties, au début de l'envoi, plus par le décompte de l'envoi. La tuile
  « Chevauchements des listes » apparaît désormais en production.
- **CI rouge après la fusion (run #257), corrigée** : le contrôle d'écran 26
  (« la carte d'un compte n'expose pas un candidat ») cherchait un compte
  dont le BM sans équipe ET le porteur d'une mission ouvrent la carte. Depuis
  la partie C, le compte d'un collègue ne s'ouvre qu'en résumé, sans carte ;
  sur le poste, d'anciens contrôles avaient laissé des comptes SANS porteur
  parmi les quarante premiers, que tous ouvrent — jamais sur la base fraîche
  de la CI. Le contrôle crée désormais son propre compte libre. Leçon : un
  contrôle qui TIRE une fiche dans la démo dépend de ce que le poste a
  accumulé ; il crée ce qu'il juge.
- **G — `DOSSIER_COMPETENCES` retiré** : le générateur par règles est ouvert
  partout ; la page « Activez Claude pour l'ouvrir » disparaît. La case
  « Dossier » d'Administration › IA ne gouverne plus que Claude.

## Bonus / malus manuel de challenge (18/12/2026)

Demande de Louis : ajouter à la main des points ponctuels dans un challenge,
sans rien coder dans le comptage. Choix pris :

- **Une table, `ajustements_challenge`**, avec ce qu'il demandait (challenge,
  participant, points, motif, date, auteur) PLUS `archiveLe` / `archiveParId` :
  « une ligne posée par erreur se retire » sans suppression (règle 8) exige
  ces deux colonnes. Migration additive.
- **Le total se calcule dans `classementVrai`**, le seul calcul du score : le
  classement en direct, la place d'il y a sept jours et le classement figé à
  l'échéance comptent donc les mêmes ajustements. Pour la place d'il y a sept
  jours, un ajustement compte s'il était posé et pas encore retiré à cette
  date.
- **Une équipe reçoit les ajustements de ses membres** : l'ajustement vise
  toujours une PERSONNE, comme demandé, même dans un challenge par équipes.
- **Refusé** : sur un challenge financier (son score est en euros, pas en
  points), sur un challenge figé OU échu (le classement d'un challenge échu
  se fige à la prochaine lecture : un ajustement posé juste avant ce gel
  serait arbitraire), et pour une personne qui n'y participe pas.
- **Points** : un entier non nul, au plus 10 000 en valeur absolue (garde-fou
  contre une faute de frappe).
## Nationalité sur la fiche candidat (18/12/2026)

Décision de Louis : la nationalité est collectée. Elle INVERSE l'ancienne
règle 16 (« jamais de colonne nationalité : seule compte l'autorisation de
travailler en France »), voulu et assumé ; les deux tests qui l'interdisaient
(`import-candidats.test.ts`) ont été changés en conséquence, pas contournés.
Choix pris :

- **Texte libre** (`Candidat.nationalite`), aucune liste fermée, migration
  additive. Visible de TOUS ceux qui voient la fiche, aucune permission
  dédiée (demande explicite).
- **Absente d'une modification complète = inchangée** (`texteGarde`) : le
  formulaire « Modifier » ne porte pas le champ, il ne doit pas l'effacer.
  Elle se saisit et se corrige sur place, sur la fiche candidat et consultant.
- **L'autorisation de travail reste un champ distinct** : « Française » lu
  dans la colonne de l'autorisation reste « À vérifier » (test gardé, renommé).
- **RGPD** : vidée à l'anonymisation (et dite dans la confirmation), rendue
  par l'export du droit d'accès, ajoutée au registre (`docs/RGPD-REGISTRE.md`).
- **Rien n'est imprimé dans un document généré** : le catalogue des champs de
  modèle (`CHAMPS_MODELE`) ne la propose pas — `PLAN-BIBLIOTHEQUE-DOCUMENTAIRE`
  D3 inchangé. À décider si un contrat doit la porter un jour.
- **À vérifier par Louis** : l'information RGPD envoyée aux candidats sourcés
  et la mention d'information du registre ne citent pas encore cette donnée.

## Visibilité des consultants et retour arrière dans Besoin & RT (17/12/2026)

**Visibilité.** Décision de Louis : un consultant EN MISSION (ou « à
démarrer ») ne se voit plus que de ceux qui le suivent — son porteur, le
porteur de sa mission, leur ligne, les Founders. Elle REMPLACE le partage
de l'occupation de la règle 19 vis-à-vis des extérieurs : avant, un BM hors
périmètre voyait « pris jusqu'au X » sans le détail ; il ne voit plus rien.
La règle existait déjà pour les candidats (`filtreVivier`,
`personneVisible`) ; la liste Consultants (`listerConsultants`, qui reçoit
désormais un contexte), la fiche (`lireFicheConsultant` → `refusSurPersonne`)
et le titre de la page (`lireNomConsultant`) l'appliquent. Pour un
consultant visible, rien d'autre ne change : occupation calculée sur toutes
ses missions, missions hors périmètre annoncées en nombre, masque du salaire.

Écart trouvé et corrigé : `filtreVivier` ignorait les fiches SANS porteur
qu'une direction à portée groupe, hors du Groupe, voit par
`personneVisible` (règle 17 : une fiche sans porteur revient à la
direction). La clause SQL passe par `clausePyramide`, comme le verdict.

**Les chiffres restent globaux** (ajustement de Louis, même jour) : les
lignes suivent la visibilité, mais le nombre de consultants, ceux en
mission, en intercontrat et le taux d'intercontrat de la page se calculent
sur TOUT le groupe, les mêmes pour un BM et un Founder
(`lireEffectifConsultants`) — un taux calculé sur ce qu'on voit serait
faussé par ce qu'on cache. Même calcul que la liste, sans le filtre du
vivier ; le filtre « Société » les restreint (un choix d'affichage, le même
pour tous), ni la recherche ni « intercontrat seulement ». Ce sont des
nombres : aucun nom ni client n'en sort.

**Motif « Erreur de saisie »** ajouté aux motifs d'annulation d'une mission
(`ERREUR_SAISIE`) : un R+ posé par un mauvais clic se défait par le retour
arrière avec ce motif. Les anciens motifs ne changent pas.

**Retour arrière.** La consigne supposait que `changerEtapePositionnement`
annulait la mission née du R+ : il REFUSE et demande de l'annuler d'abord ;
et il refusait RT → Shooté. Choix de Louis : la fenêtre du retour R+ → RT
demande le motif d'annulation (liste existante, règle 62) et appelle
`annulerMission` puis `changerEtapePositionnement` — deux services
existants, deux écritures journalisées l'une après l'autre (si la seconde
échoue, la mission reste annulée et la fenêtre ne refait que la seconde) ;
le refus RT → Shooté est levé, depuis le RT seulement. Le verrou du D+
existait (`POSITIONNEMENT_MISSION_DEMARREE`). Il porte sur la mission du
positionnement : un besoin démarré n'offre pas le bouton ←, mais un autre
candidat du même besoin reste corrigeable depuis la fiche du besoin.

## Listes par BM — la répartition suit la cascade (correctif du 16/12/2026)

Demande de Louis : vérifier que « Répartir » et « Changer le BM d'une liste »
ne décident pas sur le nom « Founder ». Constat : ils passaient bien par
`REPARTIR_SES_COMPTES`, mais le BM CHOISI n'était borné nulle part — tout
utilisateur actif était proposé et accepté. Sans effet pour les Founders
(périmètre total), faux pour un manager qui recevrait la permission.
Corrigé : les trois gestes (changer le BM, Répartir, Réattribuer) et leurs
menus passent par `estDeSonEquipe`, la règle d'`attribuerComptes`, écrite
une fois ; la réattribution lit le rattachement au Groupe par
`SELECTION_RATTACHEMENT`. Aucune migration.

**Reste, hors de ce correctif** : la même règle est encore recopiée à la
main dans `transfererPortefeuille` (`services/perimetre.ts`), le départ
d'un utilisateur, les challenges et un indicateur — même résultat, à
ramener sur `estDeSonEquipe` un jour.

## Listes par BM — lots 2 et 3 : Flunter (16/12/2026)

Consignes de Louis : Flunter tourne en production, **interrupteur éteint =
strictement comme avant** ; aucune migration ne touche aux données Flunter
existantes ; aucun test ni script sur le compte Flunter de production.

**La preuve « éteint = comme avant »** :
`tests/services/flunter-sans-listes-par-bm.test.ts` rejoue un parcours
complet (envoi, retrait, déplacement, P+, renvoi, opposé, import, relecture
automatique, suppression) sur un faux Flunter, interrupteur éteint, et
compare à un INSTANTANÉ pris sur le code de `main` d'avant les lots (vérifié
identique sur `main` dans une copie de travail à part) : chaque requête à
l'API Flunter et chaque écriture en base. Un appel réseau réel fait échouer
le test. `flunter-envoi.test.ts` et `flunter-sans-retrait-reservation.test.ts` tournent
aussi interrupteur éteint ; le mode allumé est dans
`listes-par-bm-flunter.test.ts`.

**Migration** `20261231320000_listes_par_bm_flunter`, additive : deux
colonnes vides sur `campagnes_flunter` (`remplaceeLe`,
`proprietaireAligneLe`) et trois tables neuves (`correspondances_flunter`,
`appels_flunter_sans_auteur`, `provenances_appels_flunter`). Aucune ligne
existante n'est modifiée ni remplie.

**Lot 2, choix pris** :

- **Une campagne par liste, au BM de la liste**, quel que soit qui envoie.
  Liste qui a déjà PLUSIEURS campagnes (une par personne qui l'a envoyée) :
  on GARDE celle du BM, sinon la plus récemment envoyée, qui lui est
  confiée ; les autres sont marquées « remplacées » et VIDÉES des contacts de
  la liste (retrait de chaque membre, jamais de suppression de campagne chez
  Flunter). Supprimer une campagne chez Flunter attend l'accord de Louis.
- **Propriétaire chez Flunter** : relu, changé (`PUT` nom + propriétaire),
  relu encore. Flunter ignore sans erreur ce changement si la clé n'est pas
  celle d'un MANAGER : la page de la liste dit alors « Dans Flunter,
  campagne X → Propriétaire : Y », et le prochain envoi réessaie.
- **Sortir d'une liste retire de sa campagne tout de suite** : retirer,
  déplacer, P+ (fiche et Mode appel), « Terminer », « Terminer » en masse,
  contacts sortis en rouvrant. Au plus 20 retraits dans le geste ; le reste,
  ou un refus de Flunter, reste « à faire » et se rattrape à chaque envoi et
  à chaque relecture des appels (`retirerLesSortisDesCampagnes`). La page de
  la liste compte ce qui attend et offre « Les retirer maintenant ».
- **Supprimer une liste** retire d'abord tous ses contacts de ses campagnes ;
  si Flunter ne répond pas, la suppression est REFUSÉE (sinon les membres
  resteraient chez Flunter sans trace au CRM).
- Les réservations (règle 54) se jugent du point de vue du BM de la liste.

**Lot 3, choix pris** :

- « Relire les appels de l'équipe » : Administration › Appels Flunter de
  l'équipe, Founders (`REPARTIR_SES_COMPTES`), au bouton, deux derniers
  jours, toute l'organisation Flunter. Même clé `flunter:<uuid>` que
  l'import de chacun : jamais en double.
- **Auteur** : la correspondance réglée (Administration › Aide à l'appel,
  carte « Utilisateurs Flunter », pré-remplie par l'adresse e-mail), sinon
  l'adresse de l'utilisateur Flunter. Jamais par défaut. Introuvable :
  l'appel est mis de côté (`appels_flunter_sans_auteur`), aucun échange,
  « N appel(s) à auteur à confirmer » ; confirmer crée l'échange à son nom,
  « retenir pour ses prochains appels » règle la correspondance (journalisée,
  objet `CORRESPONDANCE_FLUNTER`). « Écarter » ne consigne rien.
- **Opposition** : un résultat dont le libellé DIT « ne plus appeler »
  (`libelleDitOpposition` : « ne plus appeler », « do not call », « opposé
  au démarchage », « Bloctel »…) pose l'opposition tout de suite, journalisée,
  même auteur inconnu. « Pas intéressé » et « ne pas rappeler » n'en sont pas.
- **RDV pris** : inchangé — l'alerte « RDV pris via Flunter à confirmer »
  va à l'AUTEUR de l'échange, désormais l'auteur réel.
- **Provenance** : chaque échange relu (et, interrupteur allumé, chaque appel
  importé par son auteur) garde campagne, liste et BM de la liste à
  l'instant de l'appel ; la fiche contact l'affiche (« liste « X » (BM Y) »)
  à côté de l'auteur, de la mention Flunter et de l'heure.
- **Champs de l'API non confirmés** (`user`, `campaign` d'un appel,
  `owner` d'une campagne, `/users`) : lus défensivement. Absents, l'auteur
  est « à confirmer » et la provenance vide — rien n'est deviné.

**Clé de production** : elle doit être celle d'un **MANAGER** Flunter —
sans elle, `/users` (auteurs, correspondances, propriétaire) est refusé et
le propriétaire d'une campagne ne change pas (consigne affichée).

**À vérifier en recette** (interrupteur allumé en recette) :

- [ ] Liste › BM : « Changer de BM… » (Founder) montre l'aperçu des comptes
      attribués ailleurs, puis « Confirmer » change le BM.
- [ ] Ajouter à une liste de B un contact déjà dans une liste active de A :
      refus qui nomme la liste, A et sa société.
- [ ] « Terminer la liste », puis ajouter ses contacts ailleurs ; « Rouvrir »
      refusé et les contacts nommés.
- [ ] Comptes & contacts › « Répartir entre BM » : aperçu, puis Répartir ;
      relancer le même nom n'ajoute que les nouveaux.
- [ ] Administration › Chevauchements des listes : les doublons d'avant
      apparaissent, rien n'est corrigé.
- [ ] Comptes & contacts › « Porteurs des comptes » : relever la répartition
      réelle par porteur ; aperçu d'une réattribution, clients laissés.
- [ ] Listes › « Terminer plusieurs listes » : l'aperçu annonce les contacts
      libérés, la confirmation termine les listes.
- [ ] Terminer la liste d'une répartition, relancer la répartition : une
      nouvelle liste « (2) » naît, l'ancienne reste terminée.
- [ ] (Flunter, une fois la clé de recette remplacée) Un Founder envoie la
      liste d'un BM : dans Flunter, la campagne appartient au BM ; sinon la
      page de la liste donne la consigne.
- [ ] Retirer un contact de la liste : il disparaît de la campagne Flunter.
- [ ] Changer le BM d'une liste envoyée : la campagne suit (ou consigne).
- [ ] Administration › Aide à l'appel › Utilisateurs Flunter : chacun
      proposé par son adresse ; corriger une ligne.
- [ ] Administration › Appels Flunter de l'équipe › Relire : les appels
      d'un BM qui n'a pas ouvert le CRM arrivent à son nom ; un appelant
      inconnu attend sa confirmation ; relancer n'ajoute rien.

---

## Série du 08/12/2026 (lots 0 à G) — choix pris sans attendre

> Consigne de Louis : plan court, code sans attendre, choix notés ici. Chacun
> se défait en un commit.

### Lot 0 — nettoyage

Aucune table ni colonne supprimée, aucune migration destructive. Ce qui sert
à une future LECTURE de Qonto ou de Payfit reste : tables `cra_mensuels` et
`factures_clients`, connecteurs (`src/lib/finance/`), `finance-synchro.ts`,
rapprochement, `sansCraEnDouble`, et la case « réglée » qu'un import Qonto
coche sur une facture saisie AVANT le lot 0 (`cocherFactureSaisie`).

| Supprimé | Dépendances vérifiées |
|---|---|
| « Comptes à prendre » : carte du Mode appel, `listerComptesAPrendre`, `prendreCompte`, action, interrupteur `COMPTES_A_PRENDRE`, tests | Seuls le Mode appel et les tests l'appelaient. |
| Finance › Saisie : page, panneaux CRA / facture (`ligne-mission.tsx`), actions, `enregistrerCra`, `enregistrerFacture`, `lireSaisieFinance`, créances (`lireCreancesClients`), schémas Zod, interrupteur `FINANCE_SAISIE` | Les charges lisaient deux portes de `finance-saisie.ts` : elles vivent désormais dans `services/finance-acces.ts` (`refusLecture`, `peutSaisirFinance`, `numeroNormalise`). |
| Création de factures : « Fin de mois » (`fin-de-mois.ts`, numérotation `SOCIETE-AAAA-NNNN`, facturer les CRA validés), interrupteur `FIN_DE_MOIS_RAPIDE` | Seule la page Saisie l'appelait. |
| Pipeline pondéré : `pipelinePondere`, champs `pipelinePondere` / `pipelinePondereParJour` du pilotage, indicateur de l'explorateur | Les PROBABILITÉS restent : « RT & besoins » s'en sert encore (retiré au lot E 2). |
| Traces de « Voir comme » : type « Voir comme » des Traces d'accès, motifs, libellé du champ `motifVoirComme` | Plus rien ne les écrivait depuis le 07/12. Les anciennes lignes restent en base (action `VOIR_COMME` gardée au référentiel pour qu'elles aient un nom), mais n'apparaissent plus dans les Traces d'accès. |
| Page « Base de prospection » : devenue une redirection de `next.config` vers le Mode appel (mêmes critères) ; interrupteur `MODE_APPEL_SEUL` retiré, son comportement est permanent | `selectionnerProspects` reste : le Mode appel, Ma journée et l'export l'utilisent. « Comptes à travailler » reste dans Ma journée. |
| Assistant de compte : carte, action, `assisterSurUnCompte`, `lib/ia/assistant-compte.ts`, schéma, interrupteur `ASSISTANT_COMPTE` | Score, comptes à travailler, cartographie et import des signaux GARDÉS. |

**Non supprimés, à cause d'une dépendance (à trancher par Louis)** :

- **Réunions** (`/reunions`) : c'EST l'écran de l'analyse de réunion par
  Claude, que Louis veut garder en sommeil. Le supprimer supprimerait la
  fonction.
- **Mes échanges** (`/echanges`) : c'est la seule porte qui transforme un
  rendez-vous de l'agenda Outlook en RDV du CRM (`consignerRendezVous`) et qui
  remonte les emails (qui réservent un contact, règle 54). Son service
  `outlook.ts` sert aussi aux Réunions. Les deux écrans restent hors du menu
  et de la bulle (menu court), comme avant.
- **Onglets Business et Recrutement** : retirés au lot E 9, après le retour
  des statistiques de recrutement dans le tableau de bord.

### Lot A — plus de saisie, des HNO au plus simple

- **Qonto et Payfit restent en sommeil** (interrupteurs éteints, code et
  tables gardés). Plus aucune saisie de CRA, de présence, de facture ni de
  règlement : c'était fait au lot 0.
- **La carte « Jours du mois » du variable est retirée** (page, action,
  `corrigerJoursVariable`, `lireJoursDuMois`, schéma, tests). Les
  corrections DÉJÀ saisies (`jours_variable`) restent en base et le calcul
  les lit encore ; il ne s'en écrit plus. Le lot B refait le variable sans
  jours.
- **HNO** : table `hno_mensuels` (migration additive). Choix pris :
  · qui saisit = qui peut MODIFIER la mission ET en voir les chiffres
    (règle 55) — le porteur d'une mission voit déjà son TJM et son coût ;
    plus de permission distincte vente / achat ;
  · on saisit un mois du démarrage jusqu'au mois en cours (deux ans au
    plus) ; une ligne se corrige, ne se supprime pas ;
  · dans une semaine ou un jour, les HNO du mois comptent au prorata des
    jours ouvrés ;
  · « payé en plus » s'ajoute au coût réel du variable quand le coût vient
    des jours, jamais à une paie Payfit.
- **Anciennes majorations** : écran « Conditions HNO », service, schéma,
  référentiels (types, côtés, modes, pourcentages), `valoriserHno`, « heures
  par jour » des Paramètres financiers — supprimés. Rien d'autre n'en
  dépendait que la saisie de CRA (déjà retirée). Tables et colonnes gardées.
- **Documents de démarrage** : ordre de mission, contrat, PTF se génèrent,
  aucun ne s'envoie (le CRM n'envoie qu'un email : l'information RGPD d'un
  candidat sourcé). L'**ordre de mission ne concerne plus qu'un salarié** :
  ni proposé, ni demandé au D+, ni générable pour un freelance ou un porté.

### Lot B — le variable du Business Manager seul

- **Le moteur des barèmes est gardé**, et les trois primes de Louis y sont
  des composantes : D+ (1 000 €, `moisAcquisition` = 3), ouverture
  (1 500 €), et la nouvelle « Palier de consultants en mission » (1 500 €,
  `pasConsultants` = 5). Deux colonnes AJOUTÉES à `baremes_composantes`
  (migration `20261229090000_variable_business_manager`, additive).
- **La migration** archive les postes autres que Business Manager (ils
  quittent les listes ; un barème de poste archivé ne paie plus rien,
  l'historique validé reste figé) ; elle crée un barème BM au 01/01/2026 s'il
  n'en a pas ; s'il n'existe AUCUN mois validé, elle réécrit le barème BM aux
  trois primes et désactive les autres composantes. Si un mois est déjà
  validé, elle n'y touche pas : Louis saisit une nouvelle version, datée après.
- **Trois mois** = le même jour, trois mois plus tard (`jourPlusMois`) ; la
  mission doit être en cours ce jour-là. Arrêtée avant, la prime est perdue.
  Rupture de période d'essai : perdue, toujours (règle d'avant, gardée).
- **Paiement** : le mois qui suit la fin du trimestre d'acquisition
  (`moisDePaiement`, champ `payableLe` de la ligne). La paie ne compte une
  prime qu'à partir de ce mois. Un ancien barème (jours travaillés) garde
  l'ancienne règle, pour que l'historique ne bouge pas.
- **L'ouverture** suit l'état de la mission qui a ouvert le compte (même
  échéance, même paiement) ; un compte « déjà client avant le CRM » n'ouvre
  rien.
- **Paliers** : périmètre = missions portées par le BM et toute sa
  descendance (pyramide), D+ fait, non annulées ; un consultant compte une
  fois ; chaque multiple de 5 paie la PREMIÈRE fois qu'il est atteint, s'il
  l'est pendant que le barème BM est en vigueur pour la personne (un palier
  franchi avant le barème ne paie pas et ne se rejoue pas). Le bénéficiaire
  est la personne dont c'est le périmètre.
- **Le poste ne s'attribue pas tout seul** : il faut que Louis affecte chaque
  Business Manager au poste Business Manager (Administration › Postes et
  variables). Sans poste, pas de variable.
- Les tests du moteur tournent encore sur les cinq postes de départ, rendus
  actifs par `tests/preparation.ts` : ils éprouvent la lecture de
  l'historique.

### Lot C — Finance pour tous, Direction pour les Founders, objectifs de la semaine

- **Finance** (`/finance`, au menu pour TOUS) : le CA ESTIMÉ seul de son
  périmètre (missions, TJM vendu, jours ouvrés, HNO), mois par mois et sur
  l'année, avec la courbe — `lireCaEstime` (`pilotage.ts`), qui relit
  `previsionMensuelle` (règle 21). Périmètre SANS accès partagés, toutes les
  sociétés de la personne. Aucune marge, aucun coût.
- **Direction** (`/direction`, après Finance, Founders seuls) : l'ancien
  espace Finance déplacé tel quel (CA, marge brute, occupation, EBITDA, EBIT,
  estimés) et les charges (`/direction/charges`). Nouvelle permission
  `VOIR_DIRECTION` (migration `20261230090000_voir_direction`, posée sur
  COSMIC FOUNDER et Founder) : `refusSansDirection` ferme `lireEspaceFinance`
  et la lecture des charges — « introuvable » pour un BM, adresse tapée
  comprise ; l'API (`consulterChiffresFinanciers`) reste fermée par
  `VOIR_FINANCE`, que les BM n'ont pas. Anciennes adresses redirigées.
  `VOIR_FINANCE` garde l'explorateur, le rapprochement et l'API.
- **Objectifs de CA et de marge retirés** : les indicateurs restent au
  référentiel (règle 14, l'historique se lit) mais n'ont plus aucune
  périodicité, donc ne se fixent ni ne s'affichent. Aucune ligne effacée.
- **Objectifs de la semaine** (table `objectifs_hebdomadaires`, migration
  `20261230100000_objectifs_hebdomadaires`, journal `OBJECTIF_HEBDO`) : un
  entier par personne, indicateur (flux seulement, pas l'ETP) et semaine,
  indépendant du mois. Une semaine appartient au mois de son JEUDI
  (`src/lib/objectifs-hebdo.ts`). Sans saisie, elle PROPOSE l'objectif du
  mois ÷ ses semaines, arrondi au-dessus, en italique « proposé » et
  modifiable. Le mois ne se recalcule jamais depuis ses semaines. Une semaine
  passée ne change plus. Grille, point hebdo (figé à l'envoi) et Ma journée
  lisent la même valeur (`lireObjectifsSurPeriodes`).
- Dépendances vérifiées avant de « retirer » : rien n'est supprimé dans ce
  lot (pages déplacées, indicateurs gardés sans périodicité).

### Lot D — l'onglet « Alertes » du tableau de bord

- **Un onglet « Alertes »**, après « Tableau de bord », pour TOUS, qui
  REMPLACE l'onglet « Qualité » (son ancienne adresse y ramène, section
  `#qualite`). Service unique `lireAlertesDuTableau`
  (`services/alertes-tableau.ts`), calculé à l'affichage (règle 20), qui
  RELIT les services existants : `lireAlertes` (démarrages en retard, fins
  de mission, intercontrats), `lireActionsDocumentsDuPerimetre` (vigilance
  URSSAF, contrats clients à renouveler — la lecture de Ma journée, étendue
  au périmètre), `listerDossiersRh` (entretiens et bilans),
  `listerRendezVousAConclure` et `listerClientsSansNouvelles` (commerce, les
  siens), `lireRelancesQualite` (qualité, pour qui pilote).
- **Documents manquants** : contrat signé DÉPOSÉ (un brouillon généré ne
  compte pas, règle 47) de toute mission à démarrer ou en cours ; ordre de
  mission signé pour un SALARIÉ seulement (lot A) ; pièces de vigilance.
  Titres de séjour : 60 jours avant l'échéance, pour les candidats qu'on
  suit ou en mission dans son périmètre.
- **Périmètre** sans accès partagés (règle 32) : un BM voit sa pyramide, un
  Founder (périmètre total) voit tout.
- **Chaque alerte a son bouton**, un verbe, vers l'écran où le geste se fait
  (dépôt sur la fiche — ancres `#documents` ajoutées sur les fiches candidat
  et mission —, mission, dossier RH, contrats du compte, contact). Le retard
  d'abord dans chaque famille. Aucun bouton n'est une action principale
  (règle 64).
- **La qualité** : les indicateurs ISO 9001 deviennent une SECTION de
  l'onglet, lue par les DEUX Founders — nouvelle permission de LECTURE
  `VOIR_INDICATEURS_QUALITE` (migration `20261231090000_indicateurs_qualite`),
  « les Founders voient tout, plus les indicateurs qualité ». Le registre,
  les réglages, le dossier ISO et le jugement des objectifs qualité restent
  au COSMIC FOUNDER (`QUALITE_PILOTER`, règles 49 et 55) : le Founder n'a pas
  les liens « Aller plus loin ». Le fichier d'indicateurs annoncé par Louis
  s'ajoutera à cette section.
- **Rien n'est supprimé** : l'onglet Qualité n'est plus listé, son composant
  est devenu `IndicateursQualite`.

### Lot E — écrans (08/12/2026)

- **Mode appel** : « Suivant sans appeler » passe au contact suivant sans
  rien consigner (la session le retient, option `passes` de
  `lireSessionAppel`). Un contact SANS NUMÉRO n'entre plus dans la file : il
  est compté dans le total et rangé dans « À enrichir », avec un lien vers
  sa fiche pour y ajouter un numéro.
- **Besoins & RT** : le CA estimé est retiré ; l'en-tête de colonne ne dit
  plus que « N sans TJM ».
- **Missions** : colonnes Besoin, Démarrage, Consultant (lien vers sa page),
  puis Client, Statut, TJM / marge, Fin, Porteur.
- **Statut de la personne** en un clic (en-tête des fiches candidat et
  consultant) : Salarié CDI, Salarié CDD, Freelance, Porté, Externe
  (sous-traitant), À préciser — `STATUTS_PERSONNE`, service
  `changerStatutPersonne`, journalisé. « Externe » est une NOUVELLE valeur de
  `TYPES_CONTRAT` (`EXTERNE`, payé au TJM, donc soumis à la vigilance comme
  un freelance — règles 35 et 51). Texte, aucune migration. La fin et le
  motif d'un CDD restent dans la carte Contrat (obligation légale, règle 62).
- **L'étape de signature** se nomme selon le contrat visé : « RH+ (CDI /
  CDD) », « Signé freelance », « Signé portage », « Signé sous-traitance »
  (`libelleEtapeRecrutement`). La valeur stockée reste `RH_PLUS` (règle 14).
  Le contrat non déposé bloquait déjà le D+ et figure dans l'onglet Alertes.
- **« Pour passer en EC1 »** est la première carte de la fiche candidat :
  identité, poste et années, disponibilité, prétention (masquée selon la
  règle 55), dernier CV, compétences, et un lien « Compléter ».
- **Fiche compte en deux onglets** : « Vue d'ensemble » (besoins, missions,
  échanges, notes, contrats, informations MODIFIABLES SUR PLACE — un crayon
  par champ, service `modifierChampCompte` qui repasse par `modifierCompte`,
  donc mêmes contrôles, SIRET compris) et « Organigramme et contacts » (la
  carte, puis le tableau de tous les contacts par entité, direction et
  « reporte à »). Les anciens onglets (besoins, missions, échanges,
  informations) ramènent à la vue d'ensemble. Doublons retirés : aperçu de
  l'organigramme, derniers échanges et besoins affichés deux fois.
  « Reporte à » nomme un responsable rattaché à un autre compte visible
  (maison-mère) ; un responsable hors périmètre se dit « hors de votre
  périmètre ».
- **Dossier de compétences** : le bouton est toujours visible (fiche
  candidat, fiche consultant, chaque positionné d'un besoin). Fermé, la page
  dit « Activez Claude dans Administration › IA » et renvoie au dépôt
  manuel.
- **Tableau de bord** : un champ date ouvre N'IMPORTE QUELLE période, passée
  comprise (le jour choisi est ramené à sa semaine, son mois…). Les
  indicateurs du recrutement, l'entonnoir EC1 → Propal → RH+ et « Pourquoi
  on perd des candidats » reviennent sur l'onglet « Tableau de bord ». Taux
  de transformation P+ → RDV → Besoin → CV envoyés → RT → R+ → D+ et EC1 →
  Propal → RH+ (`src/lib/taux-transformation.ts`, pur : un taux sans
  dénominateur est « — », jamais 0 %).
- **Suppressions et dépendances vérifiées** :
  - `onglets/business.tsx` et `onglets/recrutement.tsx` SUPPRIMÉS : ils
    étaient déjà masqués en recette et en production (interrupteur
    `TABLEAU_DE_BORD_UNIQUE` allumé) ; leurs adresses ramènent au tableau.
    Ce qu'ils montraient en plus — comparaisons par ingénieur d'affaires,
    agence et entité, actions du jour — n'est plus affiché ; l'Explorateur
    (Finance, ⌘K) fait les ventilations.
  - Interrupteur `TABLEAU_DE_BORD_UNIQUE` RETIRÉ (règle 40 : fonction
    terminée, toujours allumée).
  - GARDÉS, parce que d'autres en dépendent : les services
    `lireEntonnoir`, `lireDetailPar…`, `lireActionsDuJour` (API et
    explorateur) ; les valeurs d'export `TABLEAU_BUSINESS` et
    `TABLEAU_RECRUTEMENT` (écrites dans les traces d'accès passées).
  - Aucune table ni colonne touchée.

### Correctif — « Certains champs sont invalides » sans dire lesquels (08/12/2026)

- **Cause** (dossier de compétences rédigé par Claude) : les limites de la
  génération étaient plus courtes que ce que Claude — ou la lecture du CV —
  produit : une année de formation « 2015 - 2018 » (11 caractères pour 10),
  un contexte de plus de 1 000 caractères, un intitulé de plus de 80. Et
  l'éditeur n'affichait que le message général, sans le détail par champ.
  Les journaux de la recette n'ont pas été lus (aucun accès depuis le poste) :
  la cause est déduite du code et reproduite à l'écran.
- **Corrigé** : limites élargies et écrites une fois (`LIMITES_DOSSIER`) ;
  tout brouillon y est ramené avant l'écran (`ajusterAuxLimites`), chaque
  coupe dite dans « À vérifier » — ce que l'écran propose passe toujours.
- **Partout** (règle 68) : le message de validation nomme les champs ;
  `ChampFormulaire` entoure de rouge et la page défile jusqu'au premier champ
  en erreur ; l'éditeur du dossier ramène chaque refus à sa zone.
- Contrôlé à l'écran sur la démo, avec le modèle Mistral du dépôt et un CV de
  test complet (fictif) : refus nommé, rouge et défilement ; « 2015 - 2018 »
  généré ; formulaire « Nouveau compte » refusé en bas de page → remonte au
  champ.

### Lot 0 bis — analyse de réunion par Claude supprimée (08/12/2026)

Demande de Louis : supprimer la fonction, son interrupteur et sa case dans
Administration › IA (un outil externe d'enregistrement des réunions la
remplace). Son message était coupé après « Gong par » : s'il disait plus,
le renvoyer.

**Supprimé** : la page `/reunions` (et ses composants), `services/reunions.ts`,
`lib/graph/teams.ts`, `analyserTranscription`, la méthode
`extraireDUneReunion` des adaptateurs d'IA (consigne et schéma
d'extraction), `sansCoordonnees` (plus aucun appelant), l'usage `REUNIONS`
d'`USAGES_CLAUDE` et sa case « Analyse de réunion », les schémas
`schemaAnalyseReunion` et `schemaDecisionProposition`, les portées Graph en
attente `OnlineMeetings.Read` et `OnlineMeetingTranscript.Read.All`, la carte
« Vos réunions Teams » de Mes connexions, les liens de la bulle, des fiches
compte et contact et de ⌘K, et `tests/services/reunions.test.ts`.
`/reunions` redirige vers l'accueil (307).

Il n'y avait pas d'interrupteur propre : la fonction tenait à sa bascule
Claude (`claudeReunionsActif`) et à `MENU_COURT` pour ses liens.

**Dépendances vérifiées, et GARDÉES** :
- tables `reunions_teams` et `propositions_ia` et leurs lignes (règle 8,
  aucune migration) — `rgpd-contacts.ts` les anonymise toujours, l'export
  RGPD d'une personne et `depart-utilisateur.ts`
  (`REFERENCES_A_UN_UTILISATEUR`) les lisent ;
- colonne `parametres_pilotage.claudeReunionsActif` (ni lue ni écrite) et son
  libellé au journal (`journal.ts`), pour les anciennes lignes ;
- valeurs de référentiels `TYPES_PROPOSITION`, `MOYENS_CONSENTEMENT_REUNION`,
  origine `ANALYSE_IA` : elles désignent des données existantes (règle 14) ;
- `appels_ia` : les appels passés restent dans Appels à l'IA ;
- le reste de Claude (dossier, profils, actualités) et `Calendars.Read`
  (rendez-vous passés) ne dépendaient pas de l'analyse.

### Mode appel simple (09/12/2026)

Règle 74. `tests/services/mode-appel-simple.test.ts` ; `npm run test:ecrans`
(contrôles 13 et 58).

Ce qui était cassé dans les filtres :
- la recherche gardait son texte après « Réinitialiser », un filtre
  enregistré ou un lien — l'écran disait « data » quand la session ne
  cherchait plus rien ;
- taper dans la recherche moins d'un tiers de seconde après avoir changé un
  autre filtre DÉFAISAIT ce filtre (le délai réappliquait les anciens
  critères) ;
- un filtre enregistré « Mes contacts » gardait l'identifiant de son
  auteur : ouvert par un collègue, il montrait une session vide ;
- une liste supprimée, restée dans un filtre enregistré, rendait une
  session vide sans le dire ;
- une liste + « à appeler » par défaut cachait les membres déjà appelés
  (« ne répond pas » compris), d'où des sessions vides ;
- la recherche ne trouvait ni le métier (département) ni le secteur.

Choix pris sans attendre :
- « À relancer » contient AUSSI les relances futures (on veut voir qui l'on
  a promis de rappeler) ; « Aujourd'hui » n'y met que celles arrivées à
  terme ;
- un contact « contacté » sans relance est « à relancer » ; « intéressé »,
  « pas intéressé », « injoignable » n'y sont pas ;
- « Réinitialiser » retire aussi la liste ;
- la colonne des comptes et le panneau de droite ont disparu ; « Pour
  accrocher », le compte et les listes du contact sont repliés dans la
  carte ; « À enrichir » est replié sous la liste ;
- la date de relance se pose aussi pour un répondeur ou un « ne répond pas »
  (facultative) ; « Rappeler » sans date prend demain 9 h 30 ;
- « RDV pris » et « Besoin détecté » ouvrent leurs champs puis
  « Enregistrer et suivant » ;
- 500 lignes au plus dans la liste ; au-delà, l'écran le dit.

Flunter, pour plus tard : le contexte à l'envoi et le retour des statuts sont
livrés le 10/12/2026 (section 6) ; le reste ne bloque rien. La liste est
l'unité d'envoi (une campagne par liste ET par personne,
`CampagneFlunter`), et `ContactFlunter` relie déjà chaque contact à son
identifiant Flunter, donc un retour peut viser la bonne fiche. Il manque la
lecture des coordonnées enrichies chez Flunter ; elle ne remplira que les
champs vides (règle 5), 500 contacts par envoi.

- [ ] Recette : Mode appel à 1 280 px — la page ne défile pas ; à gauche la
      liste (nom et poste, entreprise, téléphone, résultat, tentatives,
      relance), qui défile seule ; à droite la carte
- [ ] Recette : trois filtres visibles (Liste, À appeler, recherche) ;
      « Plus de filtres » replié, avec le nombre de critères cachés
- [ ] Recette : « Aujourd'hui » montre les relances du jour en tête, puis
      les jamais appelés ; « À relancer » ceux déjà essayés
- [ ] Recette : un clic sur « Répondeur » (ou la touche 1) enregistre et
      charge le suivant ; la ligne appelée passe en fin, grisée, avec son
      résultat ; S, ↑ et ↓ changent de contact
- [ ] Recette : note rapide et date de relance d'un appel — la note est sur
      l'appel, la relance apparaît dans la colonne « Relance »
- [ ] Recette : taper une recherche, puis « Réinitialiser » — le champ se
      vide ; ouvrir un filtre enregistré « Mes contacts » d'un collègue — ce
      sont VOS contacts
- [ ] Recette : une liste de 200 contacts — tout tient, la liste défile seule

### Mode appel : on passe au suivant, et l'écran dit ce qu'il cache (09/12/2026)

Règles 54, 58 et 74. `tests/services/mode-appel-suivant.test.ts` ;
`npm run test:ecrans` (contrôles 34 et 59).

Ce qui était cassé :
- « Session terminée » après un seul appel : le menu ouvrait « Aujourd'hui ·
  Mes contacts » (`porteur=moi`), une sélection d'un ou deux contacts. Le
  service passait bien au suivant — il n'y en avait pas. Le menu et la bulle
  ouvrent désormais `/prospection/appel`, et « À appeler » vaut « Tous » par
  défaut (relances du jour, puis jamais appelés, puis le reste). Ma journée
  garde « Aujourd'hui · mes contacts ».
- colonne « Relance » : le code n'y mettait déjà que la date d'une relance
  prévue ; la confusion venait du badge « Rappeler le… » de la colonne
  voisine, qui se lisait comme une date. Le badge dit « À rappeler », la
  colonne s'appelle « Dernier résultat », et une relance absente est une
  cellule VIDE (plus de « — »). Le test garde cette règle ; il n'a pas pu
  être rouge avant, faute de défaut dans le calcul.
- le filtre « sans téléphone » de Comptes & contacts : le périmètre (rendu
  sous `AND`) écrasait la clause — trouvé par le contrôle d'écran 59.

Choix pris sans attendre :
- nouvelle permission `VOIR_CONTACTS_RESERVES` (COSMIC FOUNDER et Founder,
  migration `voir_contacts_reserves`, additive) : un contact réservé par un
  collègue reste dans leur Mode appel, badge « Réservé · Prénom Nom ». On ne
  décide pas par le nom de l'habilitation (règle 15). Un client reste
  derrière « Comptes : clients » pour tout le monde.
- sous les filtres, une ligne discrète : « N contacts non affichés : X sans
  téléphone, Y clients, Z réservé par … » — plus les opposés, les ESN
  concurrentes, ceux suivis par un collègue et ceux hors du filtre « À
  appeler ». « sans téléphone » ouvre `/comptes?onglet=contacts&telephone=sans`.
- un filtre enregistré SANS statut s'ouvre désormais sur « Tous ».
- le lien du menu « Mode appel » a changé d'adresse (`?porteur=moi` retiré),
  pas de libellé ni de place.

- [ ] Recette : Mode appel depuis le menu — « Tous » est sélectionné ;
      après « Répondeur », le contact suivant se charge ; « Session
      terminée » seulement quand la liste n'a plus personne à appeler
- [ ] Recette : colonne « Relance » — une date seulement pour un contact
      avec une relance prévue, vide sinon
- [ ] Recette : la ligne « non affichés » sous les filtres, et son lien
      « sans téléphone » vers Comptes & contacts
- [ ] Recette : en Founder, un contact réservé par un Business Manager porte
      le badge « Réservé · … » ; en Business Manager, il n'apparaît pas

### Statuts de contact et résultats d'appel nettoyés (14/12/2026)

Règle 14 (libellés seulement, aucune migration). « En discussion » se lit
« À relancer », « Intéressé » se lit « Rencontré » ; « Besoin détecté »
n'est plus un résultat d'appel proposé — un besoin se crée depuis un
rendez-vous ou sur le compte. Les appels passés qui le portent restent
lisibles et corrigeables.

**Tranché par Louis le même jour** : la déduction PAR DÉFAUT d'un statut de
lead Flunter (`statutParDefaut`, `src/lib/flunter/statuts.ts`) range
« Warm lead », « Hot lead » et un résultat « Intéressé » en « À relancer »
(`EN_DISCUSSION`) — un lead chaud n'a pas forcément eu de rendez-vous. Seul
un statut qui dit un rendez-vous ou un succès va en « Rencontré ». Toujours
réglable dans Administration › Aide à l'appel.

- [ ] Recette : Mode appel — cinq résultats (touches 1 à 5), plus de
      « Besoin détecté » ; « RDV pris » fait passer le contact en
      « Rencontré », « Rappeler » en « À relancer »
- [ ] Recette : une fiche contact dont un ancien appel porte « Besoin
      détecté » l'affiche encore dans l'historique
- [ ] Recette : Comptes & contacts, filtre « Statut » — « À relancer » et
      « Rencontré » à la place d'« En discussion » et « Intéressé »
- [ ] Recette : un lead « Warm lead » relu de Flunter (sans réglage) passe
      « À relancer », pas « Rencontré »

### Bulle d'actions déplaçable (14/12/2026)

Règle 84. La place est gardée par navigateur (`localStorage`), comme Louis
l'a proposé par défaut : elle ne suit pas d'un appareil à l'autre. Le
passer sur la fiche Utilisateur reste possible si l'équipe le demande.

- [ ] Recette : glisser la bulle vers le haut de l'écran — le menu ne
      s'ouvre pas ; recharger, elle est restée ; un clic l'ouvre, ancré sous
      la bulle ; double-clic, elle revient en bas à droite
- [ ] Recette : sur un téléphone, la glisser au doigt ; elle ne sort jamais
      de l'écran

### Pas de double appel par Flunter ; vues partagées des contacts (14/12/2026)

Règles 25, 54, 80 et 83. Choix confirmés par Louis avec le feu vert :
seule la RÉSERVATION par un collègue écarte un contact d'une campagne (un
client part toujours) ; quand une réservation tombe, le contact revient au
prochain envoi par le propriétaire de la liste — la relecture RETIRE, elle
n'ajoute jamais ; les vues sont des lignes de `filtres_prospection`
(`ecran: "CONTACTS"`), pas une table à part. La synchro vivante ne traite
qu'un lot de retraits par passage (limite horaire de Flunter) : un gros
écart se rattrape en plusieurs relectures. Aucun contrôle `test:ecrans`
pour l'envoi Flunter (il faudrait la clé) : les tests de service le
tiennent, dans les deux sens.

- [ ] Recette : envoyer une liste dont un contact a été appelé hier par un
      collègue — il est nommé « Réservé par … jusqu'au … » et ne part pas
- [ ] Recette : un contact appelé par Bruno APRÈS l'envoi de la liste
      d'Alice sort de la campagne d'Alice à sa prochaine ouverture de Ma
      journée, et reste dans celle de Bruno
- [ ] Recette : en Founder, onglet Contacts, « Enregistrer ces filtres comme
      vue », puis la rouvrir en Business Manager (même vue, ses contacts
      seulement) ; renommer, archiver, restaurer

### Corriger un échange saisi à la main (14/12/2026)

Règle 82. « Même registre » a été lu ainsi : la marche de l'entonnoir ne
change pas (un appel ne devient pas un rendez-vous, un cold call reste un
cold call), et « RDV pris » / « Besoin détecté » ne se posent ni ne se
défont. Le statut du contact posé par l'appel d'origine ne suit pas la
correction : il se corrige sur la fiche.

- [ ] Recette : sur une fiche contact, « Modifier » sur un appel saisi,
      corriger le compte rendu et la date, l'historique se met à jour ; aucun
      « Modifier » sur un appel Flunter

### Ma journée : seulement l'actionnable (14/12/2026)

Règle 63. Retirés de l'écran : « Ta priorité aujourd'hui » (état de charge,
conseil d'appels, « Démarrer mes appels »), la carte « Objectifs · mois »,
les comptes à travailler — et le composant `ComptesATravailler`, qui
n'avait plus d'écran. Les lectures restent (`lireMaJournee`, API
`lireComptesATravailler`) ; le paramètre `travailler=prospects` de
l'adresse n'a plus d'effet.

- [ ] Recette : Ma journée en Business Manager — les trois cartes et le
      suivi replié, rien au-dessus ; le Mode appel reste dans le menu

### Flunter par lots, numéros français ; numéros illisibles corrigés à l'import (14/12/2026)

Incident de production WJ4N3DHG (14/12, liste « Panel Consulting », 1 430
contacts) : l'envoi s'arrêtait vers 490 contacts sur « An unexpected response
was received from the server ». Diagnostic : le navigateur écrit ce message
quand la réponse d'une action n'est pas une réponse de Next — ici, la coupure
du frontal d'Azure (≈ 230 s) ; l'envoi était une seule requête à ≈ 0,47 s par
contact. Un contact refusé par Flunter était déjà écarté et nommé.
Règles 5 et 25. `tests/services/flunter-lots-numeros.test.ts`.

Choix pris sans attendre :
- un lot = au plus 100 contacts ET au plus 60 s de travail (chronomètre du
  service, déclaré au test d'architecture) ; l'écran les enchaîne ; le
  plafond de 500 par envoi disparaît ;
- **limite horaire de Flunter** (2 500 requêtes par heure et par clé) : une
  liste de 1 430 nouveaux contacts en demande environ 2 900. Elle s'arrête
  donc sur « Flunter limite les appels » vers 1 200 contacts ; « Reprendre
  l'envoi » une heure plus tard finit sans doublon. Ce n'est pas un défaut du
  CRM, c'est la limite de la clé ;
- le rattrapage « ne pas appeler » traite 100 contacts par passage (au lieu
  de 500), pour tenir dans le lot ; le reste part au passage suivant ;
- un numéro « non valide » : vide de sens (« x »), tronqué, +33 de mauvaise
  longueur, ou des chiffres sans indicatif ; « étranger » : lisible, avec un
  indicatif autre que +33, nommé par son seul indicatif ;
- le numéro illisible se corrige par le RÉIMPORT du fichier (rien n'est
  corrigé sans fichier) ; le bilan compte les numéros et les fiches corrigés.

- [ ] Recette : renvoyer une liste de plus de 100 contacts — la progression
      « N sur M » avance, le compte rendu final nomme les écartés (étrangers,
      non valides, refusés)
- [ ] Recette : fermer la page pendant l'envoi, puis renvoyer — « déjà
      présents » compte ce qui était parti, rien n'est doublé dans Flunter
- [ ] Recette : réimporter un panel sur des fiches au mobile « x » — le
      bilan dit « Numéros illisibles remplacés », la fiche a le bon numéro

### Un contact, une ou plusieurs sociétés (11/12/2026)

Règles 11, 17 et 81. Migration additive `20261231270000_contacts_societes`
(reprise : une ligne par contact, sa société d'alors).
`tests/services/contacts-societes.test.ts` ; `npm run test:ecrans`
(contrôle 78).

Décisions de Louis : (1) un contact créé sur le compte d'une autre société
(accès partagé) prend la société du COMPTE ; (2) le Groupe porte toutes les
sociétés, donc un Founder ajoute et retire n'importe laquelle ; (3) changer
le compte d'un contact NE TOUCHE PAS à ses sociétés ; (4) un filtre
« Société » sur les listes de contacts, la société active par défaut, « Les
deux » d'un clic ; (5) fail-closed, aiguillé PAR TYPE d'objet : un contact
relu sans ses sociétés est refusé, jamais rouvert par `entite`.

Choix pris sans attendre :
- `Contact.entite` reste en base (NOT NULL), remplie avec la première
  société à la création ; on ne la retire pas (migration additive), on ne la
  relit plus. Le jour où l'on voudra la supprimer : vérifier qu'aucun
  `entite` de contact n'est lu (`grep`), puis une migration assumée ;
- le filtre « Société » par défaut sur la société ACTIVE vaut aussi pour le
  Mode appel, Ma journée (contacts à appeler), l'export des contacts et
  « Nouvelle liste avec ces filtres » : ce qu'on voyait d'une autre société
  par défaut se retrouve d'un clic (« Les deux ») ;
- le filtre société des indicateurs (cold calls sans compte) lit désormais
  les sociétés du contact : un échange avec un contact {Mistral, Consulting}
  sans compte compte pour les deux ;
- le formulaire de création n'a pas (encore) de choix de sociétés : la
  société du compte est posée, et se change sur la fiche d'un clic. L'API
  accepte `societes`.

- [ ] Recette : Comptes & contacts, onglet Contacts — sélecteur « Société »
      Mistral / Consulting / Les deux ; un contact {Mistral, Consulting} est
      dans les deux, un contact {Mistral} pas dans Consulting
- [ ] Recette : fiche contact, Qualification › Sociétés — ajouter Consulting
      en Founder, il apparaît dans la liste Consulting ; en Business Manager
      Mistral, Consulting est grisé ; en « voir comme », badges sans liste
- [ ] Recette : Mode appel, « Plus de filtres » › Société — même effet ; la
      carte du contact montre ses sociétés
- [ ] Recette : changer le compte d'un contact — ses sociétés ne bougent pas

### Société des candidats et consultants ; Founders sous chaque société (11/12/2026)

Règles 32 et 73. `tests/services/entite-candidat.test.ts`,
`tests/services/tableau-de-bord-hors-pilotage.test.ts` ; `npm run
test:ecrans` (contrôles 54 bis et 75).

Choix pris sans attendre :
- la colonne a une valeur par défaut « mistral » en base, comme
  `Mission.entite` : une création directe (seed, tests) reste valable ; les
  services, eux, la choisissent toujours (`choisirSocieteDuCandidat`) ;
- une fiche existante peut passer dans N'IMPORTE QUELLE société (pas
  seulement les siennes) : le vivier est commun, la société n'est qu'un
  rangement ; le droit est celui de la fiche ;
- le formulaire complet de modification ne porte pas la société : absente,
  elle reste inchangée ; elle se change sur place ;
- l'import garde la société d'une fiche déjà connue (règle 5) ;
- DÉFAUT CORRIGÉ EN PASSANT : dans `listerCandidats`, la clause du vivier
  ÉCRASAIT les filtres de la liste (statut, étape, recherche, archives…)
  pour qui n'a pas le périmètre total — deux objets `AND` étalés l'un sur
  l'autre, depuis le lot 8. Les deux clauses s'additionnent désormais.

- [ ] Recette : Consultants — chaque ligne dit sa société ; filtre « Société »
      Consulting, seules les fiches Consulting restent ; sans filtre, toutes
- [ ] Recette : fiche consultant ou candidat, « Société » — la changer d'un
      clic, elle se garde ; en « voir comme », pas de crayon
- [ ] Recette : Nouveau candidat (sourcing éclair) en Founder — choix de
      société demandé ; en Business Manager d'une seule société, rien à choisir
- [ ] Recette : tableau de bord, société Mistral puis Consulting — les
      Founders apparaissent sous les deux, « Total équipe » = somme des lignes
- [ ] Recette : Candidats en Business Manager — un filtre (statut, recherche)
      restreint bien la liste (il était ignoré)

### Tableau de bord : hors pilotage commercial, « Mon équipe » par société (11/12/2026)

Règles 63 et 73. `tests/services/tableau-de-bord-hors-pilotage.test.ts` ;
`npm run test:ecrans` (contrôle 54).

Choix pris sans attendre :
- le profil hors pilotage est TRANSPARENT dans la pyramide du pilotage
  (`n1SansHorsPilotage`, `src/lib/hors-pilotage.ts`) : ses rattachés
  comptent comme les n-1 de son responsable — pour « Mon équipe », le total,
  la répartition des objectifs et les « têtes » d'une société. La pyramide
  réelle (organigramme, périmètre, point hebdo, validations) ne change pas ;
- ses propres cartes « Moi » restent, avec ses rattachés s'il en a ; un
  responsable ne peut plus ouvrir son tableau « seul » (il n'a plus de ligne) ;
- aucun objectif commercial, PAS MÊME par un Founder (`refusFixation`,
  `fixerPartPerso`) : on le décoche d'abord. Un objectif déjà posé reste en
  base, ni affiché ni réparti ;
- le réglage est à part du formulaire de la fiche (`changerHorsPilotage`) :
  `GERER_UTILISATEURS` (COSMIC FOUNDER, Admin CRM — pas le Founder), au
  journal ; dans l'organigramme, la case n'apparaît qu'à qui gère les
  utilisateurs, les autres voient un badge ;
- le filtre société de « Mon équipe » lit `utilisateurs_societes` ; une
  personne rattachée au Groupe (un Founder) apparaît sous CHAQUE société
  (correctif du même jour, lot « Société des candidats »).

- [ ] Recette : Administration › Utilisateurs — cocher « Hors pilotage
      commercial » + « CFO » sur un collaborateur, OK ; il disparaît de
      « Mon équipe » du tableau de bord, le total suit ; décocher, il revient
- [ ] Recette : Objectifs — le collaborateur coché n'a plus de ligne, ses
      rattachés apparaissent sous son responsable
- [ ] Recette : tableau de bord, société « Mistral » puis « Consulting » —
      « Mon équipe » ne garde que les personnes de la société, Groupe toutes

### Tableau de bord propre et lisible (09/12/2026)

Règle 73. `tests/services/detail-tableau-de-bord.test.ts` ; `npm run
test:ecrans` (contrôle 57).

Choix pris sans attendre :
- « RH+ » au lieu de « D+ » dans le recrutement COMPTE autre chose : les
  candidats signés (étape RH+, date `rhPlusLe` dans la période), plus les
  démarrages de mission. Un candidat signé en novembre et démarré en
  décembre compte un RH+ en novembre (Recrutement) et un D+ en décembre
  (Business) ;
- « Mon équipe » perd la colonne ETP (un stock, déjà sur sa carte) pour
  tenir en sept chiffres ;
- le détail s'ouvre aussi depuis les cartes du haut (toute l'équipe ou la
  personne choisie), pas seulement depuis « Mon équipe » ; les ETP n'ont
  pas de détail ;
- la grille « Détail par semaine » ouvre aussi le tiroir ;
- « Ouvrir le point hebdo » vise la dernière semaine ÉCOULÉE de la période
  (la semaine elle-même en vue « semaine »).

- [ ] Recette : tableau de bord — plus de « Nouveau candidat » ; il reste
      sur la page Candidats et dans la bulle
- [ ] Recette : bloc Recrutement — « Candidats en RT », « Candidats R+ »,
      « RH+ » ; le bloc Business garde RT, R+, D+
- [ ] Recette : « Mon équipe » — bascule « Business | Recrutement », une
      ligne par personne, « Total équipe » en bas, rien ne défile de côté à
      1 280 px
- [ ] Recette : cliquer une carte, puis une case de « Mon équipe » — le
      tiroir s'ouvre à droite sans faire défiler ; la liste (qui, quoi,
      quand, lien vers la fiche) compte le chiffre de la case ; « Ouvrir le
      point hebdo » ; fermer par la croix, Échap, un clic à côté
- [ ] Recette : « Détail par semaine » — une case ouvre le même tiroir, plus
      de bloc en bas de page
- [ ] Recette : en Business Manager, un candidat d'un collègue en mission
      apparaît « Un candidat hors de votre périmètre », sans lien

### Recrutement : qui a sourcé, d'où vient le candidat (09/12/2026)

Règle 72. `tests/services/sources-candidat.test.ts` ; `npm run test:ecrans`
(contrôle 56).

Choix pris sans attendre :
- « Sourcé par » à l'import = qui lance l'import (la colonne « responsable »
  du fichier reste le PORTEUR) ;
- au départ d'un collaborateur, « Sourcé par » ne se transfère pas : c'est
  un fait, pas un portefeuille ;
- « Job board » est archivé dans la liste (plus proposé), gardé sur les
  fiches ; le filtre de la liste des candidats le propose encore
  (« (archivée) ») pour les retrouver et les reclasser ;
- l'import reconnaît désormais Malt, Indeed, APEC, Welcome to the Jungle,
  HelloWork, Collective, Free-Work comme sources à part ;
- « Coopté par » : un collègue, un CONSULTANT (statut consultant, que l'on
  voit) ou un nom libre ; le nom libre part à l'anonymisation ;
- un profil Malt collé dans le sourcing éclair va dans la note de l'échange
  (aucun champ « Malt » sur la fiche) ;
- « Par source » montre toutes les sources actives, même à zéro, plus les
  anciennes qui ont des chiffres sur la période ; il suit le filtre
  « équipe » du tableau de bord ;
- la colonne « Sourcé par » de la liste des consultants dit désormais le
  vrai sourceur (elle montrait le porteur) ;
- le jeu de démonstration pose « Sourcé par » = porteur, et un coopteur
  (« Julien Morel ») sur Karim Benali.

- [ ] Recette : Administration › Réglages avancés › Sources des candidats —
      la liste de départ, « Job board » dans « Archivées » ; ajouter
      « Talent.io », le renommer, le monter, l'archiver, le réactiver
- [ ] Recette : en Business Manager, la tuile n'existe pas et l'adresse
      `/administration/sources-candidat` répond « introuvable »
- [ ] Recette : Nouveau candidat (sourcing éclair) — les sources en puces,
      un clic ; coller un lien LinkedIn puis un lien Malt d'un inconnu — la
      puce est déjà choisie ; « Cooptation » — « Coopté par » apparaît
- [ ] Recette : créer un candidat — sa fiche dit « Sourcé par : vous »
      (carte Suivi) et la source ; en Founder, « Modifier » propose « Sourcé
      par » ; en Business Manager, non
- [ ] Recette : liste des candidats — colonne « Sourcé par » (avec l'outil
      dessous) distincte de « Suivi par » ; filtre « Sourcé par » ; filtre
      « Source » sur « Job board (archivée) » pour retrouver les anciens
- [ ] Recette : une fiche « Job board » — « Modifier » garde « Job board »
      sans rien demander ; la passer en « Indeed » ; « Job board » n'est
      plus proposé ensuite
- [ ] Recette : tableau de bord — « Candidats sourcés » suit « Sourcé
      par » ; tableau « Par source » sous le bloc Recrutement, total des
      sourcés = la carte ; « Mon équipe » sans objectif : le chiffre seul
- [ ] Recette : journal d'un candidat existant (COSMIC FOUNDER) — une ligne
      « Sourcé par » d'origine migration
- [ ] Recette : variable d'un Business Manager — inchangé

### Créer un candidat, c'est le sourcing éclair (09/12/2026)

Règle 71. `tests/services/sourcing.test.ts` ; `npm run test:ecrans`
(contrôle 55).

Choix pris sans attendre :
- le sourcing n'enregistrait un candidat qu'avec un échange ou un entretien ;
  l'ancien formulaire créait les autres. Pour ne rien perdre, un quatrième
  bouton « Créer la fiche (sans échange) » : même fiche, sans échange ni
  « dernier contact », échéance RGPD posée comme pour un sourcé ;
- quand la recherche trouve des noms approchants, « Créer une nouvelle
  fiche » reste possible (le service refuse toujours un email, un numéro ou
  un LinkedIn déjà pris) ;
- le parcours lu dans le CV est repris (comme l'ancien formulaire) ; les
  autres champs de l'ancien formulaire (rémunération, autorisation de
  travail, porteur…) se complètent sur la fiche, par « Modifier » ;
- `/candidats/nouveau` redirige vers le sourcing ; la page a été retirée,
  ses fonctions restent (le formulaire sert à la modification) ;
- dans la bulle, « + Nouveau candidat » remplace « Sourcing éclair » et
  « Nouveau candidat » ; sur un besoin, il part avec ce besoin ;
- le bouton principal de la fiche besoin reste « Positionner un candidat »
  (règle 64) ; « Nouveau candidat » est juste dessous, dans « Suivi des
  candidats » ;
- depuis un besoin, deux boutons : « Envoyer le CV » ou « RT », comme sur la
  fiche besoin ; un blocage renvoie à la fiche du besoin, qui sait le lever.

- [ ] Recette : page Candidats — « + Nouveau candidat » en bleu, en haut à
      droite ; il ouvre « Nouveau candidat » (sourcing éclair)
- [ ] Recette : la bulle (en bas à droite) sur trois pages différentes —
      « + Nouveau candidat » en premier
- [ ] Recette : taper l'adresse `/candidats/nouveau` — on arrive sur le
      sourcing éclair
- [ ] Recette : coller un lien LinkedIn d'un candidat existant — « Déjà dans
      le CRM » ; d'un inconnu — « Créer la fiche », le lien est repris
- [ ] Recette : glisser un CV — champs et parcours remplis ; « Créer la
      fiche (sans échange) » — la fiche a son CV et son parcours, sans échange
- [ ] Recette : depuis une fiche besoin, « Nouveau candidat » — bandeau
      « Pour le besoin … » ; créer un candidat, puis « Envoyer le CV » — il
      apparaît dans « Suivi des candidats » du besoin ; même chose avec un
      candidat déjà connu
- [ ] Recette : tableau de bord, bloc Recrutement — « + Nouveau candidat »

### Tableau de bord : Business et Recrutement, par personne (09/12/2026)

Règles 21, 56 et 63. `tests/services/tableau-de-bord-par-personne.test.ts` ;
`npm run test:ecrans` (contrôle 54).

Constats :
- `RECRUTEMENT_VOIR` ne MANQUAIT PAS : présente sur COSMIC FOUNDER, Founder
  et Business Manager dans `habilitations-initiales.ts`, dans la migration
  `habilitations` (jamais retirée depuis, `trois_habilitations` comprise), et
  dans la base de démonstration comme dans la base réelle du Mac (lecture
  seule). L'ancien « bloc Recrutement » était quatre tuiles SANS TITRE
  visible, sous les taux de transformation, qui comptaient toute la base :
  c'est très probablement pourquoi on ne le voyait pas. La base de recette
  n'a pas été lue (règle 40) : le contrôle 54 vérifie le bloc pour les trois
  habilitations sur la démo.
- « Qui a fait l'étape » : seul le positionnement porte `etapeParId` (lot I),
  et il ne garde que la DERNIÈRE étape. Aucune colonne ne dit qui a CRÉÉ un
  candidat. D'où : sourcé = porteur du candidat ; entretien = qui l'a mené
  (`intervieweurId`, rempli) ; CV envoyé, RT, R+, D+ côté recrutement =
  porteur du CANDIDAT (côté business, porteur du positionnement, comme
  avant). Pour attribuer chaque étape à son auteur exact, il faudrait des
  colonnes `rtPar`, `rPlusPar`… — décision à prendre (section 3).

Choix pris sans attendre :
- « Qualifiés / entretiens faits » = entretiens MENÉS sur la période, tous
  niveaux, comptés pour qui les a menés ;
- la SOCIÉTÉ ne borne que positionnements et missions : un candidat et un
  entretien n'ont pas de société (vivier commun) ;
- « Mon équipe » : TOUTE la descendance (indentée), chacun ses PROPRES
  chiffres — « Total équipe » est leur somme exacte, soi non compris ; le
  tableau ne dépend pas du filtre « équipe » (on y choisit qui regarder) ;
- « tout le monde » = la portée « groupe » (COSMIC FOUNDER, Founder), même
  rattaché à une seule société : la règle 32 ouvre déjà toute la pyramide à
  cette portée, et les sociétés bornent les CHIFFRES de chaque ligne (un
  Founder Mistral voit Paul, mais pas ses R+ chez Consulting) ;
- un clic ouvre la personne SEULE (`equipe=seul-<id>`), pas sa cascade ;
- en vue SEMAINE, la carte compare à l'objectif de la semaine (saisi, sinon
  proposé depuis le mois — lot C) ; « reste à faire ce mois » passe dessous ;
- aucun objectif de RECRUTEMENT n'existe : les cartes Recrutement n'ont pas
  d'anneau rempli. En créer (sourcés, entretiens) est une décision à part ;
- « En process », « Sourcés sur 30 jours », « R+ récents » et « Titres de
  séjour » quittent le tableau de bord (les titres de séjour restent dans
  l'onglet Alertes) ; les « no go » ne comptent plus que les entretiens menés
  par les personnes affichées, sur la période.

- [ ] Recette, en COSMIC FOUNDER : sous les filtres, le bloc « Business »
      (8 cartes) puis « Recrutement » (6 cartes), sans défiler sur un écran
      de portable ; « Mon équipe » liste tout le monde, « Total équipe » en bas
- [ ] Recette : filtre « Moi seul » — les deux blocs ne comptent que vos
      propres P+, RT, candidats sourcés, entretiens menés
- [ ] Recette : un clic sur un nom de « Mon équipe » — les blocs montrent
      cette personne seule, sa ligne est surlignée ; « revenir à toute
      l'équipe » ramène au total
- [ ] Recette, en Founder : même chose ; en « voir comme » un Business
      Manager sans équipe : pas de « Mon équipe », ses seuls chiffres
- [ ] Recette : vue Semaine avec un objectif du mois — « 2 sur 3 » et
      « reste à faire en décembre : N » sous la carte
- [ ] Recette : changer la Société — Business et CV / RT / R+ / D+ du
      recrutement bougent ; sourcés et entretiens ne bougent pas

### Missions : la finance aux Founders ; mode appel : tout savoir avant de composer (08/12/2026)

Règles 54, 55 et 58. `npm run test:ecrans` (contrôles 52 et 53).

Choix pris sans attendre :
- « même permission que la page Direction » = `VOIR_DIRECTION`, ajoutée aux
  chiffres de la mission (périmètre propre, case de rémunération) ;
- le coût d'un AVENANT et les HNO sont de la finance : masqués et non
  saisissables pour un BM ; un avenant qu'il corrige garde son coût ;
- la fiche CONSULTANT ne montre plus le coût journalier calculé à un BM ; le
  SALAIRE, lui, reste visible par une mission en cours ou à démarrer de son
  périmètre (règle 55, non touchée ; confirmé par Louis le 08/12/2026) ;
- la fiche COMPTE garde « CA du mois » (du chiffre d'affaires, pas une
  marge) et retire « marge X % » pour un BM ;
- la MOULINETTE (simulateur ouvert à tous, règle 44) n'est pas touchée ;
- « Avant d'appeler » nomme le collègue par son prénom (« avec Paul ») et
  l'autre interlocuteur seulement si sa fiche se lit ;
- ce qui MANQUAIT : avec « Clients seulement », les contacts clients étaient
  écartés comme partout (lot 14) — la session était vide. Ils s'appellent
  désormais quand on choisit ce filtre ; par défaut, toujours rien. La
  réservation après un RDV existait déjà (90 jours réglables, règle 54).

- [ ] Recette, en Business Manager : onglet Missions sans tuiles « Chiffre
      d'affaires » ni « Marge », colonne « TJM vendu » sans marge
- [ ] Recette : fiche d'une de ses missions — TJM vendu, ni « Coût
      journalier », ni « Marge », ni bouton « + HNO » ; un avenant se
      corrige sans champ coût, et le coût saisi par un Founder reste
- [ ] Recette : fiche compte (« CA du mois » sans « marge ») et fiche
      consultant (pas de « Coût journalier calculé »)
- [ ] Recette, en Founder puis en « voir comme » un BM : tout réapparaît,
      puis disparaît de nouveau
- [ ] Recette, Mode appel : « N tentatives, dernière le JJ/MM », les trois
      derniers échanges et « Chez <compte> : … », au-dessus du numéro ;
      « Tout voir » ouvre l'historique de la fiche
- [ ] Recette : un RDV pris par un BM — le contact disparaît du Mode appel
      des autres BM, et revient après la durée réglée
- [ ] Recette : un contact d'un compte client — absent par défaut, présent
      avec « Comptes : Clients seulement »

### L'ouverture de compte se célèbre au R+ (08/12/2026)

Règles 29, 30 et 69. Interrupteur `ANIMATIONS`. `npm run test:ecrans`
(contrôle 51).

Choix pris sans attendre :
- « jamais eu de R+ ni de mission » se lit sur les MISSIONS du compte (une
  mission naît au R+). Depuis le 08/12/2026 (décision de Louis), une
  mission ANNULÉE avant démarrage ne compte pas : le compte reste « à
  ouvrir » et le R+ suivant chez lui est « NOUVEAU CLIENT ! » — y compris le
  même R+ repris après l'annulation de sa mission. Le jugement se fait à
  l'instant du R+. Un compte « déjà client avant le CRM » n'est jamais
  « ouvert » par un R+ ;
- la carte « Nouveau client » au R+ nomme le BM, le candidat (à qui voit le
  besoin) et le démarrage PRÉVU ; son compteur « Comptes ouverts cette
  année » compte les comptes dont la première mission non annulée est de
  l'année. Le TJM
  n'y figure pas ;
- l'indicateur « Ouvertures » des tableaux de bord, l'attribution du compte,
  la sortie des listes et la prime du variable restent au D+, sans
  changement ;
- le D+ et le palier de consultants ne se célèbrent plus : Administration ›
  Animations ne les propose plus (média comme son) ; une animation déjà
  déposée pour eux reste listée et se supprime.

- [ ] Recette, deux navigateurs : un R+ chez un compte prospect qui n'a
      jamais eu de mission — « NOUVEAU CLIENT ! » plein écran chez les deux,
      jusqu'au clic
- [ ] Recette : un second R+ chez ce même compte — le R+ « salle de marché »
- [ ] Recette : même chose depuis la fiche besoin ET depuis le tableau des
      besoins (glisser la carte en R+)
- [ ] Recette : faire le D+ d'une mission — aucune célébration, ni chez soi
      ni ailleurs ; le compte passe bien client et lui est attribué
- [ ] Recette : Administration › Animations ne propose plus « D+ » ni
      « Palier de consultants »
- [ ] Recette : R+ chez un prospect neuf (« NOUVEAU CLIENT ! »), annuler sa
      mission avant démarrage, puis un nouveau R+ chez ce compte —
      « NOUVEAU CLIENT ! » de nouveau, et « Comptes ouverts cette année »
      ne compte ce compte qu'une fois
- [ ] Recette : entre les deux, « Comptes ouverts cette année » a baissé
      d'un (le compte n'a plus de mission non annulée)
- [ ] Recette : un compte « déjà client avant le CRM » — jamais « NOUVEAU
      CLIENT ! », même après une mission annulée
- [ ] Recette : Mon variable — la prime d'ouverture reste liée au D+ (rien ne
      change dans le calcul)

### Célébrations jusqu'au clic, une par une (08/12/2026)

Règle 69 (remplace « une célébration se ferme seule »). Interrupteur
`ANIMATIONS`. `npm run test:ecrans` (contrôle 51).

Choix pris sans attendre :
- le bandeau ou la carte se décide au moment où la célébration S'AFFICHE
  (pas à son arrivée) : celle qui attendait derrière une autre ne se pose en
  bandeau que si l'on tape à ce moment-là ;
- Échap ne ferme pas le bandeau (Échap appartient au champ en cours) ; un
  clic, si ;
- « 1 / 3 » compte la série depuis que la file était vide : une arrivée
  pendant la série allonge le total ; une célébration seule n'a pas de
  numéro ;
- après une veille, le flux rejoue les R+ et ouvertures des 15 dernières
  secondes avant la coupure et tout ce qui a suivi (20 au plus de chaque) ;
  la file écarte ce qui est déjà venu.

- [ ] Recette : un R+ reste à l'écran plus d'une minute, jusqu'au clic
      (croix ou n'importe où) ou à Échap ; aucune barre ne s'écoule ; pluie et
      tremblement jouent à l'arrivée puis s'arrêtent
- [ ] Recette, deux navigateurs : deux R+ coup sur coup — « 1 / 2 » ; on
      ferme, le second apparaît aussitôt, avec ses effets, « 2 / 2 »
- [ ] Recette : en tapant dans un champ, le bandeau doré reste jusqu'au
      clic ; le curseur reste dans le champ ; Échap ne le ferme pas
- [ ] Recette : onglet en arrière-plan pendant un R+ d'un collègue — rien ne
      s'affiche ailleurs ; au retour sur l'onglet, la carte apparaît
- [ ] Recette : portable fermé (veille) pendant un R+ d'un collègue — à la
      réouverture, la célébration s'affiche

### Lot J — suppression définitive, poste = habilitation (08/12/2026)

**Suppression définitive** (règle 70). Une MASQUE, jamais un `DELETE` : la
colonne `supprimeLe` (quinze tables, migration additive) écarte la fiche de
toutes les listes, archives comprises, de sa fiche, du dédoublonnage et des
menus ; les calculs qui lisent `ACTIF` ou l'historique la comptent toujours,
donc aucun chiffre passé ne bouge. Choix faits sans attendre :
- On ne supprime que ce qui est ARCHIVÉ (ou retiré, pour un modèle, une
  animation, un poste de charge).
- La suppression d'un candidat du vivier ou d'un contact passe par
  l'anonymisation ordinaire (règle 16), sous la permission
  `SUPPRIMER_DEFINITIVEMENT` — le Founder n'a pas « Décider des
  anonymisations RGPD ». Un consultant n'est PAS anonymisé (ses données
  relèvent du contrat de travail) : caché seulement, CV et dossiers effacés.
- Un compte supprimé perd son SIREN et son SIRET (uniques) : l'entreprise se
  recrée. Un modèle supprimé libère son type et son code dans sa société.
- Le journal garde une ligne `SUPPRESSION` avec ce qui a été supprimé, SAUF
  le nom d'une personne anonymisée (« le candidat », « le contact »).
- Restent visibles, sans bouton : les échanges et tâches d'une fiche
  supprimée qui apparaissent ailleurs que sur elle (ils comptent dans les
  indicateurs passés, et leur lien mène à « introuvable »).

**Ce qui est supprimable** : comptes, contacts, candidats, consultants,
besoins, missions (terminées ou annulées), positionnements, échanges, tâches,
documents, animations retirées, modèles de la bibliothèque retirés, postes de
charge retirés. Boutons posés sur les cinq fiches (bandeau « Fiche
archivée »), les animations retirées, les modèles retirés de la bibliothèque
et les postes de charge retirés ; échanges, tâches, documents et
positionnements se suppriment par le service (avec leur fiche, ou plus tard
d'un bouton).

**Ce qui ne l'est pas, et pourquoi** :
- Habilitations : le journal et les traces les désignent ; une habilitation
  archivée ne se donne déjà plus à personne.
- Utilisateurs : ils ont leurs trois gestes (supprimer sans trace, départ,
  anonymisation — règle 31).
- Postes et barèmes du variable : le variable payé les relit (règle 39).
- Poste de charge qui a porté un montant : il fait l'EBITDA passé ; retiré,
  il a déjà quitté les mois suivants.
- Challenges, points hebdo, objectifs : figés ou publiés, ils sont l'histoire
  de l'équipe.
- Registre qualité (réclamations, actions, points de suivi, enquêtes,
  évaluations), bilans et entretiens RH : conservation ISO 9001 et légale.
- Pièces légales (contrats, titres de séjour, vigilance, contrats clients) :
  cachées avec leur fiche, gardées dans SharePoint le temps que la loi impose
  (règle 50).
- Miroirs financiers (CRA, factures) : ce sont des copies de Payfit et Qonto.

**Poste = habilitation** : le variable suit l'habilitation (Business Manager
→ poste « Business Manager », sinon aucun). Le réglage « Poste » quitte
Administration › Variables (devenue « Variables ») ; les postes, barèmes et
lignes datées restent en base. Inviter quelqu'un ou changer son habilitation
pose une ligne datée du jour (jamais dans le passé, au journal). Seul le
VARIABLE dépendait du poste ; le coût, la finance et les marges n'en
dépendent pas. Le passé ne bouge pas : les primes déjà calculées relisent le
poste en vigueur à leur date. La migration a réaligné, à la date du jour,
les utilisateurs sur Alternant, Business Unit Manager ou Directeur.

### Lot I — fiche besoin lisible, Claude une seule fois, animations (08/12/2026)

Fiche besoin refaite : bandeau (statut en clair et sa phrase, client, TJM,
démarrage, durée, lieu, télétravail, séniorité, pilote, compétences), puis
« Suivi des candidats » (une ligne chacun : étape, date et auteur — colonnes
`positionnements.etapeLe` / `etapeParId` —, tarif proposé, geste suivant ;
refusés en bas, grisés, avec motif), puis « Profils proposés », puis
description, échanges, notes, journal ; colonne : PTF, tâches, pipeline et
clôture, interlocuteurs, pilotage. « Shooté » devient « CV envoyé au client »
(libellé seul, la valeur reste `SHOOTE`). Choix faits sans attendre :
- Animations : RT, RH+ (contrat signé) et palier de consultants (5, 10, 15…
  sur la pyramide du porteur, comme la prime) ajoutés ; P+ écarté (trop de
  portes d'entrée). « Supprimer » RETIRE l'animation (rien ne s'efface en
  base) : à l'écran, elle n'existe plus.
- Recherche Claude : quand les règles trouvent moins de 20 profils (zéro
  compris), Claude lit aussi les candidats éligibles les plus récents.
  L'empreinte qui rouvre le bouton : compétences, description, séniorité
  (pas le titre). Les deux tables (recherches, dossiers) sont TECHNIQUES,
  non journalisées : l'appel est déjà dans `appels_ia`.
- Dossier : le pitch de Claude est gardé avec le dossier (sinon il serait
  perdu au second affichage). Nom du fichier : mots du titre du besoin reliés
  par « - » (« C_FE_DATA-ENGINEER.docx »), 30 signes au plus.
- Tarif proposé : le TJM vendu au R+, sinon le tarif du besoin (dit comme tel).
- Les positionnements d'avant ce lot reçoivent comme date d'étape leur date
  de refus, de R+, de RT ou de création, et comme auteur leur porteur pour
  un CV envoyé ; sinon « par » reste vide.

### Lot H — Claude : actualités retirées, dossier fiable, recherche de profils (08/12/2026)

**Actualités d'une entreprise supprimées** (comme l'analyse de réunion).
Dépendances vérifiées avant de supprimer : seuls la page de préparation d'un
compte (carte « Actualités ») et ses deux fichiers (`actions.ts`,
`actualites.tsx`) l'appelaient. Supprimé : ces fichiers, `chercherActualites`,
`actualitesDuCompte` et sa consigne, les types `DemandeActualites` /
`ResultatActualites`, l'usage `ACTUALITES` et sa case. GARDÉ : la colonne
`claudeActualitesActif` (ni lue ni écrite), les lignes d'`appels_ia`, le
libellé du journal. Rien de Qonto / Payfit n'en dépendait. Administration ›
IA n'a plus que « Dossier de compétences » et « Détection des profils ».

**La cause du refus de « Générer le dossier » (CV de O_EL)**. Le champ exact
ne se retrouve pas : un refus de validation n'est pas journalisé, et le
contenu envoyé à Claude ou reçu de lui n'est gardé nulle part (règle 23).
Les candidats, tous corrigés :
- des champs que Claude pouvait rendre plus longs que la limite (année d'une
  formation 10 signes — « Depuis septembre 2023 » —, intitulé 80, niveau 80,
  langue 60, contexte 1 000, période 80, entreprise 150, titre 200) ;
- le passage par l'éditeur, qui sépare les langues par « , » et les
  formations par « | » : « Anglais (lu, écrit, parlé) » devenait trois
  langues, un diplôme avec « | » décalait ses morceaux jusque dans l'année ;
- des retours à la ligne dans un champ d'une ligne.
Correctif : `ajusterAuxLimites` normalise chaque champ d'une ligne et
remplace les séparateurs de l'éditeur (« | » → « / », « , » → « / » dans une
langue), puis coupe en le disant dans « À vérifier ». Preuve :
`tests/dossier-claude-valide.test.ts` (3 000 sorties tirées au hasard, de
Claude jusqu'au schéma de génération, en passant par l'éditeur).

**La case suffit au dossier, en recette comme en production.**
`DOSSIER_COMPETENCES` reste éteint (recette et production) : la case
d'Administration › IA ouvre la page, le bouton, ET désormais le dépôt du
modèle (avant, seul l'interrupteur ouvrait le dépôt). ⚠️ EN PRODUCTION, AUCUN
FICHIER NE SE DÉPOSE NI NE SE GÉNÈRE TANT QUE SHAREPOINT N'EST PAS BRANCHÉ
(`STOCKAGE_DOCUMENTS=sharepoint`, audit I8, règle 13) — barrière gardée :
c'est à Louis de la lever en branchant SharePoint, pas au code.

**Recherche de profils avec Claude.** Les règles lisent le texte complet de
toute la base (en process, en veille, intercontrat ; 2 000 au plus) ; les
intercontrats en tête ; Claude lit le CV complet (pseudonymisé, 15 000 signes
au plus) des 20 premiers, rend l'ordre, la raison et « ce qui manque » ; les
profils 21 à 40 suivent dans l'ordre des règles. Environ 0,10 à 0,20 $ par
clic (Sonnet, 2 $ le million de jetons en entrée), plafond mensuel inchangé.
Choix faits sans attendre : « ce qui manque » s'affiche sous la raison ; un
candidat EN VEILLE entre désormais dans la présélection (« toute la base »).

### Lot G — Animations (08/12/2026)

Administration › Animations : une image, un GIF ou une courte vidéo par
événement (R+, D+, ouverture de compte). Choix faits sans attendre Louis :

- **Qui dépose** : permission `GERER_ANIMATIONS`, les deux Founders
  (migration `20261231110000_animations`).
- **Où** : en base (table `animations`), pas dans SharePoint ni le stockage
  des documents — c'est un réglage de l'outil, pas une pièce d'une fiche.
  Contrôle propre (`verifierMediaAnimation`) : 5 Mo, PNG / JPG / GIF / WebP /
  MP4, signature du contenu, programme déguisé refusé.
- **Une seule active par événement** : déposer retire la précédente ; un
  bouton « Retirer » rend l'affichage ordinaire. L'historique reste listé.
- **Qui la voit** : R+ et D+ seulement à l'AUTEUR du geste (rien n'est
  diffusé) ; l'ouverture de compte, comme avant, à tous ceux qui reçoivent
  l'annonce. Un D+ qui ouvre le compte ne montre que l'ouverture.
- **Sobre / spectaculaire** : R+ = carte dans le coin, 4 s ; D+ = carte au
  centre sur voile léger, 5 s (dans le coin pendant une saisie) ; ouverture =
  plein écran, confettis, média, compte, BM, consultant, 6 s. En bandeau
  (saisie en cours), l'ouverture ne montre pas le média.
- **Sans média réglé, rien** pour R+ et D+ (pas de carte vide).
- **Réduire les animations** masque GIF, WebP et vidéo ; une image fixe
  reste. Vidéo muette, en boucle.
- **Interrupteur `ANIMATIONS`** : allumé en recette, et en production depuis l'accord de Louis du 08/12/2026 (après les lots I, J et K).
- **Politique de sécurité du navigateur** (`src/proxy.ts`) : `blob:` ajouté à
  `img-src` et `media-src`, pour l'aperçu avant dépôt — une adresse que la
  page fabrique depuis un fichier local, jamais un domaine tiers. Sans cela,
  l'aperçu restait vide (vu à l'écran).
- Aucune table ni colonne retirée.

### Lot F — frais de la Moulinette (08/12/2026)

Choix faits sans attendre :
- **Les frais ajoutés appartiennent à une VERSION des paramètres financiers**,
  comme les autres réglages : une nouvelle version les reprend (pré-remplis),
  une version à venir se corrige. Ils ne changent donc jamais un mois passé
  (règle 44), ni un variable déjà calculé.
- **Ils comptent dans TOUT le CRM**, pas seulement dans la moulinette : fiche
  mission, tableaux de bord, variable (« un seul calcul du coût journalier »,
  ta demande). Ils ne valent que pour un SALARIÉ — un freelance coûte son TJM
  d'achat, comme les tickets restaurant et la mutuelle.
- **Sans coefficient** : un frais ajouté ne porte ni charges ni structure,
  comme le transport et la formation.
- **Retirer un frais** de la liste ne supprime aucune ligne : `retireLe` est
  posé (règle 8), le journal garde avant / après.
- **Moulinette** : formation et prime d'expérience « par an » par défaut,
  frais de mission « par jour », comme avant ; chacun se bascule en jour,
  mois ou an. Pour un freelance, un frais au mois ou à l'an est ramené au jour
  par les jours facturables des paramètres, et l'écran affiche ce montant.
- Rien n'est supprimé ; une table ajoutée (`frais_parametres_financiers`,
  migration additive).
- La base de DÉMO porte une version du 08/12 avec « Logiciel 27 €/mois » et
  « Visite médicale 120 €/an », saisie pendant le contrôle à l'écran.

### Documents générés : signataires, Claude, délit de marchandage (09/12/2026)

Règle 75. `tests/signataires.test.ts`, `tests/services/documents-signataires.test.ts` ;
`npm run test:ecrans` (contrôle 60).

Choix pris sans attendre :
- la délégation de signature se règle dans Administration › Organigramme
  (colonne « Signature », pour qui a une équipe), par qui gère l'organigramme,
  vers un N-1 DIRECT actif seulement ; elle tombe d'elle-même si le délégataire
  part ou change de rattachement.
- sans manager actif au-dessus du BM (ou du consultant pour les entretiens),
  le REPRÉSENTANT LÉGAL de la société signe ; s'il n'est pas renseigné, la
  génération est refusée (« jamais de document sans signataire »). Appliqué
  aussi aux entretiens, par cohérence.
- un ordre de mission n'est proposé qu'à un salarié (CDI, CDD) : un statut
  « ouvert aux deux » ou inconnu se précise d'abord.
- la génération d'un contrat CDI est seulement masquée (« se génère dans
  Payfit : déposez ici le contrat signé ») : aucun modèle ni document effacé ;
  un CDD reste généré dans le CRM.
- attestation de régularité fiscale (nouveau type, < 6 mois) et RC Pro
  deviennent obligatoires avant le D+ d'un freelance ou d'un porté, et avant
  la génération du contrat de sous-traitance, quel que soit le montant.
- la clé n'allume rien : nouvelle case « PTF et ordre de mission » dans
  Administration › IA (éteinte par défaut).

- [ ] Recette : Administration › Organigramme — renseigner le représentant
      légal de Mistral et de Consulting, puis une délégation ; l'aperçu de
      l'ordre de mission dit « Signé pour VECTIO par … (par délégation de …) »
- [ ] Recette : déposer les nouveaux modèles (entretiens annuel et
      professionnel des deux sociétés, PTF et ordre de mission mis à jour,
      contrat de sous-traitance Mistral avec l'étape D+ et les conditions
      Freelance / Portage) ; générer chacun une fois et relire le .docx
- [ ] Recette : fiche besoin — « Rédiger avec Claude » (case allumée), puis
      « Corriger » ; un mot interdit est refusé ; la PTF reprend le texte
- [ ] Recette : fiche consultant salarié — « Supports d'entretien »
- [ ] Recette : mission d'un freelance — le D+ attend l'attestation fiscale
      et la RC Pro

### Indicateurs qualité ISO 9001 — MGT-TAB-001 (09/12/2026)

Règle 76. `tests/services/indicateurs-mgt.test.ts` ; `npm run test:ecrans`
(contrôle 61). Les définitions des 41 indicateurs sont écrites UNE fois
(`definition`, `src/lib/indicateurs-mgt.ts`), relues au survol et dans le
détail de chaque ligne.

Choix pris sans attendre :
- le fichier compte 41 indicateurs (et non 42) : 10 COM, 12 GRH, 9 FIN,
  10 MGT ; le tableau les reprend tous, dans son ordre.
- les pilotes du fichier (des prénoms) ne sont PAS repris : chaque pilote se
  choisit parmi les personnes du CRM. L'export ne porte aucun nom : le pilote
  y est son intitulé de poste (sinon son habilitation).
- réunions, audits, registre des risques et décisions de revue sont COMMUNS
  au groupe : le filtre société ne les découpe pas (la page le dit).
- au Groupe, le CA réalisé saisi est la SOMME des sociétés (« somme
  partielle » s'il en manque une) ; un ratio (DSO, trésorerie, factures
  échues, absentéisme) ne s'additionne pas : il se lit société par société,
  ou se saisit au Groupe.
- un délai négatif (R+ ou RH+ daté avant sa fiche, reprise de données) est
  ÉCARTÉ et NOMMÉ dans le détail, jamais ramené à zéro (règle 42).
- « Respect des objectifs qualité » = la part des AUTRES indicateurs mesurés
  et dotés d'une cible qui sont conformes.
- « Taux de validation des périodes d'essai » compte les ruptures du mois
  (cible du fichier : ≤ 0).
- le statut « À surveiller » = moins de 10 % sous la cible ; une cible à
  zéro ne laisse aucune marge.
- l'alerte de saisie : 10 jours après la fin du mois (réglable), sur la page
  et dans Alertes › Qualité, au COSMIC FOUNDER seul.

- [ ] Recette : Administration › Indicateurs qualité — choisir un pilote par
      indicateur, relire les cibles reprises du fichier
- [ ] Recette : Alertes › Qualité › « Ouvrir le tableau des indicateurs » —
      changer de société et de mois ; cliquer un indicateur ouvre ses fiches
- [ ] Recette : saisir les chiffres de novembre (CA, DSO, trésorerie,
      factures échues, absentéisme) pour Mistral et Consulting ; l'alerte
      disparaît ; l'écart CA saisi / CA estimé se calcule
- [ ] Recette : Registres qualité — une enquête collaborateurs (/5), une
      enquête SMQ (/10), une réunion de pilotage, une revue de direction et
      ses décisions, un audit, une mise à jour du registre des risques
- [ ] Recette : Administration › Origines des besoins — relire la liste et
      les plateformes ; créer un besoin (origine exigée), « Appel d'offres
      public » coche l'appel d'offres ; sur la fiche, « répondu » puis
      « gagné » ; le tableau de bord montre « Par origine »
- [ ] Recette : dossier RH d'un salarié — saisir une visite médicale ;
      l'alerte paraît 30 jours avant la prochaine
- [ ] Recette : exporter l'Excel en Founder et vérifier qu'aucun nom n'y figure

### Objectifs en cascade (09/12/2026)

Règle 33 (remplacée). `tests/services/objectifs-cascade.test.ts` ;
`npm run test:ecrans` (contrôle 62). Migration ADDITIVE
`20261231190000_objectifs_cascade` : deux colonnes (`partPerso`,
`partPersoFixeeParId`) et deux tables (`objectifs_societes`,
`taux_entonnoir`). Bilan de reprise, en lecture seule :
`scripts/sql/bilan-objectifs-cascade.sql`.

Choix pris sans attendre (questions restées sans réponse) :
- l'objectif d'une société se compare à la somme de ses TÊTES (personnes
  dont le responsable n'est pas dans cette société). Limite connue : une
  tête rattachée à deux sociétés compte dans les deux.
- P+ et RDV comptent tous les rendez-vous : les anciens objectifs
  « prospects seulement » sont repris comme des totaux.
- taux par défaut, tant que ni saisie ni six mois réels (5 faits au moins) :
  calls → RDV 5 % · P+ tenus en RDV 80 % · RDV → besoin 30 % · besoin → CV
  200 % (2 CV par besoin) · CV → RT 40 % · RT → R+ 30 %.
- ce qui n'est pas repris tel quel : rien n'est perdu. Les objectifs existants
  deviennent l'objectif du périmètre, la part perso est proposée (le calcul
  d'avant). Le D+ quitte l'écran (gardé en base, lu ailleurs). CA et marge
  n'avaient déjà plus d'objectif.
- le badge de répartition ne se montre pas tant qu'une colonne n'est faite
  que de propositions.

- [ ] Recette : en COSMIC FOUNDER, Objectifs — fixer les R+ et les calls de
      Mistral et de Consulting ; les autres étapes se proposent en gris ;
      cliquer un taux (flèche) et le changer : les gris bougent, pas les noirs
- [ ] Recette : dans « Mon périmètre », fixer le R+ de chaque N-1, choisir
      sa part perso ; lire « Tout réparti », puis « non répartis » et
      « au-dessus » en changeant une valeur
- [ ] Recette : cliquer un N-1 ouvre sa répartition ; « Remonter d'un niveau »
- [ ] Recette : « voir comme » un BM sans équipe — son objectif seul, le
      bandeau de sa société en lecture, rien à modifier
- [ ] Recette : tableau de bord, « Moi » puis « Moi + mon équipe » : « 3 sur 6 »
      lit la part perso puis le périmètre
- [ ] Recette : lancer `scripts/sql/bilan-objectifs-cascade.sql` sur la recette

### Design premium : un seul langage visuel (10/12/2026)

Règles 55, 63, 72 et 77 (nouvelle). Aucune migration. `npm run test:ecrans`
(contrôles 52, 56, 62, 65).

Choix pris sans attendre :
- Missions : le formulaire de modification garde le champ « coût journalier »
  (Founders, `FINANCE_MODIFIER_COUTS`) et les HNO restent sur la fiche : ce
  sont des SAISIES qui nourrissent Direction, pas des chiffres affichés. Le
  « Chiffre d'affaires » d'une ENTREPRISE (donnée de l'annuaire) reste sur la
  fiche compte : ce n'est pas le CA d'une mission.
- Organigramme : une personne de deux sociétés paraît dans les deux arbres ;
  une personne sans société paraît sous « Sans société ». Les gestes restent
  dans le tableau « Rattachements », sous l'arbre (un clic sur la bulle y
  mène) plutôt que dans la bulle.
- « Par source » et « Par origine » sur Indicateurs qualité : le mois de la
  page, la société choisie ou le Groupe.

- [ ] Recette Objectifs : le bandeau société et « Mon périmètre » vont de R+
      à Calls ; Semaine / Mois / Trimestre / Année changent les faits ; pas
      de « Cette semaine » en vue Semaine ; une ligne par personne
- [ ] Recette Tableau de bord : plus de « Par source » ni « Par origine » ;
      « Mon équipe » en arborescence, chiffres alignés
- [ ] Recette Indicateurs qualité : « Par source » et « Par origine » présents
- [ ] Recette Missions (Founder ET BM) : ni CA ni marge ni coût, ni sur la
      liste ni sur les fiches mission, compte, consultant ; TJM vendu présent
- [ ] Recette Finance et Direction : mêmes cartes que Missions, filtres et
      contenu inchangés
- [ ] Recette Organigramme : un arbre par société, repli d'une grande équipe,
      clic sur une bulle → son rattachement

### Objectifs : l'objectif d'une société se tape dans toutes les vues (10/12/2026)

Règle 33. Migration ADDITIVE `20261231210000_objectifs_societe_periodes`
(une table, `objectifs_societes_periodes`). `npm run test:ecrans`
(contrôle 62). Remplace le choix « l'objectif d'une société reste mensuel »
de la section suivante ; le lien « Saisir l'objectif en vue Mois » est retiré.

Choix pris sans attendre :
- Une période plus fine sans saisie reçoit la part de la plus proche période
  TAPÉE au-dessus, cran par cran (année ÷ 4, trimestre ÷ 3, mois ÷ ses 4 ou
  5 semaines), arrondie au-dessus. Ce n'est pas « ce qui reste » : une
  semaine tapée ne réduit pas la part de ses voisines.
- Une période plus large sans saisie vaut la SOMME de ses enfants, ceux qui
  n'ont rien comptant pour rien. Elle est grise, sauf si tous ses enfants
  sont tapés.
- Les étapes jamais tapées se déduisent par les taux À LA PÉRIODE affichée
  (le RT de l'année part du R+ de l'année), pas en additionnant les RT des
  mois : les arrondis au-dessus feraient un total plus gros.
- Une semaine ou un trimestre passés ne se saisissent plus (un trimestre :
  dès que son dernier mois est passé), comme un mois.
- À la CRÉATION d'une saisie, le journal écrit aussi la période et la valeur
  (le mois compris), pas seulement « créé ».
- « Jusqu'en décembre » reste propre à la vue Mois.

- [ ] Recette Objectifs (Founder), vue Année : taper le R+ d'une société →
      noir ; en vue Trimestre, Mois, Semaine il apparaît divisé, en gris
- [ ] Recette Objectifs (Founder), vue Mois : taper un mois → noir, il
      l'emporte sur la part de l'année ; le trimestre devient la somme
      (gris) ; l'année tapée ne bouge pas
- [ ] Recette Objectifs (Founder), vue Semaine et vue Trimestre : le grand
      chiffre se tape aussi ; Calls de même ; la cascade se recalcule
- [ ] Recette Objectifs : vider une valeur tapée la rend de nouveau déduite
- [ ] Recette Objectifs (BM) : aucune vue ne permet de saisir le bandeau
- [ ] Recette Administration › Journal : la saisie dit sa période

### Objectifs : saisie directe et « Autres objectifs » en arborescence (10/12/2026)

Règles 33 et 77. Aucune migration. `npm run test:ecrans` (contrôle 62).

Choix pris sans attendre :
- « Founders » = la permission `VOIR_DIRECTION` avec `FIXER_OBJECTIFS`
  (COSMIC FOUNDER, Founder et Admin CRM), jamais le nom de l'habilitation.
- Un Founder peut aussi fixer SON propre total, même s'il a un responsable
  (« tous les niveaux »).
- L'objectif d'une société reste MENSUEL : en vue Semaine, Trimestre ou
  Année, le bandeau dit « Saisir l'objectif en vue Mois » au lieu de deviner
  sur quels mois répartir la valeur tapée.

- [ ] Recette Objectifs (Founder) : clic sur le grand chiffre R+ d'une société,
      taper, Entrée → enregistré en noir, RT … Calls recalculés en gris ;
      Calls se tape de même ; une étape du milieu se reprend, et vidée
      redevient grise ; marche pour CHAQUE société
- [ ] Recette Objectifs (BM) : bandeau société en lecture seule ; sa part et
      ses N-1 se modifient, pas son propre total
- [ ] Recette Objectifs (Founder) : ouvrir le périmètre d'un N-1 → sa part
      perso et ses N-1 se modifient
- [ ] Recette « voir comme » un Founder : rien ne se modifie
- [ ] Recette « Autres objectifs » : même arborescence que « Mon équipe »
      (traits fins, manager en avant, pas d'escalier)
- [ ] Recette Administration › Journal : les saisies apparaissent

## Décisions de la nuit du 08/12 à relire

> Prises seul, sans attendre, selon la consigne : « l'option la plus simple et
> la plus Business First ». Chacune se défait en un commit si elle ne convient
> pas.

**Point 6 — règle des comptes** (terminé en premier : il était en cours)

- « Comptes à prendre » est MASQUÉ, pas supprimé : un drapeau `misDeCote`
  éteint son interrupteur partout, poste compris ; le code et ses tests (en
  `describe.skip`) restent.
- Les LISTES (Comptes & contacts, Mode appel) ne montrent plus le compte d'un
  collègue ; sa FICHE s'ouvre encore dans la société, parce que missions,
  besoins et doublons y mènent, et qu'elle dit qui le suit.
- Les comptes non attribués s'ouvrent à toute personne CONNECTÉE ; sans
  identité, rien (règle 17).
- Le Mode appel a un filtre « Suivis par : Non attribués (tout le groupe) » ;
  par défaut il montre « les miens et les non attribués ».
- Le porteur d'un CONTACT suit la même règle que celui d'un compte : seuls les
  Founders le changent. Le champ « Propriétaire » des formulaires disparaît
  pour les autres.
- Consigner un appel sur un contact libre l'autorise à être modifié par qui
  l'appelle (statut, notes), sans lui donner de porteur.

**Point 2 — Finance indicative**

- La saisie est MASQUÉE par un interrupteur mis de côté (`FINANCE_SAISIE`),
  pas supprimée : page « Saisie », CRA et factures à la main, « Facturer » et
  sa numérotation (`FIN_DE_MOIS_RAPIDE`), créances. Le service refuse aussi
  (règle 15), pas seulement l'écran.
- Les CHARGES MENSUELLES restent saisissables (Administration › Charges
  mensuelles) : sans elles, pas d'EBITDA.
- Un CRA déjà en base (ancienne saisie de recette, Payfit) est IGNORÉ par
  l'espace Finance : « à date » est le CRA théorique, partout, pour que le
  chiffre ne dépende pas de saisies anciennes.
- Le variable et la marge réelle des objectifs n'ont pas été touchés ici : ils
  relèvent des points 3 et 7.
- En production, rien à allumer : la mise de côté vaut partout.

**Point 3 — Variable sans CRA**

- Les jours théoriques ne comptent que pour un mois CLOS : le mois en cours
  n'acquiert rien (comme on ne reproche pas un CRA manquant, règle 20).
- Ordre des sources : correction des Founders, puis CRA validé, puis
  factures, puis jours théoriques (ouvrés, fériés exclus, × occupation).
- « Revenir au calcul » enregistre une valeur VIDE (null) plutôt que de
  supprimer la correction : la règle 8 et le journal gardent la trace.
- La marge du variable prend comme CA les jours retenus × TJM en vigueur à
  la fin du mois, et non plus les factures : sinon une prime de marge
  resterait « en attente » faute de facture. Le coût suit les mêmes jours.
- Les HNO (astreintes, nuits) ne sont pas comptées dans la marge du
  variable calculée sur les jours théoriques : elles n'entrent qu'avec un
  vrai CRA.
- La carte n'est visible que des Founders qui valident le variable
  (`VALIDER_VARIABLES`) ; un mois validé n'est plus corrigeable.
- Rien à allumer en production : c'est un comportement, pas un interrupteur.

**Point 4 — Espace Finance lisible**

- Quatre cartes (CA, marge brute € et %, occupation, EBITDA), sur le TOTAL de
  la plage affichée ; cliquer une carte choisit l'indicateur de la courbe et
  du tableau. L'EBIT n'a pas de carte : il reste dans le tableau détaillé.
- La marge incomplète (missions sans coût) s'affiche avec « * », SANS
  pourcentage : un % calculé sur un CA qui compte des missions sans marge
  serait faux.
- L'écart ne se lit que sur une période CLOSE ; la période en cours dit « en
  cours ». En finance indicative, « à date » d'un mois clos est le CRA
  théorique, égal au prévu : l'écart y vaut 0 aujourd'hui, il prendra son
  sens quand Payfit apportera les CRA réels.
- k€ partout dans les cartes et le tableau court, une décimale sous 10 k€ ;
  un écart sous 50 € est « 0 », jamais en rouge.
- Le tableau de TOUS les indicateurs à l'euro n'est pas supprimé : il est
  replié sous le tableau court (« Tous les indicateurs, à l'euro près »), en
  texte de 12 px pour tenir sans défilement dès 1 280 px.
- Rien à allumer en production.

**Point 5 — Boutons qui sautent aux yeux** (maquettes : artifact privé
« VECTIO CRM — Boutons qui sautent aux yeux (maquettes avant / après) »)

- Une seule action principale par écran, bleue, plus haute (44 px), en gras,
  la DERNIÈRE à droite des actions de l'en-tête. « Modifier » n'est plus
  jamais l'action principale.
- Fiche candidat : la prochaine étape (« Passer en EC2 », « Faire la Propal »,
  « Démarrer (D+) ») mène au panneau du processus, qui fait le passage ;
  recrutement abouti : « Trouver un besoin » ouvre la liste des besoins (le
  positionnement se fait depuis le besoin).
- Fiche compte : « Nouveau besoin » chez un client, « Noter un appel » chez un
  prospect (client = déjà client avant le CRM ou statut client).
- Fiche contact : « Appeler » compose le numéro (lien `tel:`), et non le Mode
  appel, qui écarte les clients et les contacts suivis par un collègue et
  s'ouvrirait vide. Pas de bouton sans numéro ni pour un opposé.
- Fiche besoin actif : « Positionner un candidat », vers les profils qui
  correspondent.
- États vides : premier lot sur les EC d'un candidat (« Enregistrer un EC »)
  et le numéro manquant du Mode appel (« Compléter la fiche »). Les autres
  états vides suivront par petits lots (78 au total, 6 avec un bouton avant).
- Le Mode appel gardait déjà son grand bouton « Enregistrer et contact
  suivant » : inchangé.
- **États vides, suite (08/12, à la demande de Louis)** : les 78 états vides
  sont passés en revue. 29 ont un gros bouton (`ActionEtatVide`) : les 13 qui
  en avaient un, agrandis, et 16 nouveaux — se connecter, créer un besoin,
  ajouter un contact, noter un échange, renseigner la maison-mère ou
  « Reporte à », rattacher un contact, effacer les filtres des traces,
  ouvrir le Mode appel, voir les besoins, rapprocher les factures, créer un
  challenge. Les 49 autres sont marqués « rien à faire », et c'est un choix :
  une bonne nouvelle (« aucune conservation échue », « rien à rapprocher »),
  un écran réservé, un message d'erreur, une donnée qui viendra d'elle-même
  (« aucun no go », « aucune ouverture »), ou un formulaire juste au-dessus
  (habilitations, agences, imports, tâches, échanges : la phrase dit alors
  où agir). Un bouton qui ne mènerait nulle part utile serait du bruit.
  Le bouton d'un état vide n'est jamais compté comme l'action principale de
  l'écran.
- Rien à allumer en production : c'est de la présentation, sans
  interrupteur.

**Point 7 — Table unique des coûts**

- UNE fonction calcule le coût journalier d'un consultant :
  `lireTableDesCouts` (`src/lib/services/couts-consultants.ts`). La fiche
  mission, la fiche consultant, les coûts visibles des tableaux de bord et de
  l'espace Finance, et la marge réelle des objectifs et du variable la lisent.
- Elle répond à DEUX questions, gardées telles qu'avant pour qu'aucun chiffre
  ne bouge : « que coûte-t-il AUJOURD'HUI ? » (salaire actuel, paramètres en
  vigueur ce jour — fiches, tableaux de bord, prévu de Finance) et « que
  coûtait-il CE MOIS-LÀ ? » (salaire relu au journal, paramètres du premier
  jour du mois — marge réelle, variable). Les unifier en une seule aurait
  changé des chiffres affichés.
- La priorité paie Payfit → coût saisi du mois → coût saisi sur la mission →
  coût calculé reste où elle était (`imputerCoutsReels`) : la table ne
  remplace que le dernier maillon.
- Preuve : `scripts/non-regression-couts.ts` (capturer / comparer) relit 47
  écrans de la base de démo (missions, consultants, Finance de chaque
  société, variable de chacun, objectifs), en COSMIC FOUNDER et en Business
  Manager : identiques avant et après. Il devient rouge si l'on fausse le
  calcul (essayé : +50 € par jour → 3 écrans différents). Limite : sur la
  démo, presque toutes les missions ont un coût saisi, donc le calcul ne se
  voit qu'aux fiches consultant ; le test `tests/services/couts-consultants.test.ts`
  couvre le reste (deux versions de paramètres, deux augmentations).
- **Tranché par Louis le 08/12** : un mois antérieur à une augmentation se
  calcule au salaire EN VIGUEUR ce mois-là (règle 18). Ni la base de démo ni
  la base réelle n'ont encore d'augmentation au journal : rien n'a bougé à
  l'écran. Les mois de variable validés ne bougent pas (règle 39).
- Rien à allumer en production.

**Point 8 — Circuit cible de facturation** (noté, PAS codé)

- Cible : **CRA validé dans Payfit → facture générée par le CRM sur le
  modèle et la nomenclature Vectio → envoi par Qonto**.
- Ce que cela demanderait, plus tard : lire le statut « validé » des CRA par
  l'API Payfit (aujourd'hui seul le journal comptable est lu, règle 26) ;
  générer la facture avec le moteur des documents de mission (règle 47), un
  modèle « facture » déposé par société et une numérotation
  `SOCIETE-AAAA-NNNN` (celle de la fin de mois rapide, mise de côté) ;
  ÉCRIRE chez Qonto, ce que la règle 26 interdit aujourd'hui (« on ne fait
  que lire ») — c'est la décision à prendre d'abord.
- **Tranché par Louis le 08/12** : on n'écrit PAS chez Qonto pour l'instant,
  la règle 26 reste. On en reparlera quand il branchera Qonto.
- Rien n'a été codé, rien n'est allumé.

---

## 6 · Livré, pas encore vu à l'écran

> Depuis le 28/10/2026, **`npm run test:ecrans` vérifie mécaniquement** que les
> 39 écrans répondent, qu'un total non nul a toujours un détail, que la marge
> réelle reste masquée, qu'une vue — et, depuis le 04/11/2026, qu'un écran
> d'administration — ne s'obtient pas par l'adresse, que la portée borne, et,
> depuis le 05/11/2026, qu'une liste de prospection ne montre que le périmètre
> et que « Attribuer » n'est proposé qu'à qui peut répartir.
> Ce qui reste ci-dessous est ce qu'aucun contrôle automatique ne peut dire :
> les parcours que l'on fait en cliquant.

### RDV de l'agenda Outlook à confirmer (18/12/2026)

Coupe-circuit `AGENDA_OUTLOOK` ALLUMÉ en recette et en production le 18/12/2026 (décision de Louis). Couvert
par `tests/services/rdv-outlook.test.ts`, `tests/adresse-retour-microsoft.test.ts`
et `npm run test:ecrans` (contrôle 96) — tous contre un faux Microsoft : la
connexion RÉELLE à un tenant n'a jamais été faite en ligne. À voir : après la
manip d'EXPLOITATION, connecter son compte en recette (ou en production),
poser un RDV Outlook avec l'adresse d'un contact, ouvrir Ma journée, le
consigner, vérifier qu'il disparaît et que le P+ est sur la fiche.

### Ma journée refondue : le business d'abord (10/12/2026)

Validée en recette, elle REMPLACE l'écran d'avant depuis le 10/12/2026
(décision de Louis) : l'interrupteur `JOURNEE_REFONDUE`, l'ancien agencement
et son tri (`classerAlertes`, `src/lib/alertes-journee.ts`) sont retirés ; il
n'y a plus de retour en arrière par réglage. Couvert par `tests/journee-refondue.test.ts` et `npm run
test:ecrans` (contrôle 74, éprouvé dans les deux sens). Marche à suivre :
EXPLOITATION § 4.7, 4 sexies.

Choix pris sans attendre :
- **la bannière d'état devient une phrase** du bloc « Ta priorité
  aujourd'hui » (son titre « Agenda à remplir »… reste lisible : le
  contrôle 12 le lit) ; en « Focus besoins », le bloc dit « Prospection en
  pause » au lieu du bouton d'appels ;
- **ce que la demande ne rangeait pas** : la relance d'un rendez-vous à
  conclure, les accords de démarrage, la vente croisée et les démarrages
  restent dans le business, sous les trois cartes ; l'information RGPD en
  retard, les demandes d'accès, le suivi des missions et le plafond de
  Claude vont dans « Suivi & administration » — l'information RGPD y est un
  compteur ROUGE, visible section fermée (obligation légale) ;
- **« Mon pipeline »** garde, sous chaque nombre, les trois premiers RT,
  besoins (avec « N profils correspondent », lot 19) et RDV à préparer ;
- **valider un point hebdo** depuis Ma journée passe par
  `validerPointTelQuel` : le service ordinaire, sans commentaire (celui qui
  existe est gardé) ;
- « Voir les 10 » des comptes à travailler déplie la suite sur place.

### Nettoyage des interrupteurs (10/12/2026)

Règle 40, décision de Louis. Les 23 interrupteurs des fonctions terminées et
allumées partout sont RETIRÉS, avec leur ancienne règle « éteinte » et les
tests qui l'éprouvaient : `DEBLOQUER_EN_UN_CLIC`, `ANIMATIONS`,
`QUALITE_ISO`, `BILANS_RH`, `INTELLIGENCE_COMPTE`, `PRE_REMPLISSAGE`,
`BLOCAGES_ADMINISTRATION`, `EXPORT_DONNEES_PERSONNE`,
`CONTROLE_CONTENU_FICHIERS`, `BIBLIOTHEQUE_DOCUMENTAIRE`,
`CONTRATS_VIGILANCE`, `MOULINETTE_TJM`, `AIDE_APPEL`, `DOCUMENTS_MISSION`,
`EXPORTS`, `JOURNAL_RESERVE`, `ESPACE_FINANCE`, `PARCOURS_EXPRESS`,
`POINT_HEBDO_AUTO`, `RAPPELS_PLUTOT_QUE_BLOCAGES`, `ANTI_DOUBLE_APPEL`,
`MENU_COURT`, `JOURNEE_ESSENTIELLE`. Restent les coupe-circuits d'un appel
externe ou payant (Annuaire, Qonto, Payfit, les quatre de Flunter, la
correspondance besoin) et `DOSSIER_COMPETENCES`, éteint (règle 48). Aucune
migration ; le coût de Claude reste gardé par Administration › IA et le
plafond en dollars (règle 60).

Choix pris sans attendre :
- **l'ancien onglet Finance du tableau de bord est supprimé** (il n'existait
  plus qu'interrupteur éteint) ; `?onglet=finance` ramène au tableau de bord,
  et un dernier onglet mémorisé « finance » est simplement ignoré ;
- **Ma journée perd « D+ cette semaine » et « Tes candidats qui
  démarrent »**, que seul `JOURNEE_ESSENTIELLE` éteint montrait, avec la
  checklist du D+ et l'action « accueil client » de l'écran ; le service
  `confirmerAccueilClient` reste (API, journal) ;
- **Mes échanges reste masqué** de ⌘K, de la bulle et des fiches (Microsoft
  Graph ne l'ouvre pas en ligne) : la page ne s'ouvre plus que par son
  adresse, et la rouvrir est une décision de Louis ;
- **les tests de points hebdo** lisent l'état « en retard » huit semaines
  plus tard : l'envoi automatique, permanent, enverrait sinon les points
  échus à la lecture.

### RDV pris via Flunter, à confirmer en P+ (10/12/2026)

Règle 25. Interrupteur `RDV_FLUNTER_A_CONFIRMER`, allumé en recette, éteint
en production. Couvert par `tests/services/rdv-flunter.test.ts` et `npm run
test:ecrans` (contrôle 73). Marche à suivre : EXPLOITATION § 4.7, 4 quinquies.

Choix pris sans attendre :
- **« Rendez-vous pris »** = le réglage « RDV pris — à confirmer en P+ »
  d'Administration › Aide à l'appel, sinon un libellé Flunter qui dit
  rendez-vous (« meeting », « rendez-vous », « RDV »), sur le résultat du
  dernier appel ou le statut du lead ;
- **seul l'auteur du dernier appel** reçoit l'alerte : c'est lui qui a pris
  le rendez-vous ; un P+ saisi par quiconque après l'appel l'éteint ;
- l'alerte est rangée parmi les « décisions attendues » de Ma journée.

À vérifier avec la vraie clé :
- [ ] Le libellé du résultat « Rendez-vous pris » de votre compte Flunter
      est-il reconnu ? Sinon, le régler dans Aide à l'appel.
- [ ] Le parcours de bout en bout : appel Flunter → import → Ma journée →
      P+ consigné.

### Flunter enrichi — contexte à l'envoi, retour des résultats et statuts (10/12/2026)

Règle 25 (Flunter). Interrupteurs `CONNEXION_FLUNTER`, `ENVOI_FLUNTER` et
`FLUNTER_AUTO` ALLUMÉS EN RECETTE le 10/12/2026 (demande de Louis), éteints
en production. Écrit sur
la spécification publique relue le 10/12/2026, SANS clé réelle ; couvert par
`tests/services/flunter-enrichi.test.ts` (faux Flunter) et `npm run
test:ecrans` (contrôle 66). Marche à suivre : EXPLOITATION § 4.7, 4 quater.

Choix pris sans attendre :
- **quatre champs personnalisés** créés chez Flunter s'ils manquent
  (`CHAMPS_CRM`) : « Contexte CRM » (synthèse), « Dernier échange (CRM) »,
  « Tentatives (CRM) », « Accroche (CRM) ». Un champ que Louis désactive dans
  Flunter n'est pas réactivé, seulement plus rempli ;
- **ni compte rendu, ni note, ni prénom de consultant** dans le contexte :
  textes libres et données de tiers. L'accroche « mission en cours » et
  « ce que vous aviez noté » ne partent pas ;
- **`voiceMailMessageUrl` n'est plus lu** (il servait à détecter une
  messagerie) : la messagerie se lit par l'issue « voicemail » ;
- **le statut du lead prime sur l'issue** pour le statut du contact ; sans
  statut lisible, l'issue du dernier appel fait le statut, comme dans le Mode
  appel. Un contact opposé ne bouge jamais ; « À contacter » et l'opposition
  ne se déduisent jamais ;
- **seuls les contacts qui viennent de recevoir un appel** sont relus chez
  Flunter (100 au plus par import), pour tenir les 2 500 requêtes par heure.

À vérifier avec la vraie clé (la spécification ne le dit pas) :
- [ ] **Le statut du lead est-il lisible par l'API ?** La spécification ne
      documente aucun statut sur le contact (`contactStatuses` n'existe que
      dans les préférences). Le CRM le cherche sous `contactStatus`, `status`,
      `leadStatus` : s'il n'y est pas, la carte « Flunter » de la fiche dit
      « — » pour le statut et seule l'issue fait le statut du contact
- [ ] Envoyer une petite liste : dans Flunter, Réglages › Champs de contact,
      les quatre champs « (CRM) » existent ; sur un contact, ils sont remplis ;
      les autres champs personnalisés sont INTACTS
- [ ] **Édition sur place dans les listes** (10/12/2026) : Comptes & contacts
  et une liste de prospection — cliquer le « — » d'un poste, taper, Entrée :
  la case garde la valeur et la fiche aussi ; un téléphone « 12 34 » affiche
  « Numéro invalide » sous la case et n'enregistre rien ; Échap annule ; le
  NOM ouvre toujours la fiche ; en « voir comme », aucune case ne s'ouvre.
  Le journal de la fiche montre la modification.
- [ ] **Moins de clics** (10/12/2026, contrôle 68) : cocher des contacts →
  « Ajouter à une liste » (un opposé est nommé, pas ajouté) ; « Relancer »
  sur une ligne puis une seconde fois (« Déjà prévue le … ») ; carte du mode
  appel : corriger mobile / email, « Interlocuteur chez … » ; fiche contact :
  LinkedIn, département, séniorité ; fiche candidat : poste, disponibilité,
  localisation, prétention (« 45000 » → 45 000 €) ; liste des candidats :
  statut, disponibilité, « Noter » ; fiche besoin : TJM bas > haut refusé,
  besoin perdu en lecture seule ; liste des comptes : secteur, type, statut.
  En « voir comme », rien de tout cela ne s'ouvre ; le nom ouvre la fiche.
- [ ] **Moins de clics, lignes 11 à 15** (10/12/2026, contrôle 69) :
  Objectifs en vue Mois, mois à venir → « Reconduire le mois précédent »
  (un mois déjà fixé n'est pas remplacé, le message compte les deux) ;
  fiche mission → démarrage prévu, fin prévue, lieu, télétravail sur place
  (fin avant démarrage refusée, alertes 90/60/30 recalées), TJM et coût
  toujours au formulaire, mission terminée en lecture seule ; liste de
  prospection → cocher, « Retirer de la liste », « Déplacer vers… » (un
  opposé reste et est nommé) ; Utilisateurs → « Inviter comme… » (Admin CRM
  refusé à un autre que le créateur, COSMIC FOUNDER jamais) ; Consultants →
  « Pièce » sur la ligne, le fichier part dès qu'il est choisi, visible sur
  la fiche. Rien de tout cela en « voir comme ».
- [ ] **Flunter, vrais libellés** (10/12/2026, contrôle 70) : importer des
  appels ; sur la fiche d'un contact appelé, carte Flunter → « Dernier
  résultat » porte le libellé EXACT de Flunter (« Pas de réponse »,
  « Numéro invalide »…), jamais « Issue n° X » ; « Statut du lead » idem.
  En tête de fiche, le badge de statut CRM a suivi : « Pas de réponse » →
  « Ne répond pas », « Pas intéressé » → « Pas intéressé », « Numéro
  invalide » → « Injoignable » ; un lead « Warm lead » passe « À relancer »
  (défaut du 14/12/2026).
  Mode appel, colonne « Dernier résultat » : le même libellé Flunter.
- [ ] **Flunter « LinkedIn (CRM) »** : renvoyer une liste ; le champ apparaît
  chez Flunter (le rendre visible sur la fiche d'appel) ; rempli pour un
  contact qui a un profil, vide sinon.
- [ ] **Une liste s'envoie en entier** (décision du 10/12/2026) : une liste
  de décideurs chez des CLIENTS part avec tous ceux qui ont un numéro ; le
  compte rendu ne nomme que les opposés et les sans-numéro ; chacun porte
  ses quatre champs de contexte. Un appel ensuite sur l'un d'eux remonte
  (statut, résultat, carte Flunter de la fiche) comme pour un prospect.
- [ ] Renvoyer la liste après un nouvel appel : « Tentatives (CRM) » a bougé
- [ ] Le bilan d'envoi dit « Contexte CRM écrit sur N contact(s) » et, au
      premier envoi, les champs créés
- [ ] Mes connexions › Flunter, « 7 derniers jours » : « Statut repris de
      Flunter sur N contact(s) » ; la fiche du contact montre la carte
      « Flunter » (statut, dernier résultat, appels, dernier appel)
- [ ] Administration › Aide à l'appel › Statuts de lead Flunter : vos statuts
      personnalisés apparaissent ; changer « Warm lead » en « En discussion »,
      réimporter un appel sur un tel lead : la fiche suit
- **Nouveauté** : « Flunter enrichi : vos contacts arrivent dans Flunter avec
  leur contexte du CRM (dernier échange, société, tentatives, accroche), et le
  CRM reprend le résultat et le statut de chaque lead appelé. »

### Lot K — célébrations du R+ et de l'ouverture de compte (08/12/2026)

Règle 69. Interrupteur `ANIMATIONS`, inchangé (allumé en recette).

Choix pris sans attendre :
- la carte qui ne se fermait pas en recette n'a PAS été reproduite sur le
  poste (fiche besoin et tableau des besoins, serveur de développement et
  version construite : fermée à 4 s chaque fois). Correction de robustesse :
  l'échéance est une heure absolue qu'aucune seconde réception ni aucun rendu
  ne repousse, revérifiée au retour sur l'onglet (`file-celebrations.ts`) ;
- le candidat et le TJM ne s'affichent dans l'annonce du R+ qu'à qui peut les
  voir ; les autres lisent le BM et le client ;
- un R+ manqué pendant une coupure EST rejoué depuis le 08/12/2026 (curseur
  « t: » du flux, voir ci-dessous) ;
- « son coupé par défaut » = la case de Mon profil est décochée par défaut ;
  sans son déposé, rien ne joue même case cochée.

- [ ] Recette, deux navigateurs (deux personnes de la même société) : un R+
      s'affiche chez les deux au centre et RESTE jusqu'au clic ; l'autre ne
      voit le TJM que s'il voit les chiffres de la mission
- [ ] Recette : le premier R+ d'un client (depuis le 08/12/2026, plus le D+) — plein écran, feux d'artifice,
      nom du compte lettre par lettre, compteur de l'année ; reste jusqu'au clic
- [ ] Recette : en tapant dans un champ, bandeau doré en haut au lieu de la
      carte ; rien de la saisie n'est perdu
- [ ] Recette : Mon profil › « Réduire les animations » — ni pluie, ni
      tremblement, ni feux ; la carte reste
- [ ] Recette : Administration › Animations › Sons — un MP3 de plus de 5 s est
      refusé ; un court se dépose, s'écoute, se joue chez qui a coché « Jouer
      le son des célébrations », jamais chez les autres
- [ ] Recette : une image ou vidéo déposée pour le R+ apparaît dans la carte

### Lot J — suppression définitive, poste = habilitation (08/12/2026)

Règle 70. Aucun interrupteur. `npm run test:ecrans` (contrôle 49).

- [ ] Recette, en Founder : archiver un compte sans rien d'actif, puis
      « Supprimer définitivement » : la fenêtre dit ce qui part ; après, le
      compte n'est ni dans la liste, ni dans « Voir les archivés », ni dans ⌘K
- [ ] Recette : un compte archivé qui porte un besoin ouvert affiche le
      blocage avec son lien, sans bouton de confirmation
- [ ] Recette : supprimer un candidat archivé avec un CV : le fichier a
      disparu de SharePoint
- [ ] Recette, en Business Manager : aucun bouton « Supprimer définitivement »
- [ ] Recette : les chiffres du tableau de bord et de Finance d'un mois passé
      sont les mêmes avant et après une suppression
- [ ] Recette : Administration › Variables n'a plus de réglage « Poste » ; un
      utilisateur passé en Business Manager voit son variable le jour même

### Administration regroupée (08/12/2026)

Règle 65. Aucun interrupteur : c'est un rangement, pas une fonction.

- [ ] Recette, en COSMIC FOUNDER : « À faire » en tête (ou absent), cinq
      sections, « Réglages avancés » replié, « Import » déplié
- [ ] Recette : chaque bouton de « À faire » mène à l'écran qui lève la ligne,
      et la ligne disparaît une fois réglé
- [ ] Recette : Synchronisations et À rapprocher ABSENTES (Qonto et Payfit
      éteints) ; ⌘K « Habilitations », « Dossier ISO », « Erreurs » ouvrent
      toujours leur page
- [ ] Recette, en Founder : ses tuiles (Demandes d'accès, Import, Charges,
      Paramètres financiers…) toutes là

### Simplification — S1 à S6 (07/12/2026)

Règle 63 (et 34 pour le menu). Interrupteurs `RAPPELS_PLUTOT_QUE_BLOCAGES`,
`MENU_COURT`, `JOURNEE_ESSENTIELLE`, `PARCOURS_EXPRESS`, `POINT_HEBDO_AUTO`, `TABLEAU_DE_BORD_UNIQUE` : allumés en recette,
et en production depuis le 07/12/2026 (EXPLOITATION, « L'allumage du 07/12/2026 »). Plan et décisions : `docs/PLAN-SIMPLIFICATION.md`. Le
chronométrage S0 se fait en recette avec Louis.

- [ ] Un BM voit sept entrées de menu ; un Founder, Finance et Administration en plus
- [ ] ⌘K met Objectifs, Challenge, Consultants, Explorateur en tête ; Mes
      échanges et Réunions n'y sont plus
- [ ] Ma journée : trois alertes, « + N autres alertes », objectifs du mois sur une ligne
- [ ] Un RDV « Réalisé » se conclut d'un clic ; un R+ sans TJM prend le tarif du besoin
- [ ] Un D+ sans ordre de mission ni SIRET passe, et « À compléter » le rappelle
- [ ] Un D+ sans contrat signé est refusé ; un RH+ sans contrat passe avec un rappel
- [ ] Fiche candidat en Sourcing : « Aller directement en Propal / en RH+ » ;
      le journal dit « Étapes sautées : EC1, EC2 : sauté (non renseigné) » ;
      l'entonnoir, « dont N sautés »
- [ ] L'onglet s'appelle « Tableau de bord » (plus « Activité & objectifs ») ;
      sept jauges du mois même sans objectif, dans l'ordre P+, RDV, Besoins,
      CV envoyés (Shooté), RT, R+, D+ ; « CV envoyés (Shooté) » se fixe dans
      Objectifs, par mois, en entier ; un manager
      voit missions, à démarrer, intercontrat, besoins actifs ; la grille
      sous « Détail par semaine » ; plus d'onglets Business ni Recrutement
- [ ] Point hebdo : « prêt · à envoyer », « Envoyer » d'un clic ; le n+1 le
      voit « Rempli » et le valide comme avant
- [ ] Point hebdo échu non envoyé : il part tout seul à la première lecture
      après l'échéance ; le n+1 lit « Envoyé automatiquement, non relu » (page
      du point et Ma journée) ; le BM le complète, la mention disparaît ;
      le journal du point dit l'origine « Système »

### Finance au jour et HNO (07/12/2026)

Règle 57 (complétée). Couvert par `tests/services/espace-finance.test.ts`
et `npm run test:ecrans` (contrôle 41, vérifié dans les deux sens : sans
`data-estime`, il devient rouge). Même interrupteur `ESPACE_FINANCE`. Migration
additive `20261220090000_finance_jour_hno` (deux tables, trois colonnes).
⚠️ Après la livraison, relancer `npm run dev` : le client Prisma change.

- [ ] Finance › Jour et Semaine : CA, marge, occupation, EBITDA et EBIT
      partout ; l'estimé en « ≈ » italique, le survol « estimé (CRA
      théorique) » ; rien après aujourd'hui
- [ ] Un CRA saisi fait passer son mois de « ≈ » à réel, jour par jour
- [ ] La carte « Aujourd'hui » : marge et EBITDA du jour, mois à date ; un
      samedi, « n'est pas un jour ouvré »
- [ ] Un mois sans charges reprend le dernier saisi, en « ≈ »
- [ ] Fiche mission › Conditions HNO : listes de pourcentages, montant fixe,
      astreinte à la semaine ou au jour, astreintes planifiées ; le côté
      achat absent pour qui ne voit pas le coût
- [ ] Finance › Saisie › CRA : les quatre lignes HNO en listes ; la facture
      proposée les compte
- [ ] Paramètres financiers : « Heures par jour » (7 par défaut)

### Espace Finance v2 — période, courbe, page Saisie (07/12/2026)

Règle 57. Couvert par `tests/services/espace-finance.test.ts` et
`npm run test:ecrans` (contrôles 37 et 40 — ce dernier suit chaque lien de
l'espace en COSMIC FOUNDER, en Founder et en « voir comme » un Founder).
Même interrupteur `ESPACE_FINANCE`, toujours éteint en production. Nouvelle
dépendance : Recharts 3.11.0 (MIT), version figée.

- [ ] Finance › Charges s'ouvre en « voir comme » un Founder (en
      lecture seule, sans saisie ni corbeille) — c'était le 404
- [ ] Menu › Finance : société, créances échues / non échues (cliquables
      vers Saisie › Créances), Jour à Année, ← → et la plage, l'indicateur
- [ ] La courbe : « Prévu » en pointillés, « Réel » en trait plein, qui
      commence et s'arrête aux périodes saisies ; le survol donne la valeur
      exacte
- [ ] Jour et Semaine : une ligne dit que l'EBITDA, l'EBIT et le réel des
      CRA n'y figurent pas (charges, coûts et CRA sont mensuels)
- [ ] Trimestre, semestre, année = somme des mois
- [ ] Finance › Saisie : missions du mois (CRA, facture), créances par client

### Aucune justification demandée (07/12/2026)

Règle 62. Couvert par les tests des services.

- [ ] Recette : Administration › Voir comme, un clic sur une personne ouvre
      son accueil, sans motif ni confirmation ; rien dans Traces d'accès
- [ ] Rouvrir un point hebdo, un bilan RH, refuser un accord de démarrage,
      clore une réclamation sans action, décider d'une prime non due : sans
      motif, accepté
- [ ] Besoin perdu, annulation ou fin de mission, refus client, no go : une
      liste suffit, le commentaire est facultatif
- [ ] Toujours exigés : motif d'un CDD, prolongation de conservation,
      homonyme d'un opposé

### Trois habilitations (07/12/2026)

Couvert par les tests unitaires et `npm run test:ecrans`. Règle 61.

- [ ] Recette : Administration › Habilitations ne montre que COSMIC
      FOUNDER, Founder et Business Manager ; les anciennes sont archivées
- [ ] Chaque collaborateur qui avait une habilitation en a une (requête 1 de
      `scripts/sql/lister-habilitations.sql`, colonne « après la bascule »)
- [ ] Un Business Manager n'a ni l'onglet Finance ni « Activer Claude », et
      voit la prétention d'un candidat en recrutement
- [ ] Production : même requête, lancée par Louis dans Supabase, avant et
      après la mise en production

### Lot 20 — Claude : dossier de compétences et ordre des profils (07/12/2026)

Couvert par `tests/services/ia-claude.test.ts` et `npm run test:ecrans`
(contrôle 39 : sans clé, tout reste éteint). **Rien n'est activé** : sans clé
Anthropic, les interrupteurs « Activer Claude » sont grisés ; l'interrupteur
`DOSSIER_COMPETENCES` reste éteint partout. Permission nouvelle
`ACTIVER_CLAUDE`, au COSMIC FOUNDER seul — rien à cocher pour BUSINESS
MANAGER. Clé et activation : `docs/EXPLOITATION.md`, § 4.9.

- [ ] Recette, sans clé : Administration › IA dit « Clé Anthropic absente :
      voir docs/EXPLOITATION.md, § 4.9. », quatre interrupteurs grisés
      (dossier, profils, analyse de réunion, actualités) ; aucune
      fiche candidat n'a « Dossier de compétences »
- [ ] Réglages du pilotage › Appels à Claude : plafond 100 $, alerte 80 $
      (une alerte au-dessus du plafond est refusée)
- [ ] Clé posée : « Clé posée », les interrupteurs se cochent, et chaque
      bascule laisse sa ligne au journal ; décochés, une analyse de réunion
      ou une recherche d'actualités répond « Claude n'est pas activé … »
      (lot 20 bis)
- [ ] Dossier de compétences sur un VRAI CV : « Rédiger avec Claude »
      (jusqu'à deux minutes) ; brouillon à relire, pitch prêt à copier, « À
      vérifier » qui nomme les niveaux de langue estimés ; une ligne dans
      « Appels à l'IA » avec son coût
- [ ] La deuxième rédaction de la journée coûte moins cher que la première
      à volume égal (consigne relue en cache, si moins de 5 minutes d'écart)
- [ ] Fiche d'un besoin : « Reclasser avec Claude » sur « N profils
      correspondent », une raison sous chaque profil ; recharger rend l'ordre
      du calcul
- [ ] Plafond baissé à 0 $ (pour l'essai) : les deux boutons répondent
      « plafond atteint », Ma journée montre la carte « Appels à Claude » ;
      remettre 100 $

### Lot 19 — Profils qui correspondent à un besoin (07/12/2026)

Couvert par `tests/services/correspondances-besoin.test.ts` et
`npm run test:ecrans` (contrôle 38). Interrupteur `CORRESPONDANCE_BESOIN` :
allumé en recette, éteint en production. Aucune permission nouvelle — rien à
cocher pour BUSINESS MANAGER.

- [ ] Fiche d'un besoin : « N profils correspondent », cinq lignes puis
      « Voir les N » ; chaque ligne dit sa raison en une ligne (survol : la
      raison entière)
- [ ] Un consultant en intercontrat porte « Intercontrat depuis le … » et
      passe devant à compétences égales — pas devant un profil qui a une
      compétence de plus
- [ ] « Positionner » le fait passer en « CV envoyé »
- [ ] Ma journée › Besoins à staffer : « N profils correspondent » sur la
      ligne du besoin, et « Positionner » mène à la carte

### Lot 18 — Mode appel seul (07/12/2026)

Couvert par `npm run test:ecrans` (contrôle 13, adapté). Interrupteur
`MODE_APPEL_SEUL` : allumé en recette, éteint en production. Aucune
permission nouvelle — rien à cocher pour BUSINESS MANAGER.

- [ ] « Base de prospection » n'est plus dans le menu ni dans la bulle
      d'actions (la bulle propose « Mode appel »)
- [ ] Un ancien lien `/prospection?…` ouvre le Mode appel sur les mêmes
      critères
- [ ] Mode appel › « Critères de la session » : les filtres de la base, la
      portée « Mon périmètre / Toute la base Vectio » ; changer un critère
      commence une nouvelle session ; « Changer les critères » ouvre le
      panneau
- [ ] « Listes », « Nouvelle liste » ; « Exporter » visible pour les
      Founders seulement
- [ ] Sur la carte du contact appelé, « Listes de prospection » : cocher
      l'ajoute, décocher le retire
- [ ] Comptes & contacts › Contacts : boutons « Listes » et « Nouvelle liste »
- [ ] Ma journée : « Mes clients à rappeler » et « Mes prospects à appeler »
      ouvrent le Mode appel

### Lot 17 — Espace Finance (07/12/2026)

Couvert par `tests/services/espace-finance.test.ts` et `npm run test:ecrans`
(contrôle 37). Interrupteur `ESPACE_FINANCE` : allumé en recette, éteint en
production. Nouvelle permission `SAISIR_FINANCE`, posée sur COSMIC FOUNDER et
Founder seulement — rien à cocher pour BUSINESS MANAGER.

- [ ] Menu › Finance : sélecteur Groupe / sociétés, ← → année ; le tableau
      des douze mois et son total ; « — » au survol dit ce qui manque
- [ ] L'onglet Finance du tableau de bord a disparu
- [ ] Missions du mois : « CRA » ouvre le panneau sur la ligne (jours, reçu,
      validé) ; « Facture » propose jours × TJM ; numéro obligatoire ; une
      facture réglée affiche sa date ; « Modifier » rouvre la saisie
- [ ] Un numéro déjà pris est refusé
- [ ] Créances clients : échu en rouge, total
- [ ] Finance › Charges (lot « Charges détaillées ») : ajouter, renommer,
      retirer un poste ; janvier saisi, février le propose en italique ;
      « Recopier jusqu'en décembre » ; vue « Année » lisible sans défiler à
      1 280 px ; les charges reprises apparaissent en « Charges (reprise) » ;
      l'EBITDA et l'EBIT de l'espace suivent les postes

### Lot 16 — Tableau de bord : objectifs mensuels, prévisionnel (07/12/2026)

Couvert par `tests/services/objectifs-mensuels.test.ts` et `npm run test:ecrans`
(contrôles 11 bis et 36). Aucun interrupteur : décision de Louis.

- [ ] Réglages du pilotage › « Objectifs en mois entiers » : l'aperçu montre
      chaque mois avant → après ; « Convertir » puis « Confirmer » ; un second
      passage n'a plus rien à convertir
- [ ] Objectifs, vue Mois : une valeur entière se tape ; la case « jusqu'en
      décembre » la recopie sur les mois suivants ; un mois passé est grisé ;
      les vues Trimestre et Année montrent la somme sans se saisir
- [ ] Tableau de bord › Activité, vue Semaine : le réalisé et « reste à
      faire en <mois> : N », sans couleur de case
- [ ] Ma journée : « cette semaine : X · reste à faire ce mois : N »
- [ ] Onglet Business : plus de CA, de marge ni de pipeline ; colonne
      « Besoins actifs »
- [ ] Onglet Finance : « Prévisionnel <année> », douze mois et total, ← → pour
      changer d'année, la note des missions sans coût

### Lot 15 — Qui voit quoi (07/12/2026)

Couvert par `tests/services/visibilite-lot15.test.ts` et `npm run test:ecrans`
(contrôle 35). Aucun interrupteur : décision de Louis, active dès la recette.
Les quatre cases nouvelles sont sur COSMIC FOUNDER et Founder ; Louis coche
lui-même « Voir les rémunérations en recrutement » et « … de mes missions »
sur BUSINESS MANAGER, et décoche « Voir toutes les rémunérations » sur
Directeur, Responsable et Manager s'il le souhaite.

- [ ] En BM (voir comme) : ni onglet Finance, ni Explorateur, ni onglet
      Qualité ; `/pilotage/explorateur` et `/qualite/reclamations` tapés à la
      main donnent une page introuvable
- [ ] Connecté en BM : une fiche mission propose « Signaler une
      réclamation » ; le formulaire dit « transmise » à l'envoi, et la
      réclamation apparaît dans le registre du COSMIC FOUNDER, pilotée par lui
- [ ] Fiche d'un candidat en process d'une autre équipe : prétention et
      Propal visibles avec la case recrutement, « — réservé » sans
- [ ] Fiche mission de son équipe : TJM vendu, coût et marge avec la case
      missions, vides sans ; salaire d'un consultant en intercontrat jamais
- [ ] Onglet « Mon variable » d'un Founder : toute l'équipe, pairs compris

### Accès refusé partout à un compte non invité (04/12/2026)

Couvert par `tests/authentification.test.ts`, `tests/services/utilisateurs.test.ts`
et `npm run test:ecrans` (contrôle 33). Aucun interrupteur : c'est une
correction de sécurité, active partout dès la livraison.

- [ ] En recette, avec un compte Microsoft du groupe qui n'a PAS de fiche
      dans le CRM : l'accueil, une fiche, `/api/v1/comptes` répondent
      « Accès non autorisé — contactez votre administrateur. » ; aucune fiche
      n'apparaît dans Administration › Utilisateurs
- [ ] Désactiver une fiche de test, puis s'y connecter : même message
- [ ] Avec un compte invité et actif : tout s'ouvre comme avant

### Dossier de compétences déposé à la main (04/12/2026)

Couvert par `tests/services/dossier-competences-manuel.test.ts`.
Interrupteur `DOSSIER_COMPETENCES` éteint en recette et en production
(point I2 non tranché, option C — section 3).

- [ ] En recette, fiche d'un candidat : plus de bouton « Dossier de
      compétences », et `/candidats/<id>/dossier-competences` tapé à la main
      donne une page introuvable
- [ ] Documents › déposer un .docx puis un PDF de type « Dossier de
      compétences » : les deux apparaissent dans la liste des pièces, se
      téléchargent, et la Bibliothèque les retrouve sous la référence C-…

### Lot 14 — Pas de double appel (07/12/2026)

Couvert par `tests/reservation-contact.test.ts` (règle pure),
`tests/services/reservations.test.ts` (sélection, client, numéro partagé,
libération, listes, permission) et `npm run test:ecrans` (contrôle 34, dans
les deux sens). Interrupteur `ANTI_DOUBLE_APPEL` : allumé en recette, ÉTEINT
en production — éteint, le mode appel est celui d'avant (clients silencieux
compris) et rien n'est réservé.

- [ ] Un BM appelle un prospect (décroché) : le contact sort du mode appel
      d'un collègue ou de son responsable ; il reste dans le sien
- [ ] La base de prospection du collègue l'affiche « Suivi par X jusqu'au
      JJ/MM », sans « Appeler maintenant » ; le compte sans personne à
      appeler n'offre plus « Appeler ce compte »
- [ ] Fiche du contact : bandeau « Suivi par X jusqu'au JJ/MM » ; la fiche
      reste modifiable ; « Libérer » pour qui suit, sa ligne et le COSMIC
      FOUNDER, absent pour un collègue d'une autre branche ; une libération
      apparaît au journal (« Réservation »)
- [ ] Un appel sans réponse (répondeur, NRP) ou un email envoyé : 14 jours ;
      un email reçu : 90 jours
- [ ] Deux fiches au même numéro, dans deux sociétés : l'appel de l'une
      réserve l'autre ; un homonyme sans numéro commun n'est pas touché
- [ ] Un contact client (D+, déjà client, mission non annulée, statut
      « Client » ou « Client inactif ») n'est dans le mode appel de personne,
      porteur compris ; une filiale cliente ne ferme pas sa maison-mère
- [ ] « Ma journée » du porteur d'un compte client : « Mes clients sans
      nouvelles depuis 30 jours » ; personne d'autre ne la voit
- [ ] Réglages du pilotage : les deux délais (90 et 14) se règlent et se
      journalisent
- [ ] Une liste de prospection refuse un contact suivi par un collègue
- [ ] Import Flunter : un appel sur un contact suivi par un collègue est
      consigné ET signalé dans le compte rendu
- [ ] Un BM désactivé : ses contacts reviennent dans le mode appel des autres
- **Parcourus en local le 07/12/2026**, base de démonstration, en COSMIC
  FOUNDER : la base et la fiche d'un contact appelé par Sofia Benali
  (« Suivi par Sofia Benali jusqu'au 04/03 »), la libération (bandeau parti,
  ligne au journal), les réglages, et « Ma journée » (10 clients silencieux).

### Lot 13 — Journal réservé au COSMIC FOUNDER (04/12/2026)

Couvert par `tests/journal-reserve.test.ts`, `tests/architecture.test.ts`
(règle 53) et par `npm run test:ecrans` (contrôle 32). Interrupteur
`JOURNAL_RESERVE` : allumé en recette, ÉTEINT en production — éteint, le
journal se lit comme avant le lot.

- [ ] En COSMIC FOUNDER : la carte « Journal des modifications » est en bas
      d'un compte, d'un contact, d'un besoin, d'un candidat, d'un consultant
      et d'une mission ; une réclamation montre son journal et celui de ses
      actions ; Administration › Traces d'accès s'ouvre
- [ ] En Founder, Directeur ou Manager : les mêmes fiches s'ouvrent, SANS la
      carte ; pas de tuile « Traces d'accès » ; `/administration/traces` tapé
      à la main donne une page introuvable
- [ ] « Voir comme » un Directeur : la carte disparaît aussi
- [ ] Un candidat anonymisé : tout le monde lit la date ; « par … » n'est lu
      que par le COSMIC FOUNDER
- [ ] Export RGPD d'une personne (Founder) : l'archive contient toujours son
      journal
- [ ] Inchangés : « réalisé par » des imports, auteur d'une activité, d'un
      document, d'un entretien
- **Parcourus en local le 04/12/2026**, base de démonstration : une mission
  en COSMIC FOUNDER (carte présente) puis en Directeur (fiche ouverte, sans
  la carte ; traces : page introuvable).

### Corrections de recette du 04/12/2026

Couvert par `tests/services/dossier-competences.test.ts`, `tests/services/recrutement.test.ts`,
`tests/contrats.test.ts`, `tests/services/contrats.test.ts` et
`tests/services/aide-appel.test.ts`. Chaque correction a été vue à l'écran en
local, base de démonstration, en COSMIC FOUNDER.

- [ ] Dossier de compétences : un CV PDF, un CV Word et un export LinkedIn
      donnent TOUTES leurs expériences et missions, sur le modèle Mistral
      comme Consulting ; un PDF scanné dit quoi faire au lieu d'un dossier vide.
      ⚠️ Le modèle Consulting n'a pas de rubrique LANGUES : les langues ne s'y
      impriment pas tant que le modèle ne l'a pas
- [ ] Dossier : la carte « Orienter vers un besoin » propose les besoins
      positionnés puis les besoins actifs ; on corrige, ajoute, supprime et
      déplace compétences, expériences et missions, et l'intitulé du poste
- [ ] Candidat en Propal : « Voir / modifier la Propal » (statut, montant),
      lien « Promesse d'embauche et contrat » ; plus de « Aller directement
      en Propal »
- [ ] Carte Contrat sans modèle : « Aucun modèle de contrat CDI cadre
      déposé » ; le conseil de dépôt (C8) pour le COSMIC FOUNDER seul ;
      marche à suivre : EXPLOITATION, section 5 quater
- [ ] Compte client › Vue d'ensemble › carte « Aide à l'appel » : la case
      « Référence citable »
- [ ] Mode appel : titre « Pour accrocher », rubrique « Un acteur de votre
      secteur », et la donnée qui manque quand elle est vide

### Lot 12 — Exports réservés (03/12/2026)

Couvert par `tests/services/exports.test.ts`, `tests/services/paie-variable.test.ts`
et par `npm run test:ecrans` (contrôle 31). Interrupteur `EXPORTS` : allumé
en recette, ÉTEINT en production — éteint, aucun bouton n'apparaît et chaque
export répond « introuvable ».

- [ ] En Founder : Base de prospection, Comptes, Contacts › « Excel » ; le
      fichier reprend les filtres de l'écran, et un contact opposé porte
      « OUI » sans email ni téléphone
- [ ] Tableau de bord (Activité, Business, Recrutement, Finance, Mon
      variable), Objectifs, Point hebdo › « Excel » puis « PDF » : le
      classeur reprend les tuiles et les tableaux affichés ; l'impression ne
      montre que la page, avec ses courbes
- [ ] Administration › Traces d'accès › type « Export » : chaque export y
      est, avec son format et son nombre de lignes
- [ ] En Directeur ou en Manager : aucun bouton d'export, ni sur
      l'explorateur ; `/exports/contacts` tapé à la main est refusé
- [ ] Revue de direction : export pour le COSMIC FOUNDER seul
- **Parcourus en local le 03/12/2026**, base de démonstration, en COSMIC
  FOUNDER : tableau de bord Activité et Finance (Excel et PDF), les trois
  listes, Traces d'accès, carte « PTF » d'un besoin. Corrigé ce jour-là :
  l'heure du nom de fichier était en UTC ; une cellule qui empile un montant
  et un pourcentage sortait collée (« 8 715 €33 % »).

### Lot 11b — Contrats, vigilance URSSAF, contrats clients (03/12/2026)

Couvert par `tests/contrats.test.ts` (pur), `tests/services/contrats.test.ts`
et par `npm run test:ecrans` (contrôle 30). Interrupteur `CONTRATS_VIGILANCE` :
allumé en recette, ÉTEINT en production — éteint, aucune carte n'apparaît et
le D+ ne demande aucune pièce de vigilance.

- [ ] Bibliothèque, en COSMIC FOUNDER : déposer un modèle .docx avec l'étape
      « RH+ » et les conditions CDI / cadre ; un champ inconnu est refusé
- [ ] Fiche candidat › Contrat : renseigner CDI et cadre, le modèle apparaît ;
      « Générer » → brouillon, liste des « [à compléter] » ; déposer la
      version signée sur le brouillon
- [ ] Mission d'un freelance : carte « Vigilance du sous-traitant », montant
      prévu, D+ bloqué tant que l'attestation URSSAF et le Kbis manquent ;
      les déposer (date d'abord, le fichier part au choix), le D+ se libère
- [ ] Compte › Informations › Contrats client : un contrat-cadre avec une
      échéance à moins de deux mois → « Action requise » dans Ma journée
- [ ] Bilans et entretiens d'un collaborateur : « Documents du collaborateur »
- **Parcourus en local le 03/12/2026**, base de démonstration : les cinq
  écrans tiennent. Corrigé ce jour-là : « Générer » restait grisé après
  l'enregistrement des données du contrat (le modèle apparaissait, le choix
  ne suivait pas) ; le cycle de la mission ne nommait qu'UNE pièce de
  vigilance sur deux ; colonnes de dates collées dans le tableau de
  vigilance ; formulaire du contrat trop serré dans la colonne de la fiche.
  Les cases ci-dessus restent à cocher en recette EN LIGNE.
- Les choix du lot (préfixes E- et U-, PTF sous B-, ordre de mission sous
  M-, vigilance exigée si montant ou fin inconnus, documents RH gardés à
  l'anonymisation) ont été validés par Louis le 03/12/2026 : ils vivent
  désormais dans la règle 51 d'`AGENTS.md`.
- [ ] Administration › Organigramme : saisir les coordonnées légales de
      chaque société (raison sociale, forme et capital, SIREN, siège,
      représentant et sa qualité) — tant qu'elles manquent, les contrats
      impriment « [à compléter] »

### Lot 11a — Bibliothèque documentaire et plan de classement (03/12/2026)

Couvert par `tests/services/bibliotheque.test.ts`, `plan-classement` (pur et
service), `documents`, et par `npm run test:ecrans` (contrôle 29). Interrupteur
`BIBLIOTHEQUE_DOCUMENTAIRE` : allumé en recette, ÉTEINT en production — éteint,
un document se range comme avant, dans le dossier du candidat.

- [ ] Recette, en COSMIC FOUNDER : Administration › Plan de classement —
      processus, types, règle ; régler une durée de conservation sur un type
- [ ] ⌘K « Bibliothèque documentaire » (et le lien de l'onglet Qualité) :
      ajouter une procédure en PDF, la codifier, en déposer une V2, la retirer
- [ ] En BM : la bibliothèque se lit, la procédure se télécharge, aucun
      « Conseil de direction », aucun bouton de gestion
- [ ] Déposer un CV puis un contrat sur une fiche : la recherche les retrouve
      par « C-0142 », avec leur chemin `SOCIÉTÉ/GRH/…/C-0142` et la
      conservation (« durée à fixer » ou la date)
- [ ] Générer une PTF : elle naît « Brouillon » ; « Marquer envoyé »
- [ ] Dossier ISO 9001 : la section 7.5 « Maîtrise des informations documentées »
- [ ] Partout : « PTF », « technique et financière » ; plus de « PTC » à l'écran
- **Fait au lot 11b** : un document rattaché à une MISSION, un COMPTE ou un
  COLLABORATEUR sans candidat, et la référence de la fiche (« M-0031 »,
  « E-0012 », « U-0004 », « B-0020 ») dans le chemin.
- **Rangement SharePoint, décidé par Louis le 03/12/2026** : PAS de préfixe —
  la bibliothèque « ENREGISTREMENTS CRM » est déjà dédiée au CRM. La règle
  reste `{societe}/{processus}/{type}/{annee}/{fiche}`, à la racine de la
  bibliothèque (Graph crée les dossiers).
- **Nouveauté** : « La bibliothèque documentaire : les modèles en vigueur de
  chaque société et la recherche des documents rangés, classés par société,
  processus et type, sous la référence de la fiche — jamais un nom. »

### Lot 11c — Les conseils de direction (03/12/2026)

Couvert par `tests/conseils-direction.test.ts`, `documents-mission` et
`indicateurs-qualite`, et par `npm run test:ecrans` (contrôle 28). Pas
d'interrupteur : la réserve vaut dès la mise en production (décisions D1, D2).

- [ ] Recette, en Directeur (ou Founder) : onglet Qualité ouvert, mesures
      lisibles, AUCUN badge « tenu / non tenu » ni « face à vos objectifs »
- [ ] Même compte : Administration n'a plus « Modèles de documents »,
      « Qualité » ni « Dossier ISO 9001 » ; taper leurs adresses donne 404
- [ ] Un BM génère un ordre de mission : l'aperçu ne dit plus « à faire
      valider par un avocat » ; en COSMIC FOUNDER, il le dit
- [ ] Administration › Habilitations : Founder et Directeur n'ont plus
      « Déposer les modèles de documents » ni « Piloter la qualité » (migration)
- **Nouveauté** : « Les conseils de direction (modèles à faire relire,
  objectifs qualité tenus ou non) ne s'affichent plus qu'au COSMIC FOUNDER. »

### Lot « Dossier de compétences » (03/12/2026)

Couvert par `tests/services/dossier-competences.test.ts`. Interrupteur
`DOSSIER_COMPETENCES`, allumé en recette, éteint en production. Vu à l'écran
sur le poste : lien sur la fiche, page de relecture, dossier généré et rangé
dans le dossier du candidat.

- [ ] Administration › Modèles de documents : déposer les deux fichiers de
      `modeles/dossier-competences/` (Mistral, Consulting) ; Consulting
      signale l'absence de rubrique LANGUES
- [ ] Fiche candidat avec CV › « Générer le dossier de compétences » : tout
      le CV est là, entreprises en majuscules, ordre chronologique ; « À
      vérifier » nomme ce qui manque
- [ ] Choisir un besoin positionné : seul l'ordre change
- [ ] Écrire le nom du candidat dans une mission : la génération refuse
- [ ] Générer : « Vectio dossier <intitulé> <trigramme>.docx » dans le
      dossier du candidat ; l'ouvrir dans Word — trigramme en tête, votre
      nom et téléphone en pied de page, barre décorative unique,
      EXPÉRIENCE en page 2 seulement si la page 1 est pleine
- **Nouveauté** : « Le dossier de compétences se prépare depuis le CV de la
  fiche, se relit, puis se génère en Word sous trigramme. »

**Sans IA, le CRM ne fait pas** (dit à l'écran, avec l'alternative,
`CE_QUE_LE_CRM_NE_FAIT_PAS`) : reformuler chaque réalisation verbe en tête,
rédiger le contexte d'une expérience, regrouper par thème ce que le
référentiel ne connaît pas (« Autres »), reprendre le vocabulaire du besoin
(il ne fait que réordonner), estimer un niveau de langue non précisé, écrire
le texte de présentation (un canevas factuel seulement), lire un PDF scanné.

**Points pour Louis** :

- L'exemple Consulting portait le téléphone et l'email d'un BM réel et le
  parcours d'un candidat réel ; le modèle Mistral, un parcours réel et vos
  coordonnées. Les deux modèles livrés ne gardent que la mise en forme :
  chaque texte est remplacé par son rôle, le pied de page par les champs du
  BM, l'auteur du fichier par « VECTIO » (`scripts/modeles/convertir-modeles-dossier.py`).
- Consulting n'a pas de rubrique LANGUES : les langues ne s'y impriment pas.
  L'ajouter au modèle si vous les voulez.
- « PROJETS ACADÉMIQUES » (Consulting) a été retiré : le CRM ne sait pas le
  remplir.
- Le lecteur de CV peut prendre « Développeuse BI | Banque X » pour une
  entreprise mal découpée : le BM corrige dans l'écran avant de générer.

### Lot « Documents de mission » (03/12/2026)

Couvert par `tests/services/documents-mission.test.ts`. Interrupteur
`DOCUMENTS_MISSION`, allumé en recette, éteint en production. Vu à l'écran
sur le poste : dépôt des six modèles, ordre de mission et PTC générés,
téléphone dans Mon profil.

- [ ] Administration › Modèles de documents : déposer les six fichiers de
      `modeles/documents-mission/` (PTC, ordre de mission, suivi × Mistral,
      Consulting) ; chacun affiche ses « points à faire relire »
- [ ] Mon profil : saisir son téléphone professionnel
- [ ] Besoin au Shooté › « Générer la PTC » : la liste « [à compléter] »,
      puis le .docx dans le dossier du candidat, trigramme cité
- [ ] Mission › Corriger : cocher les frais ; « Générer l'ordre de
      mission » : les cases cochées, OM1 puis OM2 ; badge « Généré, non
      signé » ; le D+ réclame toujours l'ordre signé
- [ ] Mission avec points de suivi › « Générer le suivi de mission » :
      cinq blocs, compte rendu « mission » seulement
- [ ] Ouvrir chaque .docx dans Word : mise en page intacte
- **Nouveauté** : « PTC, ordre de mission et suivi se génèrent en Word
  depuis le besoin ou la mission, sur vos modèles versionnés. »

**À faire relire par l'avocat** (signalé, rien n'a été réécrit) :

- Vocabulaire signalé au dépôt : « locaux du client », « poste de travail »,
  « bureau dédié » (PTC § 4.1 et 4.5) ; « règlement intérieur », « en
  concertation avec le client », « et au client », « jours de société fermée
  du client », « Responsable Commercial », « Signature du manager » (ordre
  de mission). Liste dans `VOCABULAIRE_A_RISQUE`, modifiable par commit.
- Aucune section « Livrables » dans les deux PTC.
- Ordres de mission Mistral et Consulting, suivi Mistral : un en-tête de
  première page inactif porte l'ancienne adresse de Meudon, « capital
  XXX € » et un RCS fictif. Invisible tant que l'option « première page
  différente » reste éteinte.
- PTC Consulting : l'en-tête porte la référence « 202501_COM_SCA_001 ».
- PTC : « votre interlocutrice principale » est au féminin quel que soit
  le porteur.
- Suivi Consulting : un nom de consultant et de client réels figuraient dans
  le modèle ; remplacés par des champs à la conversion.
- PTC : « Contexte », « Budget prévisionnel » restent les crochets du
  modèle, à rédiger par le BM.

### Lot « Aide à l'appel » (02/12/2026)

Couvert par `tests/services/aide-appel.test.ts`. Interrupteur `AIDE_APPEL`,
allumé en recette, éteint en production. Plan : `docs/PLAN-AIDE-APPEL.md`.

- [ ] Prospection › Appeler une sélection : « Pour accrocher » à droite ;
      l'opposition du groupe en tête, en rouge, avant tout le reste
- [ ] Un contact opposé : seul « Ne pas appeler », aucune phrase
- [ ] Un client du même code NAF non coché : « un acteur de votre
      secteur » ; coché « référence citable » : son nom
- [ ] Fiche compte client › Informations : la case « Référence citable »,
      modifiable par le porteur, grisée pour un autre ; journal
- [ ] Fiche compte : « Compléter depuis l'Annuaire » propose le code NAF ;
      saisi à la main, il apparaît en badge sous le nom
- [ ] Administration › Aide à l'appel : modifier une phrase, la voir dans
      le mode appel, et au journal
- [ ] Un manager ne voit ni le prénom ni le poste d'un consultant placé
      par une autre équipe : « + 1 mission hors de votre périmètre »
- **Nouveauté** : « Mode appel : « Pour accrocher » rassemble opposition,
  références du secteur, historique et phrases prêtes, sans IA. »

### Lot « Payfit — journal comptable » (02/12/2026)

Couvert par `tests/services/connexion-payfit.test.ts` sur réponses
enregistrées ; jamais vu avec une vraie clé. Interrupteur `CONNEXION_PAYFIT`,
allumé en recette, éteint en production. Clés : EXPLOITATION § 4.8.

- [ ] Sans clé : une synchronisation « Coûts » sans fichier dit « Payfit
      n'est pas configuré » et ne laisse aucune trace
- [ ] Avec la clé : « Coûts » du dernier mois clos — trois salariés
      comparés au coût employeur de leur bulletin, au centime
- [ ] Un export non détaillé par salarié : refus qui le dit, rien d'écrit
- [ ] Une seconde synchronisation n'ajoute rien ; un journal déjà déposé
      pour ce mois est repris, pas doublé
- **Nouveauté** : « Payfit branché : le coût employeur de chaque salarié lu
  dans le journal comptable, sans export à déposer. »

### Lot « Connexions API » — Qonto et Flunter (03/12/2026)

Couvert par les tests sur réponses enregistrées (`tests/services/connexion-qonto.test.ts`,
`tests/services/connexion-flunter.test.ts`), aucun appel réseau ; formes relues
dans les documentations publiques le 03/12/2026. Rien vu avec de vraies clés.
Interrupteurs `CONNEXION_QONTO` et `CONNEXION_FLUNTER`, allumés en recette,
éteints en production. Clés à poser : EXPLOITATION § 4.7.

- [ ] Sans clé : Mes connexions › Flunter dit « Non configuré » ; une
      synchronisation de factures dit « Qonto n'est pas configuré » et ne
      laisse aucune ligne d'échec
- [ ] Avec la clé Qonto : Pilotage › Synchronisations › Factures du mois
      dernier, sans fichier ; montants HT, TVA, TTC comparés à trois factures
      dans Qonto ; une seconde synchronisation n'ajoute rien
- [ ] Une clé Qonto fausse : message « refuse la clé », les factures déjà
      lues restent, datées de la dernière synchronisation réussie
- [ ] Avec la clé Flunter : « 7 derniers jours » — appels consignés à SON
      nom en « Appel sortant », visibles dans le tableau de bord (cold calls),
      un second clic n'ajoute rien, chaque appel écarté a sa raison
- **Nouveauté** : « Qonto et Flunter branchés : factures lues par l'API, et
  vos appels Flunter importés en cold calls d'un clic, sans doublon. »

### Lot « Node 24 » (03/12/2026)

Le code passe en Node 24 (`.nvmrc`, `engines`, les trois workflows,
`NODE|24-lts` dans le Bicep) ; la suite complète est verte en Node 24 sur le
Mac, `unpdf` 2.1.0 y est enfin dans la version qu'il déclare. **Quatre gestes
de Louis, dans l'ordre d'EXPLOITATION § 4.6** :

- [ ] Mac et PC : `fnm install`, `fnm default 24`, npm 11.21.2, `npm ci`
- [ ] Recette : `az webapp config set … --linux-fx-version "NODE|24-lts"`
      AVANT d'envoyer `main`, puis vérifier la recette (connexion, un CV lu)
- [ ] Production : la même commande juste AVANT « Mise en production »
- Pas d'interrupteur (une version de Node ne s'éteint pas) ; pas de
  nouveauté à annoncer : rien ne change à l'écran.

### Lot « Moulinette TJM » (03/12/2026)

Couvert par les tests (`tests/moulinette.test.ts` : les cinq cas de
contrôle de Louis au centime ; `tests/services/moulinette.test.ts` : la
règle 19). Fenêtre et aperçu de fiche vus à l'écran sur la base de démo.
Interrupteur `MOULINETTE_TJM`, allumé en recette, éteint en production.

Deux choix à confirmer par Louis :
- l'Excel écrit « taux de charge 1,5 + structure 0,3 du brut » (× 1,8) ; le
  CRM écrit charges 50 % puis structure 20 % du coût chargé — le même × 1,8.
  Pour retrouver l'Excel, régler les Paramètres financiers ainsi, plus le
  Navigo en « transport par mois » (90,80 €) ;
- formation et prime d'expérience entrent dans le coût SANS charges ni
  structure (ce ne sont pas du brut). Si la prime d'expérience est un
  salaire chargé, il suffit de l'ajouter au brut.

- [ ] Administration › Paramètres financiers : quatre nouveaux champs
      (transport par mois, mois de salaire, objectifs de marge 40 % / 25 %)
- [ ] Administration › Paramètres financiers : UN champ « Jours facturables
      par an », saisi tel quel (décision de Louis du 03/12/2026), à la place
      de « jours ouvrés » et « congés et RTT ». Une version existante garde
      la soustraction d'avant ; l'en-tête de la moulinette dit « N jours
      facturables » sans détail. Migration `jours_facturables_saisis`
      (additive) en recette, puis en production
- [ ] ⌘K, taper « tjm » : « Moulinette TJM » ouvre la fenêtre sans quitter
      la page (une saisie en cours reste là)
- [ ] Menu de gauche, FINANCE › « Moulinette TJM », sous l'Explorateur (décision
      de Louis du 03/12/2026) : visible de tous, y compris d'un Manager qui
      n'a pas l'Explorateur ; ouvre la même fenêtre, sans changer de page ;
      sur téléphone, le tiroir se referme
- [ ] Les cinq cas de contrôle, avec les paramètres de l'Excel
- [ ] Fiche candidat et fiche consultant : carte « Moulinette TJM » (base
      nommée ; « salaire réservé » pour qui ne voit pas les coûts)
- [ ] Fiche besoin › positionnement › R+ : la marge suit le TJM tapé
- **Nouveauté** : « Moulinette TJM : coût, tarif de référence et marge d'un
  consultant, depuis la bulle d'actions (⌘K) et sur chaque fiche. »

### Lot « Blocages d'administration » (03/12/2026)

Couvert par les tests (`tests/services/blocages-administration.test.ts`,
un par blocage) ; rien fait en cliquant. Interrupteur
`BLOCAGES_ADMINISTRATION`, allumé en recette, éteint en production.

- [ ] Fiche mission « à démarrer » ouverte dans deux onglets : D+ dans l'un,
      puis « Annuler » dans l'autre — le refus ouvre « Terminer la mission »
- [ ] Liste des comptes › Attribuer un compte MISTRAL à quelqu'un de
      CONSULTING seulement : « Donner un accès partagé » sur place, le compte
      ne change pas de porteur
- [ ] Mon point hebdo validé, puis corriger : « à demander à X, qui l'a
      validé »
- [ ] Administration › Variables : archiver un poste occupé → « Changer le
      poste de ces personnes » ; Habilitations : archiver une habilitation
      portée → « Leur donner une autre habilitation »
- [ ] Départ du dernier COSMIC FOUNDER → « Nommer un autre COSMIC FOUNDER » ;
      anonymiser un actif → « Organiser son départ »
- [ ] Pilotage › Objectifs, marge réelle « coûts non renseignés » : la note
      s'ouvre sur la liste, chaque ligne mène à la fiche du consultant
- **Nouveauté** : « Blocages : chaque refus d'administration dit désormais
  quoi faire, et ouvre l'écran ou le geste qui le lève. »

### Lot « Index unique du SIREN » (03/12/2026)

Couvert par les tests (`tests/services/siren-unique.test.ts`) ; le refus de
la migration a été éprouvé sur une base de test avec un doublon.

- [ ] **Avant la mise en production** : la requête des doublons de SIREN
      (`RECETTE-CORRECTIONS-TERRAIN-V1.md`, point 10) ne rend rien en
      production — sinon, fusion à la main
- [ ] Recette : créer un compte au SIREN d'un autre — refus qui nomme la
      fiche existante (inchangé : c'est le service qui répond)
- **Pas d'interrupteur** : un index ne s'éteint pas. Pas de nouveauté à
  annoncer : rien ne change à l'écran.

### Lot « Contrôle du contenu des fichiers » — audit I4 (03/12/2026)

Couvert par les tests (`tests/contenu-fichier.test.ts`, dont un vrai PDF
exporté par un navigateur) ; rien fait en cliquant.

- [ ] Déposer un CV PDF et un CV Word ordinaires : acceptés
- [ ] Déposer un .docm renommé en .docx, ou un PDF avec un script : refus
      qui dit quoi faire (« enregistrez-le en PDF… »)
- [ ] Importer un panel .xlsm : accepté (macros permises à l'import)
- **Nouveauté** : « Dépôt de fichiers : les documents à macros, les PDF à
  script et les programmes déguisés sont désormais refusés. »
- **Limite connue.** Un PDF peut cacher ses objets dans un flux compressé :
  seul SharePoint le voit. Un .docx qui incorpore un objet OLE est refusé
  (moyen courant d'y cacher un programme) ; s'il en faut, l'enregistrer en PDF.

### Lot « Export des données d'une personne » — audit I7 (03/12/2026)

Couvert par les tests (`tests/services/export-personne.test.ts`) ; rien fait en cliquant.

- [ ] Fiche candidat (carte RGPD), fiche consultant (en-tête), fiche contact
      (carte « Origine de la donnée »), Administration › Utilisateurs (lien
      sur la ligne) : « Exporter ses données » télécharge un .zip
- [ ] Ouvrir `lisez-moi.html` : lisible sans outil, les documents dans
      `documents/`, le même contenu dans `donnees.json`
- [ ] Administration › Traces d'accès : la ligne « Export » sur la fiche
- [ ] Avec une habilitation sans « voir les salaires » mais avec l'export :
      la rémunération manque, et l'archive le dit en tête
- **Nouveauté** : « Droit d'accès RGPD : “Exporter ses données” sur une fiche
  produit une archive lisible de tout ce que le CRM détient sur la personne. »
- **Choix pris en route.** Pas de PDF : la page HTML s'imprime en PDF depuis
  le navigateur, sans bibliothèque de plus. Pour un collaborateur, les gestes
  faits au titre de son travail (fiches créées, échanges saisis) ne sont pas
  dans l'archive : ce sont des données de l'entreprise, l'archive le dit.

### Lot « Pré-remplissage » (02/12/2026)

Couvert par les tests (lecture des deux exports LinkedIn de forme réelle, FR
et EN, et d'un CV classique ; services) ; rien n'a encore été fait en cliquant.

- [ ] **L'objectif du lot, en recette** : une fiche candidat créée en moins de
      30 secondes, fichier déposé compris — puis la même chose pour un contact
- [ ] « Nouveau candidat » : déposer son propre export LinkedIn, voir les
      champs vides se remplir (pas ceux déjà tapés), la source passer à
      « LinkedIn », le parcours coché, puis la fiche avec son CV et ses
      expériences
- [ ] Déposer un CV Word classique : expériences marquées « à vérifier »
- [ ] « Nouveau contact » : déposer un export, voir l'entreprise rattachée ou
      « Créer le compte prospect » (type, secteur public), puis le compte et le
      contact créés ensemble
- [ ] Déposer deux fois le même profil sur « Nouveau contact » : le refus
      nomme qui suit la fiche
- [ ] Sourcing éclair : un export LinkedIn joint à un candidat qui a déjà un
      CV devient une pièce « Profil LinkedIn »
- **Choix pris en route.** La ville lue après un code postal ne déborde plus
  sur la ligne suivante (défaut du lot 10e trouvé par les tests de ce lot).
  Un téléphone lu sur un contact va en « Mobile » s'il commence par 06 ou 07,
  sinon en « Téléphone fixe ». L'import de contacts ne refuse pas encore un
  profil LinkedIn déjà présent : il garde son propre rapprochement.

### Lot I6 — Conservation et effacement des contacts (26/11/2026)

`npm run test:ecrans` (contrôle 27) vérifie l'écran et la fiche par leur HTML ;
aucun parcours n'a encore été fait en cliquant.

- [ ] Administration › Conservation RGPD, section Contacts : régler la durée,
      prolonger une ligne, prolonger une sélection avec un motif
- [ ] Anonymiser une sélection : la fenêtre (ce qui disparaît, ce qui reste,
      « ne plus jamais les contacter »), puis le bilan
- [ ] Fiche d'un contact : « Anonymiser » (droit à l'effacement) ; après,
      bandeau « Contact anonymisé », pas de « Restaurer »
- [ ] Importer un panel contenant une personne effacée et opposée : ligne
      écartée, compte rendu « personnes opposées » à 1
- [ ] Créer à la main un contact du même nom, dans la même entreprise, qu'une
      personne effacée et opposée : refus « homonyme possible », champ motif
      (administrateur RGPD seulement), fiche créée, motif au journal

### Lot « Intelligence de compte » (25/11/2026)

- [x] Ajouter une expérience « GROUPE MERIDIEN SAS » sur une fiche candidat :
      rattachée d'office à « Groupe Méridien » ; l'interlocuteur cité devient
      un contact du compte (démo, 25/11/2026)
- [x] Onglet Cartographie de Groupe Méridien : filiales, directions déduites
      du poste, rôle réglé d'un clic, nos gens, référence « à demander »
- [x] Créer « Méridien Conseil » : encadré « filiale ou entité distincte »,
      création en entité distincte
- [x] Les 10 comptes à travailler (Base de prospection, Ma journée, filtre
      prospects) ; score expliqué sur la carte ; réglage des poids
- [ ] Consigner une prise de référence avec l'accord du candidat, et la voir
      sur les deux fiches (couvert par les tests de service)
- [ ] « Créer le compte prospect » depuis une expérience dont le nom est
      voisin d'un compte existant : les deux boutons dans la ligne
- [ ] Cocher « marchés publics » puis l'exception sur une fiche compte, et
      voir le compte quitter puis revenir dans le classement
- [x] La vitesse, sur une base jetable à la taille des panels (25/11/2026 :
      550 comptes, 3 700 contacts, 6 000 échanges, 400 signaux, 800
      candidats, 1 500 expériences, 200 missions ; serveur local) :
      classement d'un fondateur sur tout le portefeuille (528 comptes notés)
      **50 à 60 ms**, « prospects seulement » 40 à 45 ms, classement d'un BM
      (~90 comptes) 10 ms, onglet Cartographie 3 à 4 ms, score d'un compte
      3 ms. Le classement enchaîne environ huit allers-retours vers la base :
      chez Supabase, compter quelques dizaines de millisecondes de plus par
      affichage. Aucune optimisation nécessaire ; à revoir au-delà de
      quelques milliers de comptes (les données sont regroupées en mémoire,
      compte par compte)

### Lot 4 — Recrutement

- [x] Tableau de bord, entonnoir, pipeline, fiche candidat, « Mes RT »
- [x] Écran de conservation RGPD : échéances et trois décisions
- [x] Faire passer un candidat de Sourcing à RH+, étape par étape — fait le
      28/10/2026 sur Léa Fontaine. Chaque porte a tenu : le CV pour EC1, l'EC1
      « go » pour EC2, l'EC2 + statut + montant pour la Propal, le contrat
      signé pour RH+. Un passage impossible DÉSACTIVE le bouton et dit ce qui
      manque, au lieu de refuser après coup
- [x] Importer un vrai fichier de candidats par l'assistant — 29/10/2026 :
      7 colonnes sur 7 devinées, 2 créés, 0 ignorée. Les dates du fichier
      arrivent au bon jour (le correctif du lecteur tient aussi ici), et la
      source, la date de collecte et l'absence d'opposition sont posées
- [x] Déposer un CV, puis le relire depuis la fiche — le document se relit
      bien (`%PDF`, bon nom), sous une adresse opaque qui ne révèle ni le nom
      ni un chemin disque
- [x] Anonymiser un candidat échu, et vérifier ce qui reste — 29/10/2026.
      La confirmation nomme la personne, dit « c'est irréversible » et liste
      ce qui part ET ce qui demeure. Vérifié en base : la ligne existe
      toujours, l'identité est vidée, et l'étape, le statut, la source et la
      date de collecte sont gardés pour les statistiques (règle 16)

### Lot 5 — Missions et pilotage

- [x] Tableau de bord, par entité, par agence, entonnoir business
- [x] Fiche mission (marge), liste des consultants (intercontrat)
- [x] Portée MISTRAL / CONSULTING / groupe, sur les positionnements
- [x] Enregistrer un R+ et **voir la mission naître** — fait le 28/10/2026 :
      Awa Diop chez Méridien Tech Services, « à démarrer », TJM 640, agence et
      entité héritées. La règle 18 tient, aucune saisie manuelle
- [x] **Enregistrer le D+** — débloqué et déroulé le 28/10/2026. La cascade
      entière vérifiée : mission « en cours », besoin « gagné », candidat
      « consultant » (son ancienneté n'est PAS réécrite), et les trois alertes
      de fin posées à 90, 60 et 30 jours — la première au 13 sept. 2027, soit
      exactement 90 jours civils avant le 12 déc.
- [x] Un avenant NON SIGNÉ ne déplace pas l'échéance — vérifié le 29/10/2026 :
      « Fin qui fait foi » ne bouge pas et les alertes restent en place, ce qui
      est exactement le but (règle 18)
- [x] **Signer un avenant — porte ouverte le 29/10/2026.**
      `modifierRenouvellement`, `archiverRenouvellement` et
      `restaurerRenouvellement` n'avaient aucun appelant hors des tests : la
      liste des avenants était en lecture seule, donc un avenant enregistré
      « non signé » le restait pour toujours. **Troisième capacité de service
      sans porte trouvée le même jour.** Déroulé en entier sur la mission de
      Nathan Perrin : avenant signé → « Fin qui fait foi » passe du 11 janv.
      2027 au 11 juil. 2027 et les TROIS alertes se redatent (11 avr., 11 mai,
      10 juin 2027) sans se dupliquer ; archivé → tout revient au 11 janv. ;
      restauré → tout repart. Un avenant prenant effet avant le démarrage est
      refusé par une phrase lisible.
- [x] Réattribuer un portefeuille depuis l'organigramme — 29/10/2026 :
      16 fiches transférées d'un coup, puis rendues. CHACUNE est journalisée
      (6 besoins, 6 contacts, 3 comptes, 1 positionnement) : la règle 9 tient
      même sur une opération en masse. Une confirmation nommée est exigée

### Lot 6 — IA, API et Microsoft

> **Rien de tout cela n'est exerçable sur ce poste** : il faut une inscription
> d'application Microsoft (gratuite) et, pour l'IA, une clé Anthropic
> (facturée). Les écrans répondent et annoncent honnêtement leur état.

- [x] Les écrans répondent et disent « aucun service autorisé »
- [ ] Connecter un compte Microsoft — BLOQUÉ : demande une inscription
      d'application Entra ID, qui n'existe pas encore
- [ ] Remonter des échanges Outlook — bloqué par la case ci-dessus
- [ ] Analyser une réunion Teams et accepter une proposition — bloqué par la
      case ci-dessus ET par une clé Anthropic (facturée, règle 13)
- [x] **Appeler l'API avec un jeton, et le serveur MCP** — fait le 29/10/2026,
      et c'était exerçable sur le poste (jetons locaux du `.env`), contrairement
      à ce que l'encadré laissait croire. Les deux portes répondent : 401 sans
      jeton et avec un jeton inconnu, 46 chemins décrits par l'OpenAPI,
      58 outils MCP. Le périmètre tient (6 besoins pour l'ADMIN, 0 pour une
      ingénieure d'affaires qui n'en porte aucun), l'en-tête d'entité change la
      portée (6 → 2 en consulting), les refus gardent leur sens (404, 400, 405,
      et « votre rôle ne permet pas » sur le pilotage financier). Une tâche
      créée par MCP et un compte créé par l'API sont bien en base
- [x] **Deux conventions d'identité locale qui se contredisent** — constaté
      puis corrigé le 29/10/2026. Le navigateur inscrivait `local-<id>` dans
      `entraOid`, le jeton d'API `local-<email>` : chaque alternance entre les
      deux portes réécrivait la colonne ET journalisait un « Compte
      Microsoft : local-… → local-… » que personne n'avait fait. **Sans
      conséquence en ligne** — Entra ID donne le même identifiant aux deux —,
      mais l'historique d'une fiche utilisateur se remplissait de bruit en
      développement. `oidLocal` (`src/lib/principal-client.ts`) est désormais
      le seul endroit qui fabrique cet identifiant. Mesuré avant : une ligne
      par alternance (16 → 17 → 18) ; après : 18 et plus rien ne bouge. Un
      cookie de développement déjà ouvert garde l'ancienne convention jusqu'au
      prochain changement d'utilisateur — il se répare tout seul
- [x] **Créer par l'API imposait un statut et une priorité** — tranché le
      29/10/2026 : valeurs par défaut à la CRÉATION, exigence maintenue à la
      MODIFICATION. Un compte se crée désormais avec son seul nom (`PROSPECT`,
      `CLIENT_FINAL`), un contact avec son prénom et son nom (`A_CONTACTER`,
      `SAISIE_MANUELLE`), un besoin avec son titre et son client (`OUVERT`,
      `NORMALE`), une tâche avec son titre et sa date (`A_FAIRE`, `NORMALE`).
      Vérifié par l'API et par le serveur MCP, dont les outils n'annoncent plus
      que les champs qu'un humain jugerait obligatoires

### Lot 7 — Pilotage financier

- [x] Déposer un export de paie, deux fois, et voir les compteurs
- [x] Une ligne illisible est NOMMÉE, pas comptée en silence
- [x] Tableau de bord, explorateur, écran de rapprochement
- [x] **Confirmer un rapprochement**, et vérifier qu'il vaut pour les mois
      suivants — fait le 28/10/2026 sur ATLAS CONSEIL SAS → Atlas Conseil, le
      cas du nom légal contre le nom commercial. La règle est mémorisée,
      journalisée, et la facture déposée ensuite s'est rattachée toute seule
- [x] Déposer un export de FACTURATION, avec le statut `unpaid` — lu `A_PAYER`
      et non « payé », le piège de la sous-chaîne est bien évité
- [x] Exporter une vue de l'explorateur vers Excel

### Lot 8 — Habilitations et accès

- [x] **Les droits sont devenus une donnée** (29/10/2026) : catalogue de 24
      permissions dans le code, habilitations en base, accès sur invitation.
- [x] **Les deux écrans** — vérifiés à l'écran le 04/11/2026.
      `/administration/habilitations` : composer, dupliquer, modifier,
      archiver, et la liste des porteurs sous chacune.
      `/administration/utilisateurs` : inviter, filtrer par habilitation ou
      par agence (« Sans habilitation » comprise), modifier, désactiver.
      Ce qui a été fait en cliquant, et pas seulement en tests : créer une
      habilitation, la dupliquer, archiver une copie puis la restaurer, se
      voir refuser l'archivage d'une habilitation portée par quatre personnes,
      inviter quelqu'un puis lui donner une habilitation, se voir refuser une
      seconde fiche à la même adresse. **Le cas qui ne se voit qu'à l'écran** :
      sous une habilitation « Gestionnaire des accès » (gérer les
      utilisateurs + voir la prospection, portée équipe), le menu des
      habilitations ne propose QUE celles qu'elle peut attribuer — les huit
      autres sont grisées —, et elle peut tout de même corriger l'intitulé de
      poste de quelqu'un qui porte « Manager ».
- [x] **Le premier fondateur** — livré le 04/11/2026.
      `npm run creer-fondateur` ouvre l'accès d'une base qui n'en a aucun
      (`src/lib/services/premier-acces.ts`), refuse dès qu'un accès fondateur
      fonctionne, et sait rouvrir une fiche enfermée — désactivée, déshabilitée,
      ou dont l'adresse Microsoft a changé. **Vérifié sur une vraie base
      neuve** (`vectio_fondateur`, créée puis migrée puis supprimée), les cinq
      chemins l'un après l'autre : création, relance à l'identique (« Rien à
      faire », aucune écriture), refus du second fondateur, refus d'écrire sans
      `--rouvrir`, réouverture, changement d'adresse. Le journal de la fiche
      porte bien les trois lignes attendues, d'origine « Installation ».
      Procédure d'exploitation : `docs/EXPLOITATION.md`, étape 6 bis et
      section 5 (réécrite — elle parlait encore de cinq rôles et d'une fiche
      créée toute seule à la première connexion).
- [x] **`ADMINISTRATEURS_INITIAUX` était mort** — trouvé le 04/11/2026 en
      écrivant la procédure. L'infrastructure le transmettait encore à
      l'application, et `EXPLOITATION.md` le présentait comme ce qui donne les
      droits d'administrateur : plus aucune ligne de `src/` ne le lisait depuis
      que le lot 8 a supprimé la création automatique. Un réglage qui promet un
      accès qu'il ne donne pas est pire qu'absent : retiré de `infra/`, du
      workflow et du guide.
- [x] **Le mode « voir comme »** — livré le 04/11/2026. Lecture seule,
      bandeau permanent, trace avec motif, écran de preuve
      (`/administration/voir-comme`). **Deux choses ne se voyaient qu'à
      l'écran** : en observant une recruteuse, toute la section Administration
      disparaît de la navigation — le bandeau devient la SEULE sortie, ce qui
      justifie qu'il vive dans le gabarit racine ; et la page 404 l'affiche
      aussi, donc taper une adresse interdite n'enferme pas. Vérifié au
      navigateur de bout en bout : entrée, périmètre effectivement changé
      (0 besoin actif là où le fondateur en voit plusieurs), refus à
      l'enregistrement d'une fiche compte, sortie, et la trace qui affiche
      « Louis Dubarry → Inès Garnier, 1 min » avec son motif. La base de
      démonstration porte cette ligne : c'est ce qui s'est passé.
      **Décision prise sans qu'on la demande** : le motif est OBLIGATOIRE. Une
      trace qui ne dit pas pourquoi ne répond pas à la seule question qu'on
      posera un jour. À dire si vous le préférez facultatif.
- [x] **La section C du lot 8 — qui voit quoi** — livrée le 04/11/2026.
      Vivier commun (`filtreVivier` + `personneVisible`, enfin appelée),
      contacts cloisonnés par périmètre, comptes toujours partagés avec le nom
      de qui les suit, et dédoublonnage qui cherche dans toute la base —
      entreprises (SIREN puis nom normalisé) comme contacts (email), avec un
      message qui dit à qui demander le transfert.
      **Deux défauts que seul l'écran a montrés** : la carte « Interlocuteurs »
      annonçait « 0 contact identifié » juste au-dessus de « ils sont suivis
      par une autre équipe », et les filiales affichaient encore le nombre
      total de leurs contacts — on décrivait ce qu'on refusait de montrer.
      **Et un défaut que seul le raisonnement a trouvé** : cloisonner les
      contacts faisait disparaître l'alerte « opposition au démarchage » de la
      préparation de rendez-vous. Elle se compte désormais sur TOUS les
      contacts du compte (règle 17) — on aurait appelé quelqu'un qui s'y est
      opposé. Vérifié au navigateur : Camille (Manager) voit 5 personnes au
      vivier là où la direction en voit 7, et les deux qui manquent sont en
      mission chez des collègues.
- [ ] **La page 404 est en anglais** — « This page could not be found », celle
      de Next par défaut, vue en vérifiant le mode « voir comme ». Tout le
      reste du CRM est en français : il manque un `not-found.tsx`.
- [ ] **Le README reste à relire de bout en bout après le lot 8.** Les
      passages qui mentaient ont été corrigés le 04/11/2026 — l'accès sur
      invitation, les habilitations à la place des six rôles, la table des
      commandes —, mais le reste du fichier a été écrit avant le lot et parle
      encore de rôles par endroits. Ce n'est pas une relecture à faire au
      milieu d'autre chose : elle demande de vérifier chaque affirmation
      contre le code, comme on l'a fait pour `EXPLOITATION.md`.

### Lot 9a — Connexion, « Mon profil » et listes à choix

- [x] **Une seule liste à choix pour tout le CRM** (04/11/2026). Les 73 listes
      natives des 32 écrans sont remplacées ; `Selecteur` a quitté les
      primitives et un test d'architecture refuse le retour d'un `<select>`.
      Vérifié à l'écran : ouverture au clic et au clavier (Tab, Entrée,
      flèches, Entrée), recherche au-delà de huit options, choix multiple en
      étiquettes sur l'explorateur, options grisées sur l'écran des
      utilisateurs, et le panneau au pouce en 375 px.
- [x] **« Mon profil », en haut à droite de chaque écran** (04/11/2026) :
      habilitation, responsable, agence, entité active — tout ce qui décide de
      ce qu'un écran montre. Page des préférences vérifiée dans les deux sens
      (on règle, puis on revient à « selon mon habilitation »), déconnexion et
      reconnexion faites en cliquant.
- [x] **« Vous êtes » est devenu un outil de développement** (04/11/2026) :
      invisible pour le recruteur, proposé au COSMIC FOUNDER, et contrôlé
      mécaniquement par `npm run test:ecrans`.
- [ ] **L'assistant d'import, écran par écran.** La liste de correspondance des
      colonnes — la seule qui soit GROUPÉE — ne s'affiche qu'une fois un
      fichier déposé : elle n'a été vérifiée qu'en lisant le code et par
      `npm run test:import`. À reprendre avec un vrai fichier.
- [ ] **La barre haute coûte 56 pixels de hauteur sur un écran d'ordinateur.**
      C'est le prix d'un bouton « Mon profil » visible partout, et il se paiera
      à nouveau au lot 9c, qui veut un accueil « sur un seul écran, sans
      défilement ». À regarder ensemble à ce moment-là.

### Lot 9b — Prospection, attribution et ouverture de compte

- [x] **La vue de travail d'une liste de prospection** (05/11/2026). Les sept
      colonnes du lot, dans l'ordre du métier. Les trois gestes déroulés à
      l'écran sur « Décideurs Data — Q4 2026 » : un cold call en un clic sur
      Thomas Girard (passé de « jamais contacté / À contacter » à « vu le
      4 nov. / Contacté », et la ligne a changé de place dans le tri), une
      information écrite en ligne et relue en base, une relance datée qui
      apparaît dans « À faire », assignée à la bonne personne.
- [x] **Les listes ne fuient plus hors du périmètre** (05/11/2026). Le défaut
      le plus sérieux de ce lot, et il datait du lot 8 : l'écran lisait
      `db.liste` en direct. Camille Moreau voyait les six décideurs de la
      liste — nom, poste, email, commentaire du collègue qui les travaille ;
      elle en voit trois, et l'écran annonce les autres. Contrôlé dans les
      deux sens par `npm run test:ecrans`.
- [x] **L'attribution en cascade** (05/11/2026), par les deux portes : la
      fiche compte (Nova Retail confié à Marc Lefèvre — la ligne
      « Propriétaire » suit, le journal dit « Camille Moreau → Marc Lefèvre »)
      et la sélection multiple de la liste (deux comptes et leurs contacts
      confiés à Camille Moreau d'un coup).
- [x] **L'ouverture de compte, annoncée en direct** (05/11/2026). Deux onglets
      ouverts : le D+ d'Awa Diop chez Nova Retail passé dans l'un, et
      « Louis a ouvert le compte : NOVA RETAIL » apparu dans l'autre sans
      qu'on y touche. Le formulaire à moitié rempli de ce second onglet
      (« Raison sociale ») était INTACT après l'annonce — c'est la garantie
      que le lot demandait. L'historique (aujourd'hui le filtre « Ouverts
      récemment » de Comptes & contacts) montre la ligne.
- [ ] **L'annonce à plusieurs personnes RÉELLES, sur deux machines.** Vérifiée
      avec deux onglets du même navigateur, donc une seule session. Rien ne
      laisse penser que ce soit différent — le bus ne connaît pas les
      sessions —, mais ce n'est pas la même chose que de l'avoir vu.
- [ ] **La reconnexion après une vraie coupure.** `ouverturesDepuis` est
      couvert par les tests, et c'est lui qui rejoue ce qui a été manqué ;
      mais la coupure elle-même (Azure ferme un flux inactif au bout de
      230 secondes) ne se reproduit pas en local. À regarder au lot 3b, en
      laissant un onglet ouvert dix minutes.
- [ ] **L'annonce sur un téléphone.** La carte est en bas, pleine largeur sous
      `max-w-md` ; vue seulement sur un écran d'ordinateur.
- [ ] **Un import réel sur un compte devenu client.** Le refus est couvert par
      deux tests (contact créé ET contact recoupé), et l'avertissement nomme
      les comptes écartés ; il n'a pas été vu dans l'assistant d'import avec
      un vrai fichier.

### Lot 9c — Gestion des utilisateurs

- [x] **« Créer comme… »** (05/11/2026). Depuis la ligne de Nour Belkacem :
      Manager, sous Thomas Vidal, agence Paris, pré-remplis — le volet « Plus
      de détails » s'ouvre pour montrer l'agence reprise. La fiche créée a été
      relue en base avec ce rattachement exact.
- [x] **La suppression d'une fiche sans trace** (05/11/2026), refusée d'abord
      sur un nom mal retapé (le message dit quoi taper), puis faite. Elsa
      Fournier, elle, ne se supprime pas : l'écran nomme sa mission close.
- [x] **Un départ réel** (05/11/2026) : Thomas Vidal, repris par Nour
      Belkacem, qui faisait partie de son équipe. Son équipe est passée sous
      Nour, Nour est remontée sous Louis, l'agence Paris lui est revenue, et
      Thomas a quitté la liste des actifs. Puis anonymisé : « Ancien
      utilisateur n°1 », ligne figée. Base rechargée ensuite (`db:seed`).
- [ ] **Un départ vu par le repreneur.** Contrôlé en base et dans la liste
      des utilisateurs ; pas en se connectant comme Nour pour voir arriver
      les comptes dans SES écrans.
- [ ] **L'historique d'une fiche après anonymisation**, lu à l'écran. Couvert
      par un test (`lireJournal` rend « Ancien utilisateur n°1 »), pas
      regardé en bas d'une fiche.

### Lot 9d — Sociétés du groupe et accès partagés

- [x] **Un compte d'une autre société, signalé puis ouvert** (05/11/2026).
      En Camille Moreau (Manager, Mistral), la recherche « atlas » ne montre
      pas la fiche mais la phrase « Compte déjà ouvert chez VECTIO
      CONSULTING, suivi par Sofia Benali — Founder référent : Louis
      Dubarry », et le bouton. Demande envoyée avec un motif ; en Louis, la
      navigation affichait « 1 » et la demande ; accordée en lecture seule ;
      en Camille, la fiche Atlas s'ouvre avec son contact. `test:ecrans`
      (contrôle 10) le refait à chaque livraison.
- [ ] **Une mission partagée vue à l'écran.** Le masque des chiffres est
      couvert par un test (TJM, coût et marge vides, « réservé à sa
      société ») ; la fiche mission n'a pas été ouverte par un accès
      partagé dans le navigateur.
- [ ] **L'administration des sociétés à l'écran** : ajouter une société,
      changer les référents, rattacher une personne à deux sociétés. Le
      service est couvert ; les écrans ont été construits, pas cliqués.
- [ ] **La reprise sur la base du PC**, dont les données diffèrent de celles
      du Mac. La migration applique les mêmes règles ; rien n'a été regardé.

### Lot 10·0 — Correctifs préalables (11/11/2026)

- [x] **La base réelle réparée** : la fiche de Louis, COSMIC FOUNDER rattaché
      à aucune société, a reçu le Groupe par `creer-fondateur` (une ligne au
      journal, origine Installation), après une sauvegarde chiffrée. Les deux
      consultations « voir comme » de la base réelle sont dans le journal, la
      table a disparu. Vérifié en base, pas à l'écran.
- [ ] **Sophie Carisey et Antoine Cerf n'ont aucune société** dans la base
      réelle : ils ne voient aucune affaire. À rattacher depuis
      *Administration → Utilisateurs* — c'est aussi le premier test du lot.
- [ ] **Le pré-remplissage des sociétés à la création**, à l'écran : choisir
      un responsable doit proposer ses sociétés, toucher la liste doit
      l'arrêter. Logique d'écran, sans test automatique.
- [ ] **Le mode « voir comme » à l'écran** : un clic, bandeau, sortie ;
      aucune ligne au journal (07/12/2026). Couvert par les tests du service.
- **Choix pris en route.** « Le COSMIC FOUNDER est au Groupe » se reconnaît
  au VERROU de l'habilitation, jamais à son nom (règle 15), et vaut partout
  où l'on pose la question — périmètre, attribution de comptes, accès
  partagés (`src/lib/rattachement-groupe.ts`). La sortie du mode « voir
  comme » n'écrit plus rien : sa durée n'était qu'une estimation, un
  navigateur refermé ne prévenant personne.

### Lot 10a — Vocabulaire, pipeline et objectifs (12/11/2026)

- [ ] **Saisir un rendez-vous « pris » puis le conclure** depuis la relance
      du lendemain (accueil et « Mes affaires ») : « Réalisé » ouvre le
      compte rendu et la prochaine action, « Annulé » et « Non honoré »
      répondent en un clic. Couvert par les tests du service ; non cliqué.
- [ ] **Positionner un candidat** depuis la fiche d'un besoin : « Envoyer le
      CV » puis « Passer en RT » ; vérifier que le badge du besoin suit
      (Shooté → RT).
- [ ] **Perdre puis rouvrir un besoin** depuis la carte « Pipeline » de sa
      fiche, avec un motif ; vérifier qu'il reprend l'étape de ses
      positionnements.
- [ ] **L'écran « Fixer les objectifs »** (`/pilotage/objectifs`), en Louis
      puis en Thomas : attribuer, lire « réparti · part », l'alerte de part
      négative (visible sur la démo pour Sofia), le passage au trimestre
      pour les ETP, la copie de la période précédente. Sur téléphone aussi.
- [ ] **Le taux d'occupation** sur une fiche mission, puis son effet sur les
      ETP du trimestre.
- [ ] **« Charge et point hebdo »** (`/administration/pilotage`) en COSMIC
      FOUNDER : réglage général et une exception personnelle.
- [ ] **La case « Déjà client avant le CRM »** sur une fiche compte, en
      Founder (modifiable) puis en Manager (lecture seule).
- [ ] **L'explorateur** avec les nouveaux indicateurs (P+, RDV, CV envoyés…)
      par mois et par ingénieur d'affaires.
- **Limite connue.** Le suivi du CA et de la marge rappelle
  `lireChiffresFinanciers` une fois par personne affichée : sur un
  organigramme de quelques dizaines de personnes, l'écran du mois sera
  lent. À revoir au lot 10b si cela se sent.
- **Limite connue.** Dans l'explorateur, les lignes d'une dimension se
  DÉCOUVRENT dans les données financières (missions, factures) : un
  ingénieur d'affaires sans mission n'a pas de ligne, même s'il a des P+.
  Le total, lui, les compte. À revoir si le tableau de bord du lot 10b ne
  suffit pas à les montrer.
- **La base réelle a reçu les migrations du lot 10a** (constaté le
  12/11/2026 dans `_prisma_migrations`). Elle n'avait ni rendez-vous ni
  besoin : la reprise n'y a changé aucune donnée.

### Lot 10b — Ma journée et tableau de bord (12/11/2026)

- [ ] **Ma journée en Camille** (Manager, démo) : bannière « Équilibré »,
      agenda 2 · 2 · 2, « Cold calls … · ta part », D+ d'Inès Morel vendredi —
      cocher puis décocher « Accueil client », et vérifier la ligne dans
      l'historique de la mission. Puis en **Antoine** (Alternant) : « Agenda à
      remplir », prospection en tête ; en **Nour** : « Focus besoins »,
      prospection en pause (seuil personnel à 2 besoins).
- [ ] **« Ma journée » en Louis** (COSMIC FOUNDER) : depuis le lot 10h,
      c'est l'onglet du tableau de bord (`/tableau-de-bord?onglet=journee`),
      contrôlé par `test:ecrans` pour chaque profil.
- [ ] **Les lignes « RDV planifiés » / « RDV effectués »** : survoler une case
      « effectués » pour lire le taux de transformation.
- [ ] **Le tableau de bord en Thomas** (Responsable) : jauges, filtre
      Équipe (« Moi seul », Camille), clic sur une case puis sur une ligne du
      détail ; passer au trimestre pour la jauge ETP.
- [ ] **La mise à jour en direct** : tableau de bord ouvert dans un onglet,
      un cold call consigné dans l'autre — la case change sans recharger.
      Vérifié une fois au réseau (un rendu relancé), pas à l'œil.
- [ ] **Sur téléphone** : la grille défile horizontalement, les jauges
      passent sur deux colonnes. Non regardé.
- **Migration appliquée à la base RÉELLE pendant le développement** : la
  colonne `missions.accueilClientConfirmeLe` (ajout d'une colonne vide, sans
  effet sur les données), parce que le `.env` du Mac pointait sur la base
  réelle. La démo (`vectio_dev`) l'a reçue aussi.
- **Choix pris en route.** Ma journée lit mes affaires de TOUTES mes
  sociétés (le logo ne change rien) : masquer un RT Consulting à qui vend
  pour les deux ferait oublier une relance. « Démarrer mes appels » ouvrait la
  première liste à appeler (remplacé au lot 10c : il ouvre le mode appel) ; « Points
  hebdo » est affiché grisé jusqu'au lot 10f. Les jours fériés ne sont pas
  retirés des jours ouvrés (un jour d'écart par mois au pire). La
  mini-courbe du CA est hebdomadaire (au plus cinq lectures financières), les
  autres sont quotidiennes ; l'ETP n'en a pas.
- **Limite connue.** Le filtre société retire désormais aussi les cold
  calls, P+ et RDV des autres sociétés **dans l'entonnoir et l'explorateur**
  (même service) : un échange sans compte ni contact disparaît d'une vue
  restreinte à une société, il ne reste visible qu'en « Groupe ».
- **À trancher plus tard.** Le taux de transformation des rendez-vous se
  lit au survol et dans le détail d'une case, pas en clair dans la grille ni
  en jauge : une troisième ligne « taux » ou une jauge sur la période
  s'ajoutent sans toucher aux calculs (`tauxDeTransformation`, `rythme.ts`).
- **Limite connue.** Les objectifs ne sont pas fixés par société : filtrer
  une société compare sa seule production à un objectif tous groupes
  confondus.
- **Outil.** `.claude/launch.json` gagne « vectio-crm-demo » : la version
  construite sur la base de démo, port 3100, sans toucher au `.env` ni au
  serveur de développement du port 3000. `npm run test:ecrans` s'y lance
  avec `URL_ECRANS=http://localhost:3100` et `DATABASE_URL` pointé sur
  `vectio_dev`.

### Lot 10c — Prospection, mode appel, fiche compte (12/11/2026)

- [ ] **La base en Camille** (Manager, démo) : filtrer « Data & IA » puis
      « Clients seulement », enregistrer le filtre « partagé avec mes
      sociétés », le rouvrir en **Marc** (Manager) — il n'y voit que ses
      propres contacts. Passer en « Toute la base Vectio » : Méridien Tech
      annonce « + 2 prospects suivis par un collègue », sans un seul nom.
- [ ] **Une session d'appels complète en Camille** : « Démarrer mes appels »
      depuis Ma journée, un « RDV pris » (vérifié une fois le 12/11 sur Inès
      Rousseau : P+ et appel consignés), puis un « Rappeler le… » et un
      « Besoin détecté » ; la relance doit apparaître dans « À faire », le
      besoin sur la fiche du compte, et les compteurs du haut avancer.
- [ ] **La fiche compte et la bulle** : chaque onglet de Méridien Tech, la
      bulle sur la fiche (« Sur Méridien Tech Services »), puis ⌘K « nova ».
      Vérifié à l'écran une fois ; pas sur téléphone.
- **Trois défauts trouvés à l'écran, et corrigés avec un test** : l'accroche
  citait « la partie Ressources humaines » à une recruteuse (seuls les
  métiers techniques se citent désormais) ; en « Toute la base », un compte
  apparaissait deux fois quand on en voyait une partie ; la fiche compte
  proposait d'appeler un contact suivi par une autre équipe.
- **Limites connues.** Pas d'invitation Outlook (le CRM ne lit l'agenda
  qu'en lecture, `Calendars.Read`) : le RDV est créé, l'invitation part de
  Outlook. L'objectif d'appels du jour n'est pas rappelé dans l'en-tête du
  mode appel. Le « CA du mois » vaut 0 € tant que les CRA du mois ne sont pas
  synchronisés. Les raccourcis A / R / B de la maquette ne sont pas branchés
  (une lettre tapée commence une recherche). Le contrôle « personne hors de
  sa cascade » de `test:ecrans` écarte les homonymes d'un collaborateur.
- **Outil.** Le serveur `next dev` du port 3000 tournait avec l'ancien client
  Prisma (lancé avant la migration) et n'a pas pu être arrêté depuis la
  session : à relancer (`npm run dev`) avant de regarder en local. Les
  contrôles d'écran ont tourné sur la version construite, port 3100.

### Lot 10d — RT & besoins en colonnes (13/11/2026)

- [ ] **Un passage complet au glisser en Camille** (Manager, démo) : un CV
      envoyé (Shooté), puis RT, puis R+ avec TJM et date — la mission doit
      naître « À démarrer » —, puis D+ en joignant l'ordre de mission dans
      la fenêtre. Vérifié à l'écran le 13/11 : fenêtres Shooté (refus « pas
      de CV » affiché), RT (glisser réel), Perdu avec motif puis Rouvrir.
      R+ et D+ ne l'ont été que par les tests.
- [ ] **Vente croisée** : en Inès (Recruteur), envoyer un CV sur un besoin
      de Camille ; en Camille, « Ma journée » doit afficher « Sur tes
      besoins ». Couvert par un test, pas regardé à l'écran.
- [ ] **Les probabilités** : en Louis, changer « RT » dans Administration ›
      Charge et point hebdo, et voir changer le pondéré de la colonne RT et
      celui du tableau de bord pilotage.
- **Un défaut trouvé par un test et corrigé** : un CV envoyé puis présenté
  en RT dans la même minute était annoncé au BM comme « RT d'emblée ». Le
  geste se lit désormais au journal, pas aux dates.
- **Choix d'écran.** La fenêtre de passage n'est pas un `<dialog>` modal :
  il rendrait inerte le portail des listes à choix (règle 28), et le motif
  de perte ne se choisirait plus. Le pipeline pondéré des tableaux de bord
  retient désormais le TJM vendu des R+ : son chiffre bouge un peu pour les
  besoins retenus, et c'est voulu.
- **Limites connues.** Un recruteur ou une alternante sans besoin dans son
  périmètre voit l'écran vide, comme l'ancienne liste. Le seuil « sans
  action depuis 5 jours » n'est pas réglable. La recherche de candidat de la
  fenêtre est celle de la fiche du besoin (dix résultats).
- **Outil.** Le port 3000 sert le `next dev` d'une autre session, le 3100 une
  ancienne construction : les contrôles ont tourné sur le port 3200
  (`URL_ECRANS=http://localhost:3200`, configuration « vectio-crm-lot10d »).
  Le contrôle 14 a été rendu rouge en retirant le périmètre, puis remis.

### Lot 10e — Sourcing éclair (13/11/2026)

- [x] Vu à l'écran le 13/11 en Thomas (Responsable), version construite :
      recherche par « +33 6 11 22 33 44 » → Léa Fontaine ; CV fictif glissé →
      champs lus ; refus sans source ; bloc EC1 réduit aux champs manquants ;
      « Échange » → fiche créée, CV rangé, chiffres et « Sourcés récemment »
      à jour ; aperçu de l'email RGPD bloqué faute de contact. Téléphone : la
      colonne de droite débordait, corrigé.
- [ ] **Un vrai envoi de l'email d'information** : renseigner le contact
      RGPD (Administration › Conservation RGPD), ajouter `Mail.Send` dans
      Entra et se reconnecter (EXPLOITATION §2 bis), puis envoyer vers sa
      propre adresse. Couvert par des tests contre un faux Graph seulement.
- [ ] **L'alerte « Information RGPD en retard »** de Ma journée : n'apparaît
      qu'un mois après un sourcing ; couverte par un test, jamais vue.
- [ ] **« Ne rien garder » et « Planifier l'EC »** à l'œil, et un CV Word
      réel (les tests utilisent des CV fabriqués).
- **Limites connues.** Seules les fiches créées par le sourcing éclair ont
  une échéance d'information : le formulaire « Nouveau candidat » et
  l'import n'en posent pas (choix pour ne pas mettre l'historique en alerte —
  à trancher, voir §2). Un `.doc` ou un `.odt` est rangé mais pas lu. Un PDF
  scanné n'est pas reconnu (pas d'OCR, décision du 13/11). Le référentiel de
  compétences vit dans le code : l'enrichir demande une livraison.
- **Outil.** Le port 3000 sert un `next dev` lancé avant la migration (ancien
  client Prisma) : les contrôles d'écran ont tourné sur la version construite,
  port 3100 (`PORT=3100 URL_ECRANS=http://localhost:3100`). Redémarrer
  `npm run dev` avant d'ouvrir l'écran RGPD sur le port 3000.

### Lot 10f — Point hebdo (13/11/2026)

- [x] Vu à l'écran le 13/11 en Thomas (Responsable), version construite :
      point de Camille (S45) ouvert depuis la grille, chiffres égaux aux
      cases, « Valider le point » → « Validé par Thomas Vidal » et l'équipe à
      gauche à jour ; son propre point S46 envoyé un vendredi → « Chiffres
      arrêtés le 13 nov. 2026 à 10:45 », objectif dérivé 1,4 conservé,
      « à valider par Louis Dubarry » ; rappel de Ma journée ; pastilles de
      la grille. Deux défauts corrigés en route : un `null` refusé par le
      schéma de désignation (piège ajouté à AGENTS.md), un objectif dérivé
      (1,9) qui n'entrait pas dans une colonne entière (figé en centièmes).
- [ ] **En Antoine (Alternant) puis en Camille (Manager)** : remplir,
      envoyer, voir la validation arriver ; déclarer une semaine « non
      concernée » pour Antoine, puis rouvrir un point validé avec un motif et
      le lire dans l'historique de la fiche. Couvert par des tests, pas vu.
- [ ] **En Louis** : valider le point d'Antoine « à la place de Camille ».
- [ ] **Sur téléphone** : la colonne de l'équipe passe au-dessus du point.
      Non regardé.
- **Choix pris en route.**
  · Les chiffres du point sont LES 8 LIGNES DE LA GRILLE (RDV planifiés
    compris, la maquette en montrait 7), calculés par le même code.
  · Les chiffres sont lus dans le périmètre de QUI REGARDE, comme la grille,
    puis figés par la personne à l'envoi : si son responsable ne voit pas
    l'une de ses sociétés, il peut voir un chiffre vivant plus bas que le
    chiffre figé. Le figé fait foi.
  · Une semaine « non concernée » ne fige pas de chiffres (rien n'a été
    envoyé) ; un point rouvert garde les chiffres de son premier envoi.
  · Le rappel de Ma journée surveille les quatre dernières semaines ; il
    montre deux lignes puis « et N autres semaines ».
  · La date de désactivation n'est pas une colonne : elle se lit au journal
    (`actif : true → false`). Sans trace (démo, reprise), on prend la
    dernière modification de la fiche.
  · Le jeu de démonstration date l'arrivée de tout le monde d'il y a un an,
    et ses points ne sont pas figés (l'écran le dit : « recalculés à
    l'affichage »).
- **Limite connue.** La visibilité suit la pyramide : quelqu'un SANS
  responsable n'est vu que de lui-même. Dans la démo, Sabine Roussel n'a pas
  de responsable — Louis ne voit donc pas son point. Sur la base réelle, il
  suffit que tout le monde descende du COSMIC FOUNDER dans l'organigramme.
- **Outil.** Comme au lot 10e, le `next dev` du port 3000 tourne avec
  l'ancien client Prisma : contrôles d'écran et vérification sur la version
  construite (`URL_ECRANS=http://localhost:3100`). Redémarrer `npm run dev`
  avant d'ouvrir le point hebdo sur le port 3000.

### Correction — menus flottants rognés (13/11/2026)

- [ ] **Les listes à choix et les menus, à l'œil** : vérifiés par script le
      13/11 (22 listes des écrans Comptes, Contacts, Besoins, Candidats et
      Tableau de bord ouvertes en entier ; listes du bas de « Nouveau
      besoin » ouvertes vers le haut ; « Attribuer » et sa liste en Thomas ;
      bulle, clavier, défilement). Pas regardé sur téléphone ni dans
      Safari.
- **Un défaut trouvé en vérifiant** : le panneau, invisible le temps d'être
  placé, refusait le focus — la recherche d'une liste longue et celle de la
  bulle ne recevaient pas le curseur. Il est désormais transparent, pas
  invisible.

### Lot 3b — Envoi des documents vers SharePoint

- [ ] **L'écran `/administration/documents-sharepoint` contre un vrai
      SharePoint**, sur l'environnement `test` : dépôt des fichiers sur le
      disque de l'application, envoi par lots, contrôle après entièrement
      vert, trois documents ouverts depuis leur fiche. Les contrôles sont
      couverts par des tests, chacun éprouvé dans les deux sens, contre un
      SharePoint simulé ; l'inventaire réel ne l'est que contre un faux
      serveur Graph. À observer aussi : qu'un `.docx` garde sa taille une fois
      dans SharePoint, qui peut réécrire les propriétés d'un fichier Office.

### Transverse

- [x] `/import/[id]` et `/documents/[id]` — vérifiés le 29/10/2026 : le détail
      d'un import montre la correspondance appliquée, et un document se relit
      sous une adresse opaque qui ne révèle ni son nom ni un chemin disque
- [x] **Poser une tâche depuis « À faire »** — ouvert le 29/10/2026.
      `creerTache` existait depuis le lot 2 sans aucun appelant : l'écran du
      matin se lisait et se cochait, mais n'acceptait rien. **Quatrième
      capacité de service sans porte trouvée cette semaine.** Vérifié à
      l'écran : la tâche apparaît sous « À venir », à l'heure demandée
- [x] **Corriger une tâche depuis la liste** — ouvert le 29/10/2026, et par
      une fonction NOUVELLE plutôt qu'en branchant `modifierTache` :
      `corrigerTache` ne touche qu'au titre, à la précision, à l'échéance et à
      la priorité. Vérifié à l'écran sur une tâche rattachée à un contact, un
      compte et un besoin : le titre change, tout le reste est intact, et le
      journal ne porte qu'une ligne — « titre », origine INTERFACE
- [x] **`corrigerTache` est au catalogue** — ajouté le 29/10/2026 :
      `POST /taches/{id}/correction`, outil MCP `corriger_tache`. Il n'exige
      que l'identifiant, et ce qui n'est pas envoyé n'est pas écrit. Vérifié
      par l'API : repousser la seule échéance laisse le titre, la précision,
      la priorité et le rattachement intacts, là où la même charge envoyée à
      `PATCH /taches/{id}` efface le contact et l'assignation — c'est son
      contrat, et c'est désormais un choix et non un piège
- [x] **Une tâche posée par l'API était due à 1 h du matin** — corrigé le
      29/10/2026. Une date SANS heure est désormais complétée à minuit LOCAL,
      par une seule fonction (`versDateLocale`) que partagent l'échéance d'une
      tâche, la date d'un échange, la prochaine action et la date d'un
      entretien — quatre endroits qui relisaient chacun la date à leur façon.
      Vérifié par le serveur MCP : « 2026-11-10 » devient le 10 à 00:00, et
      « 2026-11-10T14:30 » garde son heure. **Les tâches créées avant ce
      correctif gardent leur 01:00** : elles ne sont pas reprises, le jeu de
      démonstration n'en vaut pas une migration
- [x] **Le mobile — postes 1 et 2 faits le 29/10/2026.** La navigation
      gardait ses 240 px fixes sur un écran de 375 : le contenu tenait dans
      **135 px**, le titre s'affichait « À fa… ». Elle devient un tiroir sous
      `lg`, ouvert par une barre haute et refermé dès qu'on change de page ;
      le contenu reprend ses **375 px**. Les cibles passent de 28 à 44 px sur
      pointeur grossier — boutons, champs, menus déroulants, cases à cocher et
      liens de rattachement. Vérifié à 375, 768 et 1 280, rotation comprise :
      au-dessus de `lg`, rien ne change.

      **Poste 3 fait le même jour, et il a coûté moins que les deux à trois
      jours annoncés** : les dix-sept tableaux du CRM passent par UN composant
      partagé (`src/components/ui/tableau.tsx`). Le mécanisme y tient en
      entier, par des sélecteurs de descendance ; un écran qui s'y range
      ajoute `enCartes` et nomme ses colonnes (`libelle` sur `Td`), rien de
      plus. Sous `sm`, l'en-tête disparaît et chaque ligne devient un bloc où
      les valeurs s'empilent, chacune précédée du nom de sa colonne.

      **C'est un choix, pas un défaut** : une cellule sans `libelle` empilée
      n'est qu'une valeur sans nom. Les six listes qu'on consulte en
      déplacement y passent — comptes, contacts, candidats, missions,
      positionnements, consultants. Les écrans d'administration, l'explorateur
      et les tableaux de chiffres gardent le défilement, qui reste honnête
      tant que l'en-tête est visible.

      Reste le prix assumé du poste 2 : dans « À faire », les deux boutons de
      44 px prennent 88 px sur 375, et le titre d'une tâche se coupe à trois
      mots par ligne. Cette liste-là n'est pas un tableau, elle ne passe donc
      pas par le même mécanisme.

      **La question de fond n'est toujours pas tranchée** : à quoi sert le
      téléphone ? Consulter une fiche, cocher une tâche, consigner un échange
      — ce qui est là y suffit. Y travailler la journée entière imposerait le
      poste 3, et l'explorateur comme le rapprochement seraient à repenser.
      `docs/VISION.md` n'en dit toujours rien

### Lot 10h — Navigation et lisibilité (13/11/2026)

- [ ] **Le menu de chaque profil, à l'œil** : contrôlé par `test:ecrans`
      (contrôle 17) pour les six habilitations présentes dans la démo — il
      n'y a pas de Founder dans la base de démonstration ; le Founder n'est
      vérifié que par `tests/plan-du-site.test.ts`.
- [ ] **« Taille du texte : grande »** : mesurée (texte courant 15 → 16,9 px,
      rien sous 12), pas regardée écran par écran.
- [x] **Les écrans denses en 1 440 et 1 280 px** (grille d'activité, RT &
      besoins, classement d'un challenge, point hebdo, explorateur) :
      captures avant / après, plus petit texte mesuré à 12 px sur 37 écrans.
      Les jauges et les tableaux Comptes, Contacts et Candidats ont été
      élargis ou resserrés pour tenir à 1 280 px.
- **Limite connue.** La fiche d'une liste de prospection (grille éditable de
  1 370 px) défile en largeur à 1 280 px — c'était déjà le cas avant le lot.
- **Trouvé en vérifiant.** `/listes/[id]/modifier` n'avait plus aucun lien
  depuis un lot précédent ; le test des points d'accès l'a signalé, un
  bouton « Modifier » est revenu sur la fiche de la liste. Et le contrôle 12
  de `test:ecrans` échouait AVANT le lot (vérifié sur l'ancienne version) :
  le bandeau d'un challenge public nomme qui mène, ce que le contrôle prenait
  pour une fuite de la cascade ; il ignore désormais ce bandeau.

### Lot 11a — Thème clair « Blanc net » et choix du thème (13/11/2026)

- [x] **Contraste AA, mesuré à l'écran** : 50 écrans, 4 combinaisons
      (clair / sombre × Mistral / Consulting), 22 700 textes, zéro sous l'AA
      après correction. Captures avant / après :
      `docs/maquettes/captures/lot11a/`.
- [ ] **Ce que la mesure n'a pas vu** : elle porte sur le HTML envoyé par le
      serveur. Les menus flottants, la bulle d'actions ouverte, ⌘K et les
      fenêtres de confirmation (rendus au clic) n'ont été regardés qu'à
      l'œil, et pas dans les quatre combinaisons.
- [ ] **Un collaborateur rattaché à une seule société** : le logo n'est plus
      un bouton et l'écran prend ses couleurs. Vérifié par un test, pas à
      l'écran (la démo n'a que le Founder sous la main).
- **Trouvé en vérifiant.** Le mot « VECTIO » du logo est un PNG blanc,
  invisible sur le menu blanc : il est devenu un pochoir rempli de la couleur
  du texte. Les étiquettes colorées par l'utilisateur écrivaient leur texte
  dans sa couleur (2,5:1 sur blanc) : elles teintent désormais la bordure et
  le fond, le texte suit la charte. Trois défauts du sombre préexistaient :
  le bouton vert Consulting (2,6:1 sous le blanc), le badge « premium » du RT
  (3,5:1) et la case « objectif atteint » de la grille (3:1).
- **Limite connue.** Sur téléphone, les rangées de boutons de la fiche compte
  dépassent en largeur — c'était déjà le cas avant le lot.

### Lot 11b — Zone de dépôt partagée et démarrage (16/11/2026)

- [x] **Panneau Démarrage** ouvert depuis la fiche mission (Nour, sur la
      candidate d'Inès) et depuis la colonne D+ du tableau des besoins
      (Camille) : le refus nomme exactement ce qui manque. Vu sur la version
      construite.
- [x] **Zone de dépôt** vue sur la création d'un candidat et au sourcing
      éclair.
- [ ] **Un démarrage COMPLET à l'écran**, fichiers glissés compris : le
      navigateur de vérification ne sait pas déposer de fichier. Couvert par
      les tests du service (pièces, Propal, RH+, D+, panne au milieu).
- [ ] **Les cartes de « Ma journée »** — accords à donner, « X démarre chez
      Y, passé par Z » — et le bouton « Démarrer » de la checklist D+ : la
      démo n'a ni conflit ni D+ cette semaine. Couverts par les tests.
- **Trouvé en vérifiant.** Le panneau proposait le contrat pour un candidat
  déjà en RH+, que le service n'exige plus : retiré. Dans la démo, Awa Diop
  est en RT sur le besoin même de sa mission (incohérence du jeu de
  démonstration) : ce n'est pas un conflit, et la règle le traite bien ainsi.
- **Base réelle pas à jour.** `vectio_reelle` n'a pas les tables des lots 10f
  et 10g (points hebdo, challenges) : le relevé « avant / après » n'a pu y
  comparer que l'activité, identique. À migrer avant la mise en service.

---

### Lot « Objectifs : cohérence semaine, mois, année » (16/11/2026)

- [x] Conversion vue et faite sur la démo (aperçu, conflits P+ de Camille et Louis, passé identique), grille mois / année / semaine, saisie « 10 / mois » qui laisse le passé intact, carte « lundi de Pentecôte ». Contrôle 11 bis de `test:ecrans` (les mois retombent sur l'année), vérifié rouge puis vert.
- [ ] La marge réelle avec de vraies factures et paies : la démo n'a pas de quoi la calculer en entier, l'écran dit « coûts non renseignés ».
- Choix techniques : rythme en FRACTION de `BigInt` (aucun arrondi en base) ; la saisie à l'année fixe le total (décision E) ; un rythme est figé avec le calendrier de sa saisie — régler la Pentecôte après coup décale un total annuel d'un jour au plus, l'écran le dit. Défaut corrigé en passant : `seed.ts` et `vider-base.ts` n'effaçaient pas les challenges.

### Lot « Variable » (16/11/2026)

- [x] Vu à l'écran : administration des postes et barèmes (refus d'un montant illisible, saisie gardée), page des règles, coûts saisis sur la fiche consultant, « Mon variable » d'un BM, « Mon équipe », écran de validation. Contrôle 18 de `test:ecrans` (pair refusé par l'adresse, n+1 accepté, règles, administration et fichier de paie fermés), vérifié rouge puis vert.
- [ ] Un mois réellement validé puis exporté, ouvert dans Excel : la démo n'a aucune prime acquise (CRA insuffisants). Les tests de service le couvrent, pas l'écran.
- [ ] Un BUM payé sur la marge, avec un barème saisi et des coûts : aucune valeur n'existe encore, même en démo.
- [ ] La modulation d'intercontrat activée : désactivée partout.
- [ ] Une prime payée devenue non due, reprise puis déduite sur plusieurs mois : couvert par les tests de service, pas encore vu à l'écran (17/11 : signalement, « Reprendre » / « Ne pas reprendre » avec motif).
- Limites connues : le CRM ne connaît pas la fin d'un contrat de travail — l'intercontrat d'un salarié s'arrête seulement si sa dernière mission finit par « Départ du consultant » ou une rupture de période d'essai. Un bonus du 4e trimestre se régularise jusqu'en décembre de l'année suivante (la validation relit l'année du mois et la précédente). La facture sans période de prestation est rattachée au mois précédant son émission.
- Choix techniques : calcul pur dans `src/lib/variable.ts` ; `calculerMargeReelle` extrait de `lireMargeReelle` (un seul calcul) ; trace de consultation par index unique partiel ; verrou du passé dans un module à part (`verrou-variable.ts`) pour éviter une dépendance circulaire. Défaut corrigé en passant : un test du cycle de mission lisait « la dernière » ligne du journal sans tri.

### Lot « Débloquer en un clic » (18/11/2026)

- [x] Vu à l'écran (serveur de développement, base démo) : « Envoyer le CV » sans CV — dépôt dans la fenêtre, puis envoi d'un clic ; R+ sans TJM ni date ; « Revenir au RT » sur un R+ dont la mission existe — « Annuler la mission » ouvre la fiche mission, annulation dépliée et motif encadré, retour automatique sur le besoin dès l'annulation, « Reprendre : revenir au RT » d'un clic, brouillon effacé ; fiche candidat : disponibilité et localisation complétées dans la fenêtre puis passage en EC1, formulaire d'EC mené sans date ni intervieweur pré-remplis ; D+ : « Mener ses entretiens sur sa fiche », EC1 et EC2 enregistrés sur place, retour automatique sur la mission, panneau rouvert avec le montant et la date saisis ; création d'un compte en double — « Ouvrir la fiche existante ». Contrôle 20 de `test:ecrans` (bandeau, zone dépliée, champ désigné, trois retours piégés refusés).
- [ ] Le panneau du D+ rouvert depuis le TABLEAU DES BESOINS et depuis MA JOURNÉE au retour d'un « aller à » : couvert par le code, vu seulement depuis la fiche mission.
- [ ] L'aperçu de l'email RGPD : adresse complétée dans l'aperçu, « Renseigner le contact RGPD » : tests de service, pas encore vu à l'écran.
- [ ] Un contact en double, et un utilisateur sans droit qui lit « À demander à … » : tests de service, pas vus à l'écran.
- [ ] L'interrupteur éteint (comme en production) : couvert par les tests de service ; à voir dans « Contrôles de mise en ligne » de la recette.
- Choix techniques : pas d'IndexedDB (décision de Louis) — un fichier déposé dans une fenêtre de blocage part aussitôt sur sa fiche par le dépôt ordinaire, et le brouillon (`sessionStorage`) ne garde que du texte ; le panneau du D+ garde ses propres pièces, écrites en un geste avec le démarrage (règle 37) — on règle donc les entretiens AVANT d'y déposer des fichiers. Le brouillon se lit par `useSyncExternalStore` pour que la page serveur et celle du navigateur ne se contredisent pas. `enregistrerEntretien` refuse désormais une date à plus d'une heure dans le futur, sur la fiche comme ailleurs.

### Lot « Qualité ISO 9001 » — Q5, dossier ISO 9001 et revue de direction (19/11/2026)

- [x] Vu à l'écran (version construite, base démo, COSMIC FOUNDER) : *Dossier ISO 9001* (période, sections par exigence, liste des pièces hors CRM), export Excel et CSV téléchargés — deux lignes `EXPORT` au journal —, revue de direction. Contrôle 25 de `test:ecrans`, vérifié rouge.
- [ ] L'impression de la revue (« Enregistrer en PDF ») : la règle d'impression est posée (`globals.css`, `data-impression`), le rendu papier n'a pas été vu.
- [ ] Le classeur Excel ouvert dans Excel : seul son type a été vérifié.
- Choix : pas de dépendance PDF — la revue est une page imprimable ; les pièces hors CRM sont une table (`pieces_dossier_iso`), journalisée, archivable.

### Lot « Qualité ISO 9001 » — Q4, indicateurs et objectifs qualité (19/11/2026)

- [x] Vu à l'écran (version construite, base démo, COSMIC FOUNDER) : onglet « Qualité » (trimestre, trimestre précédent, année), objectif de satisfaction fixé à 4,2 dans la grille des objectifs au trimestre, lu « Objectif ≥ 4,2 · non tenu » dans l'onglet. Défaut vu à l'écran et corrigé : un délai « jusqu'au premier CV » NÉGATIF (besoins de démonstration saisis après leur premier CV) — ces besoins sont désormais écartés et nommés. Contrôle 24 de `test:ecrans`, vérifié rouge.
- [ ] Un objectif « plus bas est mieux » (réclamations ouvertes, actions en retard) fixé et lu : tests purs, pas vu à l'écran.
- Choix : les objectifs qualité passent par le moteur de la règle 38 (nature STOCK, ne se répartissent pas, `estIndicateurQualite`) plutôt que par une table à part — un seul écran pour fixer tous les objectifs.

### Lot « Qualité ISO 9001 » — Q3b, bilans, entretiens, formations (19/11/2026)

- [x] Vu à l'écran (version construite, base démo, COSMIC FOUNDER) : liste « Bilans et entretiens », dossier d'une collaboratrice avec le rappel « aucune donnée sensible », date d'entrée confirmée et échéance d'entretien recalculée aussitôt (R3, R8), ouverture d'un bilan, rubrique enregistrée. Contrôle 23 de `test:ecrans` (un pair n'ouvre pas le dossier), vérifié rouge.
- [ ] La double validation, la réouverture, le dépôt du bilan signé d'un consultant, l'entretien de parcours et la formation, l'administration RH (délais, modèle) et la carte « Bilans et entretiens » de Ma journée : tests de service, pas vus à l'écran.
- [ ] À faire relire au conseil RH : les règles R1 à R12, la campagne de bilans (1er décembre – 31 janvier, première en 2026), les durées de conservation.
- Choix : le menu « Mon profil » ne porte pas de lien vers « Mon dossier » (un composant client ne sait pas si `BILANS_RH` est allumé) — on y va par ⌘K ou par la liste ; les pièces RH (bilan signé, compte rendu) ne passent jamais par le dépôt ordinaire et ne se lisent qu'avec le dossier ; le dépôt reste fermé en production tant que SharePoint n'est pas branché (I8), comme toute pièce.

### Lot « Qualité ISO 9001 » — Q3a, évaluation des prestataires (19/11/2026)

- [x] Vu à l'écran (version construite, base démo) : section « Évaluations du prestataire » d'un freelance, formulaire noté sur la grille n° 1, évaluation enregistrée (notes, moyenne, conclusion) ; grille et formulaire de nouvelle version dans *Administration › Qualité*. Contrôle 22 étendu : le commentaire d'une évaluation de fin de mission ne fuit pas — vérifié rouge en cassant le masquage.
- [ ] Publier une nouvelle version de la grille depuis l'écran, et les relances d'évaluation dans Ma journée : tests de service, pas vus à l'écran.
- Choix : la réévaluation est ANNUELLE par constante (`PERIODICITE_EVALUATION_MOIS`), pas un réglage ; la société de portage n'a pas de fiche (Q4 du plan, défaut retenu) ; le contrat qui fait foi est celui proposé au candidat, sinon son souhait déclaré.

### Lot « Qualité ISO 9001 » — Q2, suivi de mission et satisfaction (19/11/2026)

- [x] Vu à l'écran (version construite, base démo, COSMIC FOUNDER) : section « Suivi de la mission » avec ses échéances en retard, saisie d'un point avec le consultant (deux comptes rendus) et échéance recalculée aussitôt ; réponse d'enquête à 2/5, moyenne affichée et réclamation proposée ; historique « Suivi » de la fiche consultant ; *Administration › Qualité*. Contrôle 22 de `test:ecrans` (le client ne fuit pas par l'historique du consultant), vérifié rouge en cassant le masquage.
- [ ] La satisfaction sur la fiche compte et la carte « Suivi des missions » de Ma journée : tests de service, pas vues à l'écran.
- [ ] Un point d'intercontrat saisi depuis la fiche consultant : test de service, pas vu à l'écran.
- Choix : une enquête de fin de mission n'est plus attendue passé un délai après la fin ; décision de Louis du 19/11/2026, ce délai (60 jours par défaut) et une date « Suivi qualité à partir du » sont des RÉGLAGES d'*Administration › Qualité* (ils étaient d'abord une constante, et la date n'existait pas). La date vaut pour toutes les échéances qualité. Le contrôle 22 FABRIQUE sa situation (une mission terminée, notée « fabriquée par npm run test:ecrans ») quand la base de démonstration ne l'a pas.

### Lot « Qualité ISO 9001 » — Q1, registre des réclamations (19/11/2026)

- [x] Vu à l'écran (version construite, base démo, COSMIC FOUNDER) : déclaration interne, fiche R-0001, analyse, action corrective, « marquer faite », vérification d'efficacité, clôture, journal de la réclamation et des actions ; section « Réclamations et non-conformités » sur une fiche mission et formulaire pré-rattaché (« Mission de … chez … ») ; carte « Registre qualité » dans Ma journée. Contrôle 21 de `test:ecrans` (une réclamation se lit comme sa mission).
- [ ] La section sur la fiche compte (onglet Missions) et sur la fiche consultant : couvertes par le code et les tests de service, pas vues à l'écran.
- [ ] Un pilote Manager qui traite sans `QUALITE_TRAITER`, et le responsable d'une action hors du périmètre de la mission : tests de service, pas vus à l'écran.
- [ ] L'interrupteur éteint (comme en production) : tests de service ; à voir dans « Contrôles de mise en ligne » de la recette.
- Choix : le registre se filtre EN MÉMOIRE par la même fonction que la fiche (`refusSurReclamation`), 500 lignes au plus ; les personnes désignées voient toujours la réclamation, même hors périmètre, parce qu'on la leur a confiée.

### Audit avant mise en ligne — corrections (17/11/2026)

- [x] Vu à l'écran (serveur de développement) : écran d'erreur serveur et écran d'erreur du navigateur, chacun avec son identifiant retrouvé dans Administration › Erreurs du serveur (version et personne comprises) ; Traces d'accès filtrées par type, export CSV, et sa propre trace. Version construite : erreurs (fondateur oui, Business Manager 404), réglage « annoncer à tout le groupe ».
- [ ] L'écran de dernier recours (`global-error.tsx`), quand le gabarit lui-même tombe : aucun moyen simple de le provoquer.
- [ ] Sur Azure, à l'étape 7 : que `WEBSITE_AUTH_ENABLED` vaut bien `True` quand Easy Auth est actif — sinon le site refuse de démarrer, ce qui reste sûr ; et la compilation du Bicep (aucun outil Bicep sur le poste, la CI la fait).
- [ ] Une annonce d'ouverture reçue en direct par deux personnes de sociétés différentes : couvert par les tests de service, pas vu à deux écrans.

### Lot 3b — Préparation de la mise en ligne (18/11/2026)

Vu à l'écran, en local (serveur de développement, base démo) :

- [x] *Contrôles de mise en ligne* : chaque ligne dit l'état du poste
      (« Poste de développement », « Sans objet sur le poste ») ; les droits
      Graph annoncés sont les quatre demandés
- [x] « Provoquer l'erreur » : écran « Une erreur est survenue » avec son
      identifiant, retrouvé dans *Erreurs du serveur*
- [x] *Signaler un problème* depuis le menu Mon profil : la page arrive sans
      sa requête (`/candidats?q=…` → `/candidats`), le signalement apparaît
      dans *Problèmes signalés*, « Marquer traité » le retire de la liste
- [x] *Nouveautés* : la bannière apparaît sur le tableau de bord, « J'ai lu »
      la ferme, et elle ne revient pas au rechargement
- [x] La version s'affiche en bas du menu

Ce qui ne peut se voir qu'en ligne (étapes 9 à 12 d'`EXPLOITATION.md` §3) :

Vu en recette, le 25/11/2026 (`EXPLOITATION.md` §3, étape 10 ; journal §9) :

- [x] Easy Auth actif, et le CRM qui refuse de démarrer sans lui
- [x] L'erreur de test retrouvée dans Azure — dans `AppServiceConsoleLogs`,
      pas dans « Échecs » d'Application Insights
- [x] Une alerte de test reçue par e-mail
- [x] « Double authentification » : la revendication `amr` n'arrive PAS
      dans l'en-tête Easy Auth — l'écran dit « À vérifier », et les journaux
      de connexion d'Entra montrent le MFA (paramètres de sécurité par
      défaut). Reste à le constater pour une seconde personne (étape 14)
- [x] La démonstration copiée en recette Supabase : 88 tables, 1 934 lignes
- [x] *Signaler un problème* en ligne : page et version posées par le serveur

Reste à voir en ligne :

- [x] Le premier vrai CV déposé en production arrive dans « CRM VECTIO » → « ENREGISTREMENTS CRM » → `Candidats` → dossier du candidat, et se télécharge depuis la fiche (25/11/2026)
- [ ] La bulle d'actions propose « Signaler un problème » sur chaque page
- [x] La première mise en production sur base VIDE : « rien à sauvegarder », migrations, `/sante` vert (25/11/2026, après le droit CREATE donné à `crm_prod`)
- [x] `initialiser-production` : huit données de départ ✓, fondateur créé, connexion réussie (25/11/2026)
- [ ] `initialiser-production` relancé sur la production : refuse (« déjà 1 utilisateur »)
- [x] Test de restauration (étape 13) : export de secours de la production restauré sur le Mac, 88 tables, 238 lignes (25/11/2026)
- [ ] La deuxième mise en production dépose bien son `pg_dump` dans `stvectiocrmsauvegardes`
- [ ] *Mes échanges* : seuls les rendez-vous remontent, et l'écran le dit

## 1 et 5 · Ce qui est tranché

Rien ici : par construction, une exigence validée vit dans `VISION.md` et une
fonctionnalité livrée dans sa feuille de route. On note seulement, ci-dessous,
les décisions dont le *pourquoi* mérite de survivre.

| Date | Décision | Pourquoi |
|---|---|---|
| 19/11/2026 | **Jusqu'au jour J, les migrations s'appliquent à `vectio_reelle` SANS sauvegarde préalable**, sur simple demande de Louis ou en fin de lot. EXCEPTION TEMPORAIRE, à deux conditions vérifiées à chaque fois : la base ne contient TOUJOURS aucune donnée métier (comptes, contacts, besoins, candidats, missions, échanges, tâches, documents, factures — tous vides), et la migration est ADDITIVE (`tests/migrations-additives.test.ts`, aucun `destructif-assume`). Le relevé du nombre de lignes avant et après et `migrate status` restent faits. **Dès que la production Azure existe, l'exception tombe** : la règle stricte — une sauvegarde récente avant toute migration — s'applique à la PRODUCTION, et la base locale n'est plus la référence. | Décision de Louis. Au 19/11/2026, `vectio_reelle` ne porte que de la configuration : 3 utilisateurs, 7 habilitations, 5 postes, 3 sociétés, 1 agence, les réglages, 3 objectifs, 33 lignes de journal. Une migration additive n'y met rien en danger, et la sauvegarde quotidienne automatique continue de tourner. Exiger une sauvegarde fraîche avant chaque migration ralentissait chaque fin de lot pour protéger une base reconstructible en quelques minutes. |
| 17/11/2026 | **Une ouverture de compte n'est annoncée qu'à sa société et au Groupe** ; « annoncer à tout le groupe » est un réglage, désactivé par défaut | Demande de Louis après l'audit. Le nom d'un nouveau client franchissait la frontière entre sociétés alors que le compte ne s'y lit pas (règle 32). Le direct, le rattrapage et l'historique suivent la même règle, écrite une fois. |
| 17/11/2026 | **Une lecture sensible par l'API laisse une ligne PAR APPEL**, pas une par jeton et par jour | L'audit proposait une ligne par jour ; une ligne par appel dit QUOI a été lu (opération et paramètres), ce qu'on demandera après une fuite. Le volume reste faible : seules 13 opérations sont marquées. Jamais les valeurs rendues. |
| 17/11/2026 | **Le salaire consulté se trace à l'ouverture d'une FICHE, pas dans les listes** | Une ligne par lecteur, fiche et jour (index unique partiel), comme le variable. Une liste de deux cents candidats écrirait deux cents lignes à chaque affichage pour une information déjà couverte par le droit `FINANCE_VOIR_COUTS`. |
| 17/11/2026 | **Les erreurs gardent un identifiant d'utilisateur NU, sans relation** | Une erreur n'est pas une trace laissée par la personne : avec une clé étrangère, elle entrerait dans la liste de la règle 31 et empêcherait de supprimer une invitation faite par erreur. |
| 17/11/2026 | **L'heure se transmet aux services appelés** ; toute autre lecture de l'horloge dans `src/lib/services/` est comptée par un test | Défaut trouvé à 10 h : un rendez-vous jugé « à venir » par le résultat d'appel, puis « réalisé » par le service des échanges, qui relisait l'horloge. 7 transmissions corrigées ; 46 lectures restantes nommées avec leur raison (horodatage d'un geste, chronomètre, point d'entrée). |
| 28/10/2026 | **Azure plutôt qu'OVH** | Easy Auth donne la connexion Entra ID sans une ligne de code d'authentification. OVH n'a pas d'équivalent : il faudrait écrire le flux OpenID Connect, du code critique et non testé. Et sa base managée coûte trois à quatre fois plus cher. La souveraineté reste le seul argument sérieux en face — à rouvrir si un client l'impose par contrat. |
| 28/10/2026 | **Pas d'emplacement de déploiement** pour le retour arrière | Ils exigent le palier Standard ; le projet tourne en Basic à 11,53 €. On reconstruit et on redéploie la version précédente — le geste qu'un humain ferait. |
| 28/10/2026 | **Pas de navigateur piloté** pour les tests d'écran | Les sept défauts du lot 7 étaient tous visibles dans le HTML rendu par le serveur. Aucun ne demandait un clic. |
| 28/10/2026 | **Un besoin est UNIQUE : `nbPostes` ne doit pas exister** | Décision du propriétaire. Deux besoins de développeur, même identiques, sont deux besoins. Cela simplifie tout et fait DISPARAÎTRE le défaut constaté le matin même — fermer le besoin au premier D+ devient le bon comportement, au lieu d'un bug à corriger. Reste à retirer la colonne, le champ du formulaire et sa place dans le pipeline pondéré (`tarif × nbPostes × poids`). |
| 28/10/2026 | **L'ordre de mission se dépose sur la FICHE MISSION** | Et non sur celle du consultant, où le formulaire n'envoyait qu'un `candidatId` : le D+ exige le `missionId`, et l'écran renvoyait donc vers un dépôt qui ne pouvait pas le satisfaire. Deux types seulement y sont proposés — ordre de mission et avenant —, le CV et le contrat restant au dossier de la personne. |
| 28/10/2026 | **Un consultant RESTE un candidat**, pas une table à part | Dix tables désignent un candidat. Les séparer créerait deux lignes pour un même humain — et l'anonymisation RGPD, qui vit à un seul endroit (règle 16), devrait viser les deux. Le besoin réel était ailleurs : un consultant enchaîne DÉJÀ les missions (Awa Diop en a trois), et `onDelete: Restrict` interdit déjà d'effacer une personne qui en porte une. |
| 28/10/2026 | **Pas d'objet « affectation » : on clôt la mission et on en recrée une** | Décision du propriétaire, y compris quand c'est le même projet chez le même client : la facturation s'en trouve plus simple qu'avec une mission qui change de titulaire en cours de route. Conséquence assumée : les CRA, la marge et l'intercontrat restent attachés à la personne qui a réellement travaillé. |
| 28/10/2026 | **On ne change PAS le consultant d'une mission : on annule et on recrée** | Décision revue le soir même, et rien n'était à construire — le flux existe en entier. « Annuler avant démarrage » pose un motif et ROUVRE le besoin ; le positionnement peut alors revenir au RT (il refuse tant que la mission vit, avec le message qui dit quoi faire) ; on présente la bonne personne, et un nouveau R+ fait naître la bonne mission. Une mission déjà démarrée ne s'annule pas : elle se TERMINE avec un motif. |
| 28/10/2026 | **Et on ne SUPPRIME pas, on annule** | La règle 8 l'interdit, et c'est heureux : une mission annulée n'est pas du bruit, c'est la trace qu'un R+ a eu lieu puis été défait. L'effacer fausserait les taux de transformation, qui comptent le R+ à sa date. Le jeu de démonstration illustre déjà le cas — Awa Diop porte une mission annulée avant démarrage. |
| 29/10/2026 | **Corriger un avenant REDATE les alertes de fin** | Seule la création le faisait. Or la signature arrive presque toujours APRÈS la saisie : sans ce recalcul, la fiche affichait la nouvelle échéance pendant que « À faire » réclamait encore la négociation à l'ancienne date. L'archivage et la restauration d'un avenant recalculent de même, dans la même transaction — un retour arrière qui laisserait les relances en avant serait pire que pas de retour arrière du tout. |
| 29/10/2026 | **Une date nue vaut minuit LOCAL, partout** | `new Date("2026-11-10")` est lu à l'heure de Greenwich par la norme, `new Date("2026-11-10T09:00")` en heure locale : la même chaîne, six caractères de moins, et le fuseau change. Les écrans envoient toujours l'heure, si bien que le piège ne se voyait que par l'API. Les champs « jour » (`dateObligatoire`) appliquaient déjà la règle ; les champs « date et heure » l'appliquent désormais aussi. Ils NE deviennent PAS tolérants dans l'autre sens : une heure envoyée à un champ « jour » reste refusée, sinon un démarrage de mission se poserait à 9 h et les calculs en jours civils s'en trouveraient faussés. |
| 29/10/2026 | **Deux opérations sur la même tâche, et c'est voulu** | `PATCH /taches/{id}` remplace la fiche entière ; `POST /taches/{id}/correction` ne touche qu'à ce qu'on lui envoie. Le remplacement reste le bon contrat pour qui envoie tout ce qu'il connaît — un import, une synchronisation. La correction est faite pour qui ne connaît que ce qu'il veut changer : un assistant, ou l'écran. **Dans une correction, absent ne touche à rien, vide efface** : sans cette distinction, on ne pourrait plus retirer une note, et `texteOptionnel` lisait un champ absent comme un champ vidé. Une correction sans aucun champ est refusée plutôt que comptée pour une écriture : rien à corriger n'est pas une correction. |
| 29/10/2026 | **Corriger une tâche n'est PAS la modifier** | `modifierTache` remplace la fiche entière — le bon contrat pour l'API. Mais la liste des tâches s'affiche dans sept écrans, nourris par des requêtes différentes dont aucune ne charge l'identifiant de la personne assignée : un formulaire de correction posé là aurait renvoyé une fiche incomplète, et réparer une faute de frappe aurait détaché la tâche de son contact et de la personne qui doit la faire. `corrigerTache` n'a pas ces champs dans sa charge : le code qui les effacerait n'existe pas. L'alternative — charger l'assignation dans les sept requêtes — faisait dépendre la sûreté de sept écrans qui n'oublient rien. |
| 29/10/2026 | **`uuid` est forcé en 11.1.1 par un `overrides`** | L'alerte Dependabot (GHSA-w5hq-g745-h8pq, modérée) visait `uuid` < 11.1.1, tiré par `exceljs@4.4.0` qui déclare `^8.3.0`. **Nous n'étions pas exposés** : le défaut concerne `v3`/`v5`/`v6` appelés avec un tampon, et exceljs n'appelle que `v4()` sans argument, dans un seul fichier (identifiants de mise en forme conditionnelle). Le correctif proposé par npm était de REVENIR à exceljs 3.4.0 — un changement majeur en arrière pour un défaut qu'on ne touche pas. L'`overrides` corrige la version sans toucher au reste. Raison de le faire malgré tout : une alerte qui crie à chaque poussée et que personne ne traite finit par ne plus se lire — c'est l'argument de la règle 20, appliqué à nous-mêmes. |
| 29/10/2026 | **Une tâche posée depuis « À faire » n'a ni rattachement ni assignation** | Quatre champs : quoi, pour quand, priorité, précision. Une relance qui concerne quelqu'un se programme depuis sa fiche, en consignant l'échange qui la motive — elle naît alors dans la MÊME transaction que cet échange, ce qu'un formulaire séparé ne saurait pas faire. Et une tâche posée ici est la vôtre : c'est le service qui le décide, pas l'écran. Une tâche notée en passant doit coûter moins qu'un pense-bête sur un papier, sans quoi elle finira sur le papier. |
| 29/10/2026 | **Créer accepte le silence, modifier non** | Les valeurs de référentiel ont un défaut à la création, jamais à la modification. Une modification remplace la fiche entière : un défaut y ramènerait un CLIENT à « Prospect » parce que l'appelant a omis une ligne, et le journal consignerait un changement que personne n'a décidé. Mieux vaut un refus lisible qu'une fiche qui recule toute seule. Le type d'une activité, lui, reste exigé : c'est la substance de la ligne, pas un réglage. |
| 29/10/2026 | **Les valeurs par défaut vivent dans `referentiels.ts`** | Elles étaient écrites en clair dans les formulaires et dans le service des activités, et absentes de l'API — trois portes, trois vérités possibles. C'est la règle 14 : une valeur par défaut est un mot du métier autant qu'un libellé. La source d'un contact par défaut est « saisie manuelle » et non « import Excel » : c'est une donnée RGPD (règle 4), et c'est la seule honnête quand personne n'a dit d'où venait la personne. |
| 29/10/2026 | **Le poste passe en Node 22, par un gestionnaire de versions** | Fait le 29/10/2026. Plutôt que de remplacer le Node 24 du système — ce qui aurait exigé les droits d'administrateur et dégradé les autres projets du poste —, `fnm` est installé pour le seul compte de l'utilisateur et sert le 22 dans les terminaux ; il lit le `.nvmrc` d'un dossier pour en servir un autre. Node 24 reste installé. Les six contrôles passent sur le 22 : 890 tests, la construction et les écrans. |
| 29/10/2026 | **Un tableau devient des cartes sur demande, pas par défaut** | Le mécanisme vit dans le seul `tableau.tsx` ; un écran s'y range avec `enCartes` et nomme ses colonnes. Il n'est pas appliqué partout parce qu'une valeur empilée sans le nom de sa colonne ne veut rien dire : les six listes qu'on consulte en déplacement sont converties, l'administration et les tableaux de chiffres gardent le défilement horizontal. Un test vérifie qu'aucun écran ne refabrique la règle chez lui — c'est ainsi que deux listes finiraient par ne plus se ressembler. |
| 29/10/2026 | **L'identifiant local se fabrique à UN endroit** | `oidLocal`, dans `principal-client.ts`. L'adresse e-mail, et non l'identifiant de la fiche : c'est la seule chose que les deux portes connaissent — un jeton déclaré dans `.env` nomme une adresse, pas une ligne de la base. En minuscules, sans quoi « Louis@… » et « louis@… » fabriqueraient deux identités de plus. En ligne, cette fonction n'est jamais appelée : Entra ID donne l'identifiant, et il est le même pour les deux portes — c'est exactement ce que le développement doit imiter. |
| 29/10/2026 | **Les avenants ARCHIVÉS restent affichés sur la fiche mission** | Ils sont tenus à part des actifs, qui seuls entrent dans `finQuiFaitFoi`. Sans cette liste, `restaurerRenouvellement` n'aurait eu aucune porte et un archivage par erreur serait devenu définitif — ce que la règle 8 refuse précisément. |
| 11/11/2026 | **Reprise du lot 10a : rendez-vous et besoins** | Validée ligne à ligne par Louis. Un ancien P+ ou RDV passé devient réalisé (prospect pour un P+, client pour un RDV), à venir devient pris ; sa date de prise, jamais saisie, vaut la plus ancienne de la saisie et du rendez-vous. Un besoin en cours est recalculé (le plus avancé de ses positionnements et missions) ; « Gagné » devient D+ si la mission a démarré, R+ sinon ; « Annulé » garde sa valeur et s'appelle « Abandonné » ; un besoin clos sans motif de liste reçoit « Autre » (son texte devient le commentaire) ou « Non renseigné (reprise) ». Tout est consigné au journal, origine MIGRATION. |
| 11/11/2026 | **« Client » = un D+ ou la case « Déjà client avant le CRM »**, pas le statut saisi | Le statut client est calculé depuis le lot 9b ; mais les vrais clients arriveront par import, sans aucun D+. Plutôt que de faire confiance à un statut que n'importe qui saisit, Louis a voulu une case explicite, réservée aux Founders et journalisée, et sa colonne à l'import. |
| 11/11/2026 | **« Shootés » compte les CV envoyés**, affichés « sur N besoins » | Un objectif « 10 shootés par semaine » mesure de l'activité, comme les cold calls ; trois CV sur un même besoin sont trois envois. Le nombre de besoins distincts dit si l'on arrose ou si l'on cible. |
| 11/11/2026 | **La relance du lendemain se calcule, elle ne se pose pas** | Louis la voulait « automatique ». Une tâche posée le lendemain demanderait un minuteur, interdit par les règles 16 et 20 ; calculée à l'affichage, elle apparaît au même moment, ne laisse aucun doublon et disparaît dès qu'on répond. |
| 12/11/2026 | **Objectifs répartis de haut en bas, part calculée** — remplace les deux niveaux « personnel / équipe » du 11/11 | Louis a retiré sa demande de deux niveaux : deux chiffres saisis séparément finissaient par se contredire. L'objectif de qui a des n-1 porte sur son périmètre, il le répartit, et sa part est le reste — calculé, jamais saisi. L'alerte ne crie que si l'on a attribué plus que reçu. Les 5 objectifs « équipe » de la démo ont été supprimés (journalisés, origine MIGRATION) ; la base réelle n'en avait aucun. |
| 12/11/2026 | **« ETP en mission » mesure la croissance, « Shootés » n'a plus de cible** | Demande de Louis. Un ETP se compte au dernier jour de la période, pour qui porte la mission — comme le D+ —, salariés et freelances, au prorata d'un taux d'occupation ajouté à la mission (vide = plein temps). Salarié ou freelance se lit sur ce qui a été proposé au consultant, à défaut sur sa préférence ; « ouvert aux deux » reste « non précisé ». La croissance nette compte des missions (D+ moins fins), pas des ETP. |
| 12/11/2026 | **Lot 10c : le métier du prospect se calcule, l'accroche n'appelle pas l'IA, une session d'appels n'est pas stockée** | Choix de Louis sur le plan. Un champ « métier » serait resté vide sur les contacts déjà importés ; des mots-clés valent pour toute la base. L'accroche utile parle de missions et de contacts : les envoyer à un modèle contredirait la règle 23. Une session stockée se périmerait et se nettoierait ; une adresse (critères + heure de début) ne demande ni l'un ni l'autre. |
| 12/11/2026 | **Lot 10c : un filtre enregistré n'est ni archivé ni journalisé** | C'est une préférence de travail, comme une liste de prospection : il ne contient aucune donnée, seulement des critères relus avec le périmètre de qui l'ouvre. Son auteur le supprime ; il compte comme une trace au départ d'un utilisateur (règle 31). |
| 13/11/2026 | **Un menu flottant sort de son conteneur par un portail, le conteneur garde son `overflow-hidden`** | Demande de Louis. L'`overflow-hidden` de l'en-tête de page protège son motif de fond, celui des cartes leurs coins arrondis : l'ouvrir aurait réglé une liste et abîmé tous les écrans. Un seul composant (`Flottant`) place tous les panneaux, et sa pile règle le cas que deux positionnements écrits à part auraient fini par traiter différemment — une liste ouverte dans un menu, qui n'est pas un clic « ailleurs ». |
| 13/11/2026 | **Lot 10h : le plan du site est un fichier, et un test garde chaque page atteignable** | Le menu raccourci, des pages ne s'ouvrent plus que par un onglet, une fiche, la bulle ou ⌘K. Écrits chacun dans son composant, ces chemins auraient divergé sans que rien le dise. `src/lib/plan-du-site.ts` les déclare tous ; le test lit le disque, cherche chaque lien dans le fichier cité et compare, habilitation par habilitation, les pages accessibles avant et après le lot. |
| 13/11/2026 | **Lot 10h : un onglet a son adresse, seul l'onglet affiché est calculé, le dernier ouvert ne vaut que sans paramètre** | Demande de Louis. Des onglets en état local auraient cassé le bouton retour et les redirections, et calculer les cinq à chaque ouverture aurait coûté cinq tableaux de bord. Le dernier onglet est une préférence (colonne technique, non journalisée), écrite à l'affichage seulement s'il change. |
| 13/11/2026 | **Lot 10h : FINANCE_SYNCHRONISER donné à qui a FINANCE_RAPPROCHER** | « Synchronisations » et « À rapprocher » deviennent deux tuiles, chacune sous sa permission ; le menu les montrait toutes deux à qui pouvait rapprocher. Décision de Louis : la séparation ne retire aucun accès. La migration l'écrit (journalisé, origine MIGRATION) ; l'habilitation Founder livrée suit. |
| 13/11/2026 | **Lot 10h : l'historique des ouvertures n'est pas cloisonné par la pyramide** | « Ouverts récemment » remplace la page Ouvertures mais relit le même historique, pas la liste des comptes bornée par le périmètre. Depuis le 17/11/2026, il est en revanche borné par SOCIÉTÉ, comme l'annonce (voir plus haut). |
| 13/11/2026 | **Lot 11a : chaque jeton porte ses deux valeurs dans `light-dark()`, `color-scheme` choisit** | Quatre blocs (clair / sombre × deux sociétés) plus une copie du sombre dans une requête média pour « comme mon ordinateur » auraient fait cinq listes à tenir à l'identique. Avec `light-dark()`, le thème se résume à `color-scheme` sur `<html>`, posé par le serveur : pas de clignotement, et « comme mon ordinateur » suit le système sans JavaScript. |
| 13/11/2026 | **Lot 11a : des jetons nommés par leur rôle** (`marque-texte`, `marque-doux`, `sur-marque`, `danger-doux`, `case-atteint`…) à la place de la gamme `marque-50` à `marque-900` | `text-marque-300` voulait dire « texte d'accent » sur fond sombre, et serait devenu illisible sur fond blanc. 236 classes renommées mécaniquement ; un test refuse le retour de la gamme numérotée et de toute couleur écrite en dur. |
| 13/11/2026 | **Lot 11a : la société d'accent est la société de rattachement, et c'est aussi l'entité active** | Demande de Louis pour l'accent ; l'entité active des listes suit, sinon un écran vert afficherait des chiffres Mistral. Le cookie du logo ne compte plus que pour qui peut choisir (Groupe ou plusieurs sociétés) : pour les autres, il n'avait de toute façon rien à montrer. |
| 13/11/2026 | **Lot 11a : le succès du clair est #15783C, pas #15803D** | La valeur de la maquette tombait à 4,42:1 sur son fond doux #E6F4EA, sous l'AA demandé dans la même consigne. L'écart ne se voit pas à l'œil. Même raison pour le texte faible (#5F6E85 au lieu de #66758B, réservé aux titres du menu, sur blanc). |
| 12/11/2026 | **Lot 10c : le menu ne gagne que deux entrées** | Décision de Louis (règle 34, lot 10h) : « Mode appel » et « Base de prospection » dans la section Prospection actuelle ; la refonte du menu attend le 10h. |
| 28/10/2026 | **GitHub comme source de vérité**, développement local sur chaque poste | Règle le risque de perte et allume une intégration continue déjà écrite. Gratuit. |
| 05/11/2026 | **Le Groupe VECTIO ouvre tout, mais ne porte rien** | Les Founders y sont rattachés, agence « VECTIO ». Un compte, un besoin, une mission naissent toujours dans une société — celle qui facture. Choix de Louis. |
| 05/11/2026 | **Un compte se voit dans toute sa société**, pas seulement dans sa pyramide | La décision du lot 8 (voir qui suit une entreprise pour ne pas la démarcher deux fois), bornée à la société. Ses contacts et ses affaires restent dans la pyramide. |
| 05/11/2026 | **Un accès partagé ouvre aussi besoins, missions en cours et consultants — jamais les chiffres** | Demande de Louis. Le TJM vendu, le coût, la marge et le CA restent à la société du compte, et un compte partagé n'entre dans aucun tableau de bord de qui le regarde. La fourchette de TJM d'un BESOIN reste visible : sans elle, on ne sait pas quel candidat proposer. |
| 05/11/2026 | **Reprise des données (lot 9d)** | Founders au Groupe ; les autres dans la société de leur agence ; une Directrice sans agence dans les deux. Un compte prend la société de son porteur, ou de ses affaires si elles sont toutes au même endroit, Mistral sinon. Un porteur d'affaire sur le compte d'une autre société reçoit un accès en écriture, consigné. Choix de Louis. |
| 05/11/2026 | **La liste de staffing reste partagée entre les sociétés** | Choix de Louis. Un consultant en mission dans une autre société y figure, marqué « En mission », avec sa date de libération et qui l'a placé (« placé par X, VECTIO CONSULTING ») — ni client, ni chiffre. C'est la règle 19 : savoir qu'il est pris évite de le proposer deux fois. Sa fiche, elle, reste dans le périmètre de la mission. |
| 05/11/2026 | **Un accès prêté ne se reprête pas** | Seul qui voit le compte par sa propre société peut l'ouvrir. Sinon un accès en lecture passerait de main en main sans que la société du compte le sache. |
| 05/11/2026 | **Au départ d'un utilisateur, une mission CLOSE garde son porteur** | Seules les missions à démarrer ou en cours passent au repreneur, comme les seules tâches « À faire ». Changer le porteur d'une mission terminée ferait passer son chiffre d'affaires à quelqu'un d'autre dans tous les tableaux de bord par ingénieur d'affaires. Elle reste visible de son responsable : un désactivé reste dans la pyramide. |
| 05/11/2026 | **Inviter sans habilitation reste possible**, même dans le formulaire court | Le formulaire du lot 9c place l'habilitation parmi les cinq champs courts, sans la rendre obligatoire : le lot 8 avait tranché qu'on peut inviter d'abord et décider du périmètre ensuite, et un test le garde. |
| 05/11/2026 | **Le départ, la suppression et l'anonymisation d'un utilisateur restent hors de l'API** | Trois gestes qu'on ne défait pas, confirmés en retapant un nom. Derrière un jeton, ils se feraient en une requête, sans personne pour lire ce qu'ils touchent. `tests/architecture.test.ts` le vérifie. |
| 05/11/2026 | **La base réelle du Mac et ses sauvegardes se gardent sans limite de durée** | Décision du propriétaire. Après la mise en ligne, `vectio_reelle`, `.documents-reelle` et les sauvegardes OneDrive restent en l'état jusqu'à ce qu'il en demande explicitement la suppression. Aucune purge automatique — c'est la règle 16 appliquée à la copie. Le RGPD n'est pas oublié : la durée se décide, et c'est lui qui la décide. |
| 05/11/2026 | **De vrais CV se déposent dès maintenant dans la base réelle**, et partiront vers SharePoint le jour J | Décision du propriétaire, pour tester en conditions réelles. La sauvegarde quotidienne les contient et confronte chaque fiche à son fichier ; une restauration les retrouve (vérifié le 05/11/2026, `EXPLOITATION.md` §2 quinquies). Leur envoi vers SharePoint, avec contrôle avant / après, entre dans le jour J (`EXPLOITATION.md` §3, étape 8). |
| 05/11/2026 | **L'envoi des documents vers SharePoint tourne DANS l'application en ligne**, pas depuis le Mac | Décision du propriétaire. SharePoint n'ouvre son site qu'à l'identité managée de l'application (`Sites.Selected`) : l'envoi passe par le code qui servira tous les jours, sans secret ni permission Microsoft de plus. L'autre voie — un jeton délégué depuis le Mac — demandait une permission large (`Sites.ReadWrite.All`) et un mode de connexion qui ne resservirait jamais. Les fichiers sont donc d'abord déposés sur le disque de l'application, puis envoyés depuis un écran d'administration réservé, hors de l'API. |
| 05/11/2026 | **npm est fixé en 11.21.2 sur les deux postes** (`packageManager` et `engines`) | Node 22 livre npm 10, qui ignore `allowScripts` et exécute les scripts d'installation de TOUTES les dépendances : la protection décrite au README n'existait sur aucun des deux postes. npm 11 bloque par défaut et n'exécute que les quatre autorisés. Il réécrit aussi le verrou au même format sur le PC et le Mac — npm 10 retirait les champs `libc` à chaque installation. `fsevents`, propre au Mac, est refusé explicitement : il est livré compilé. L'intégration continue et le déploiement installent la même, lue dans `packageManager` : un seul endroit à changer. |
| 05/11/2026 | **L'export de secours passe par le conteneur Docker** | `docker exec vectio-postgres pg_dump`, identique sur Mac et sous Git Bash : plus de `pg_dump.exe` propre au PC. Même version 17 que la base Azure. L'export sort par la sortie standard, parce que Git Bash réécrirait un chemin de conteneur. Vérifié par un aller-retour export puis restauration sur la base locale. |
| 05/11/2026 | **`minimatch` est forcé en 11 sous le SEUL `typescript-estree`** | L'alerte Dependabot (GHSA-g3hv-75wg-m249, modérée) vise `minimatch` >= 7 et < 11.0.1, tiré par `eslint-config-next@16.3.8` → `typescript-eslint@8.70.0` → `@typescript-eslint/typescript-estree`, qui déclare `^10.2.2`. **Nous n'étions pas exposés** : c'est une dépendance de DÉVELOPPEMENT — rien dans `dependencies`, donc rien de ce qui tourne sur Azure —, et son unique appel (`useProgramFromProjectService`) passe des motifs écrits par nous, jamais une entrée extérieure. L'amont n'a rien corrigé : la dernière `typescript-eslint` (8.72.1) déclare encore `^10.2.2`. Le correctif proposé par npm était de REVENIR à `eslint-config-next@15.5.29` — un changement majeur en arrière alors que le projet tourne sur `next@16.4.3`. L'`overrides` est **scopé** sous `@typescript-eslint/typescript-estree`, et non global comme celui d'`uuid` : `minimatch@3` sert ailleurs (ESLint lui-même, `glob@7`), et faire passer ces appelants-là de 3 à 11 casserait leur API. Même raison de le faire malgré tout que pour `uuid` : une alerte qui crie à chaque poussée et que personne ne traite finit par ne plus se lire — règle 20, appliquée à nous-mêmes. |
| 18/12/2026 | **Dependabot : `vite` mis à jour, `unzipper` laissé tel quel** | Deux alertes ouvertes. **`vite`** (n° 13, GHSA-p4f5-76q4-ffq7, critique) : exécution de code par un serveur de développement EXPOSÉ au réseau ; `vite` ne vient que de `vitest`, qui n'ouvre aucun port (`vitest run`, ni `--ui` ni navigateur), et rien n'est livré. Pas atteignable, mais le correctif est dans la plage de `vitest` : `npm update vite` (8.3.5 → 8.4.4), sans `overrides`. **`unzipper`** (n° 12, GHSA-2756-j7rr-9464, élevée, même faille que la n° 11) : « Zip Slip » dans `Extract` / `Open.Directory`, que rien n'appelle — le CRM lit ses classeurs par JSZip, et seul le lecteur en flux d'exceljs, inutilisé, charge `unzipper` (`Parse`, sans écriture disque). Le correctif 0.12.5 existe désormais, mais hors de la plage d'`exceljs` ; forcé, il casse ce lecteur en flux (essayé). On ne force pas ce qui casse pour un chemin qu'on n'emprunte pas : l'alerte reste ouverte, à rejeter dans GitHub par Louis (« Vulnerable code is not actually used »). |

### Interface instantanée (11/12/2026)

- **Anticiper seulement ce qui est prévisible.** Une valeur saisie sur place,
  une case de liste, « Envoyé » ou « Validé » d'un point hebdo s'affichent
  dès le clic (`useOptimistic`) ; un champ que le serveur NORMALISE (SIRET,
  code NAF) ou met en forme (site web, LinkedIn, date) ne l'est pas
  (`anticiper={false}`, ou `affichage` calculé) : il montre l'indicateur
  « en cours » et attend la réponse, sinon l'écran clignoterait.
- **Le mode appel n'anticipe pas le contact suivant** : c'est le serveur qui
  le choisit (ordre d'appel, réservations). Le résultat choisi s'affiche
  aussitôt, la carte se fige, et la garde d'envoi (`ouvrirEnvoi`) refuse un
  second envoi tant que le premier n'a pas répondu. Constaté dans le
  navigateur : React sérialise déjà les envois d'un même formulaire et la
  redirection démonte la carte, si bien que même sans la garde un double clic
  n'a écrit qu'une fois ; la garde reste, pour qu'un refus suivi d'un second
  envoi en file ne rejoue pas, et pour bloquer S / ↑ / ↓ pendant l'envoi.
- **La barre de navigation n'a pas de minuteur** (règle 20) : son animation
  CSS s'efface d'elle-même si la navigation n'arrive pas. « Réduire les
  animations » la rend fixe.
- **Constaté, non corrigé** : la liste du mode appel émet en développement un
  avertissement React « deux enfants avec la même clé » (un contact présent
  deux fois dans `ListeAppel`). Antérieur à ce lot, sans effet visible
  constaté ; à regarder.

### « Déjà rencontré » (11/12/2026)

- **La liste est juste, l'envoi ne filtre rien** : l'envoi Flunter reste « en
  entier » (décision du 10/12/2026). C'est le P+ qui sort le contact des
  campagnes ; un filtre à l'envoi aurait empêché d'envoyer volontairement
  « Déjà rencontré ».
- **Toutes les listes, quel qu'en soit le propriétaire** : cohérent avec la
  réservation globale (règle 54). Aucun droit sur les listes des autres n'est
  demandé : c'est une conséquence du P+, comme l'attribution d'un compte au D+.
- **Un opposé sort des listes et n'entre dans aucune** : la règle 4 l'interdit
  dans toute liste ; il ne devrait déjà y figurer nulle part.
- **Pas d'écriture par `basculerContactDansListe`** : cette porte exige le
  droit sur chaque liste et refuse un contact réservé ou chez un client, ce
  que le P+ doit ignorer, et elle ouvre sa propre transaction. La fonction vit
  dans le même service (`services/listes.ts`) et journalise de la même façon.

### Prévisionnel en jours facturables (11/12/2026)

- **L'occupation reste en jours ouvrés** : seuls le CA et le coût du prévu et
  du CRA théorique passent en jours facturables. L'occupation prévue rapporte
  des jours à une capacité en jours ouvrés ; la calculer en jours facturables
  ferait plafonner un consultant pleinement staffé à ~88 %.
- **Un seul arrondi par appel** de `joursFacturablesEntre`, la fenêtre d'une
  mission dans une période : les mois s'additionnent en valeur exacte.
- **Avant la première version du paramètre, c'est elle qui vaut**
  (`parametresPourLeMois`), comme pour la marge réelle et le variable. Le
  repli sur les jours ouvrés ne joue donc que si AUCUNE version n'existe.
- `joursPrevusDuMois` (`finance.ts`), que plus rien n'appelle, garde les
  jours ouvrés : non touché.

### Liste depuis la sélection du Mode appel (11/12/2026)

- **Plafond : 20 000, celui de l'export** (demande de Louis), et non les 500
  de l'ajout en masse ni ceux d'un envoi Flunter. Pour le tenir, la porte
  d'entrée d'une liste est lue EN LOT (`refusDEntreeEnMasse` : trois lectures
  par paquet de 2 000, au lieu de trois par contact), les rattachements et le
  journal s'écrivent par paquets, dans une transaction de deux minutes au
  plus. Une liste de plus de 500 contacts s'enverra à Flunter en plusieurs
  fois (règle 25 ; depuis le 14/12/2026, en un seul geste, par lots).
- **Les contacts « affichés » de la sélection sont proposés aussi** (clients,
  réservés vus par un Founder), pour être NOMMÉS parmi les écartés plutôt que
  disparaître en silence. Un opposé n'est pas dans la sélection, donc pas au
  bilan. Un contact SANS TÉLÉPHONE, lui, y est et entre dans la liste (le
  Mode appel le range dans « À enrichir », l'envoi Flunter le nommera) :
  constaté à l'écran, voulu — la liste dit qui correspond, pas qui est
  joignable aujourd'hui.
- **Une liste devient un objet journalisé** (`LISTE`, création seulement) :
  des centaines de contacts naissent d'un clic, qui l'a fait doit se lire.
  Les listes créées autrement ne sont pas journalisées, comme avant.
- **Un instantané, pas une requête vivante** : un contact qui correspond
  après la création n'y entre pas ; pour une sélection vivante, « Enregistrer
  ce filtre ».
- **Aussi depuis Comptes & contacts, onglet Contacts** (le jour même, demande
  de Louis : « c'est là que je voulais »). « Nouvelle liste avec ces
  filtres » prend TOUS les contacts que la vue MONTRE (`idsDesContacts`,
  même clause, périmètre et sociétés que `listerContacts`, règles 17 et 32) —
  recherche, statut, séniorité, source, entreprise, sans téléphone, archives
  si on les affiche. Les filtres de l'adresse sont lus par UNE fonction
  (`filtresContactsDeLAdresse`), que la page et l'export relisent aussi.
- **Depuis Comptes & contacts, ni `selectionnerProspects` ni les blocages du
  Mode appel** (décision de Louis) : un contact chez un CLIENT et un contact
  SUIVI PAR UN COLLÈGUE (règle 54) entrent dans la liste. Seuls l'opposition
  au démarchage (règle 4) et l'archive écartent, NOMMÉS
  (`refusOpposesEtArchives`). C'est une exception voulue à la sortie des
  listes d'un client (règle 29) et à la porte de `basculerContactDansListe` :
  la liste dit qui l'on suit, pas qui l'on appelle — le Mode appel garde ses
  blocages au moment d'appeler, et l'envoi Flunter reste « en entier »
  (règle 25). Le cœur (transaction, journal) est commun aux deux portes ; le
  bouton du Mode appel reste, avec sa porte d'entrée complète.


### Temps de rendu serveur (11/12/2026)

Mesuré sur la version construite, avec une latence simulée de 10 ms par
aller-retour vers la base (Supabase et Azure : deux nuages). Le NOMBRE de
requêtes et leur ENCHAÎNEMENT font le temps d'une page.

- **Le coût partagé était le pool de connexions** : trois connexions
  (`CONNEXIONS_MAX`, réglé pour l'ancienne B1ms d'Azure) faisaient passer
  trois par trois les dizaines de lectures qu'une page lance en parallèle.
  Six depuis ce lot : le connecteur de Supabase en sert quinze par projet,
  deux instances pendant un déploiement plus une migration tiennent. Ma
  journée : 1 129 → 683 ms simulées ; Objectifs : 841 → 498 ms.
- **La porte du proxy lit `habilitationId`** au lieu de la relation : la clé
  étrangère garantit l'existence, un aller-retour de moins sur CHAQUE requête.
  Le gabarit lit les animations avec le reste, plus après.
- **Écarté : `relationJoins` de Prisma** (une requête par `include` au lieu
  d'une par niveau). C'est le levier le plus large, mais il n'est qu'en
  préversion dans Prisma 7.10 et changerait TOUTES les requêtes d'un coup.
  À reconsidérer quand Prisma le livrera.
- **La relecture Flunter ne bloque plus l'affichage** (décision de Louis du
  11/12/2026) : Ma journée et le Mode appel s'affichent avec ce qui est déjà
  importé ; un composant client lance la relecture au montage (action
  serveur attendue jusqu'au bout) et rafraîchit la page si des appels ont été
  lus. Contenu inchangé, seul le moment change. L'attente allait jusqu'à
  2,5 s : probablement l'essentiel des ~2,5 s mesurées en production.
- **Les doublons d'une page se lisent une fois** (`unParRendu`, `cache` de
  React, portée d'un rendu) : Ma journée 255 → 219 requêtes, Objectifs
  191 → 120, Alertes 169 → 125. Restent 48 requêtes `IN (NULL)` sur Ma
  journée, émises par Prisma pour des relations vides : les supprimer
  demanderait de toucher le pilote ou `relationJoins`, écartés.

### Résultat Flunter corrigé après l'import (11/12/2026)

- **Pourquoi** : un appel déjà importé était sauté en entier ; une correction
  faite dans Flunter ensuite (« Ne répond pas » → « Rendez-vous pris ») ne
  remontait jamais, et l'alerte « RDV à confirmer » restait muette.
- **Choix** : on ne réécrit pas l'appel, on le repasse au reflet du miroir
  (`refleterEtatFlunter`), seul endroit qui décide du statut. Le « changé » se
  juge contre le miroir (le résultat brut de Flunter) et contre l'issue de la
  ligne ; seul le DERNIER appel du contact compte, un plus ancien ne dit plus
  rien de son état.
- **Limite assumée** : passé de « Ne répond pas » à « Rendez-vous pris », la
  ligne de l'appel garde « NRP » (règle 25 : « RDV pris » ne pose aucune
  issue). Elle ne réserve donc le contact que 14 jours au lieu de 90
  (règle 54) jusqu'à la confirmation du P+, qui, elle, réserve.

