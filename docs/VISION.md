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
7. **Multi-société** : les données appartiennent au groupe VECTIO ; l'accès
   se règle par l'habilitation, le périmètre et la ou les sociétés de
   chacun (section 3 ter). Chaque compte, contact, besoin, mission et
   facture appartient à une société ; le vivier des disponibles est commun.
8. **Prêt pour l'IA** : toute la logique métier vit dans `src/lib/services/`.
   L'interface, l'API et le serveur MCP appellent les mêmes services, avec les
   mêmes validations et le même journal.
9. **On ne code pas ce qui existe déjà bien.** Les CRA se saisissent dans
   **Payfit**, la facturation se fait dans **Qonto** (demain peut-être
   **Pennylane**, qui ferait compta + facturation). Le CRM ne ressaisit ni
   CRA ni facture : il **lit** ces outils et **pilote** (visualisation,
   rapprochement, alertes). Chaque outil est branché derrière un connecteur
   interchangeable : remplacer Qonto par Pennylane = changer de connecteur,
   pas de tableaux de bord.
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
| **Contact** | Une personne chez un compte. Hiérarchie « reporte à ». Son statut (18/12/2026) : À contacter, Contacté, **Intéressé** (ne se pose plus à la main depuis le 22/12/2026 : doublon de « Contacté » ; une fiche qui le porte le garde), **Rencontré** (un RDV effectué — un RDV planifié laisse le statut tel quel), **Pas le bon interlocuteur** (un intermédiaire : créer le vrai décideur), Ne répond pas, Pas intéressé, Injoignable. « À relancer » est retiré. |
| **Besoin** | Une recherche de profil exprimée par un client (« 2 Data Engineers senior »). Objet central de la vente. |
| **Candidat** | Une personne sourcée par Vectio. Suit le processus de recrutement (Sourcing/Préqual → EC → Propal → RH+). Devient **consultant** à son **RH+** — salarié, freelance ou porté sous contrat signé (corrections terrain V1, 26/11/2026) ; il est alors « à démarrer », « intercontrat » (salarié) ou « sans mission » (payé au TJM) tant qu'il n'a pas de mission démarrée. |
| **Prospect / Client** | Calculé, jamais saisi : un compte devient **client** à son premier D+ et le reste. Avant, c'est un **prospect**. Un client d'avant le CRM, qui n'a aucun D+ saisi ici, se déclare par la case **« Déjà client avant le CRM »** (lot 10a, réservée aux Founders). |
| **Positionnement** | Le lien entre un besoin et un candidat. Commence au **RT**, se conclut en **R+** (retenu) ou refus, puis **D+** au démarrage. |
| **Mission** | Un consultant placé chez un client : TJM vendu, coût journalier, dates, lieu, entité porteuse. Source de la marge. Se corrige après sa création, par son porteur et sa ligne. |
| **Marge** | TJM vendu − coût journalier complet du consultant. Le coût est **saisi** sur la mission, ou **calculé** : salaire et paramètres financiers pour un salarié, TJM d'achat pour un freelance ou un porté. |
| **Paramètres financiers** | Ce qui transforme un salaire en coût journalier : charges patronales, frais de structure, jours facturables par an (saisis), frais par jour travaillé. Versionnés par date d'effet, réglés par les Founders (Administration). |
| **SIRET** | Le numéro de l'établissement **facturé** d'un compte (14 chiffres). Un compte = un SIREN ; une filiale a son SIREN et se rattache par GROUPE. Exigé quand le compte devient client. |
| **Intercontrat** | Consultant salarié sans mission. |
| **CRA** | Compte rendu d'activité : jours travaillés par mission et par mois. Base de la facturation. |
| **Activité** | Une interaction passée (appel, email, RDV). Ne se « termine » pas. |
| **Tâche** | Une action à faire, avec une échéance. |

Chaîne de valeur : **Compte → Besoin → Positionnement → Mission → CRA → Facture.**

## 3 bis. Processus métier et règles de passage

Le jargon ci-dessous est celui du groupe. Les **libellés** sont modifiables à
tout moment (principe 11) ; les **règles de passage** sont appliquées par la
couche de services : l'outil refuse d'avancer si une condition manque, et dit
précisément laquelle.

**Depuis le lot S3 (« Business first », 07/12/2026, règle 63 d'`AGENTS.md`)**,
seules restent bloquantes les conditions que la loi ou le risque imposent :
contrat signé au D+, titre de séjour et autorisation de travail au RH+ et au
D+, « go » du dernier entretien pour la Propal, vigilance d'un sous-traitant,
accord du n+1 en cas de conflit. Le reste laisse passer l'action et devient
une ligne « À compléter » de Ma journée, calculée à l'affichage. Les règles
ci-dessous décrivent toujours ce qui est exigé ; seul le moment où on l'exige
a changé.

### Recrutement (candidat ↔ Vectio)

**Sourcing / Préqual → EC1 → EC2 → EC3 → Propal → RH+**

- **Sourcing / Préqual** : une seule étape. CV identifié et/ou candidat
  appelé, pas encore vu en entretien.
- **EC1, EC2, EC3** : entretiens internes successifs, par niveau de
  validation (ex. EC1 = alternant ou chargé de recrutement, EC2 = Louis).
  Le **nombre de niveaux est un paramètre** (2 aujourd'hui, 3 plus tard).
  **Les entretiens au-delà de l'EC1 sont FACULTATIFS** (corrections terrain
  V1) : on passe d'EC1 (ou d'EC2) directement en Propal. Chaque EC enregistre
  qui l'a mené, un compte-rendu et un avis (go / no go).
- **Propal** : proposition faite au candidat — un statut (salarié, freelance,
  portage) et un montant : un salaire en euros, annuel ou mensuel, ou un TJM.
- **RH+** : contrat signé. **Il fait le consultant**, et le salaire proposé
  devient sa rémunération si elle est vide.

| Pour passer à | Conditions |
|---|---|
| Fiche validée | CV en pièce jointe (une fiche sans CV reste « incomplète ») |
| **EC1** | CV + disponibilité (un délai, ou une date précise) + autorisation de travail + prétention + levier + localisation |
| EC suivant (facultatif) | EC précédent avec avis « go » |
| **Propal** | Dernier EC **mené** « go » (l'EC1 au moins) + statut (salarié / freelance / portage) + montant proposé. **Pas le contrat** : il n'est exigé qu'au RH+. |
| **RH+** | Contrat signé en pièce jointe + copie du titre de séjour si autorisation de travail = titre de séjour |

Précisions sur les champs :
- **Disponibilité** (29/12/2026) : un délai — Immédiate, sous 1 mois, sous
  3 mois, sous 6 mois, au-delà de 6 mois —, et une date précise facultative
  qui prime quand elle est connue. Un délai donne une date indicative (jour
  de la saisie + le délai), toujours dite « ≈ ».
- **Nationalité** (depuis le 18/12/2026, décision de Louis qui revient sur
  « jamais la nationalité » ; en choix depuis le 29/12/2026) : Française, UE
  (hors France) ou Hors UE — « À préciser » pour une ancienne saisie libre
  qu'on n'a pas su ranger, dont le texte reste lisible. Sur la fiche candidat
  et consultant, visible de qui voit la fiche, vidée à l'anonymisation.
- **Autorisation de travail en France** (distincte de la nationalité, qui ne
  la remplit jamais) : *Oui — UE/EEE/Suisse* | *Oui — titre de séjour valide
  jusqu'au JJ/MM/AAAA* | *À vérifier*. Alerte avant l'expiration d'un titre
  pendant une mission. La copie du titre n'est demandée qu'à RH+.
- **Prétention** : salaire brut annuel si salarié, TJM si freelance.
- **Levier** : choix multiples (salaire, projet / technique, humain / équipe,
  télétravail, localisation, évolution, stabilité, autre) + commentaire.
- **Localisation** : ville + mobilité acceptée (rayon, régions, télétravail).
- **Statut recherché** : salarié (CDI), freelance, **portage salarial** (lot
  10e) ou ouvert aux deux. Le portage se paie au TJM : il suit partout les
  règles du freelance (prétention en TJM, contrat sans RH+ au D+, ETP comptés
  avec les freelances).

#### Sourcing éclair (lot 10e)

Un champ — nom, téléphone, email, ou un CV glissé — et le CRM dit tout de
suite si la personne est connue dans **tout le vivier du groupe** (accents,
majuscules et formats de téléphone ne comptent pas). Écran
`/candidats/sourcing`, ouvert depuis l'onglet Recrutement du tableau de bord,
la page Candidats (liste ou colonnes), la bulle d'actions et ⌘K ; pas
d'entrée de menu.

- **Déjà connu** : bandeau avec l'historique (échanges, EC, RT visibles —
  ceux hors périmètre sont comptés), l'étape et l'EC à planifier. « Noter un
  échange » et « Planifier l'EC » (une tâche datée, pas un EC) sont
  **désactivés si la personne s'est opposée au démarchage**. Un CV glissé
  pour une personne connue rejoint son dossier ; ses compétences détectées
  **s'ajoutent** à celles de la fiche, sans jamais les réécrire.
- **Inconnu** : le CV est lu **sur place**, sans service d'IA (texte et
  coordonnées, compétences par correspondance avec le référentiel) ; un PDF
  scanné s'annonce « CV scanné, champs à saisir ». Trois issues :
  - **Échange (appel / SMS)** : la fiche naît au statut Sourcing / Préqual,
    avec son échange et son CV ;
  - **Entretien** : seuls les champs manquants de l'entrée en EC1 se
    déplient ; la fiche naît, passe en EC1 par la règle ordinaire et l'EC1 est
    enregistré, en une fois ;
  - **Pas de réponse : ne rien garder** : rien n'est enregistré — le CV n'a
    été lu qu'en mémoire.
- Seuls les candidats avec un échange réel sont enregistrés ; la **source est
  obligatoire** ; tout est au journal (qui, quand, quoi).
- **Information RGPD (article 14)** : un candidat sourcé doit être informé
  dans le mois. L'email part **de la boîte de qui clique, après un aperçu**
  (destinataire, texte), jamais tout seul. Sans envoi au bout d'un mois, la
  fiche passe en alerte et l'alerte remonte dans *Ma journée* de la personne
  qui suit le candidat. Le modèle (source, finalité, durée, droits, contact)
  se règle dans *Administration → Conservation RGPD*, permission « gérer le
  RGPD ». Seules les fiches créées par le sourcing éclair ont une échéance.

### Business (compte ↔ Vectio)

**Cold call → P+ → RDV → RT → R+ → D+**

- **Cold call** : appel de prospection.
- **P+** : rendez-vous **PRIS** (au téléphone, par email…), chez un prospect
  comme chez un client (lot 10a).
- **RDV** : rendez-vous **RÉALISÉ** — il a eu lieu. Un P+ devient RDV quand il
  a eu lieu, ou passe « annulé » / « non honoré » : il reste alors un P+
  (le rendez-vous a bien été obtenu), jamais un RDV.
- **Étiquette prospect / client** : chaque rendez-vous la porte, posée
  automatiquement et **figée au moment où il est pris** — « client » si le
  compte a déjà eu un D+ ou est déclaré client avant le CRM, « prospect »
  sinon. Elle ne change pas si le compte devient client ensuite. Les
  indicateurs donnent le total et le détail (« P+ : 5, dont 3 prospects »),
  et un objectif peut porter sur le total ou sur les prospects seulement.
  *Ceci remplace, depuis le 12/11/2026, l'ancienne règle « P+ si prospect,
  RDV si client ».*
- **La relance du lendemain** : un rendez-vous encore « pris » dont le jour
  est passé apparaît dans la journée de son auteur — « Ton RDV avec X
  a-t-il eu lieu ? » — avec trois réponses : réalisé (compte rendu et
  prochaine action), annulé, non honoré. Elle se **calcule** à l'affichage :
  aucune tâche n'est posée par un minuteur.
- **RT** : présentation d'un candidat ou consultant sur un besoin.
- **R+** : le client retient le consultant.
- **D+** : démarrage effectif du consultant en mission.

| Étape | Rattachée à | Conditions |
|---|---|---|
| Cold call | Contact | Aucune (saisie en 2 clics) |
| P+ (rendez-vous pris) | Contact + compte | Une date — rien d'autre : on vient de l'obtenir |
| RDV (rendez-vous réalisé) | Contact + compte | Compte-rendu (même court) + prochaine action datée |
| **RT** | Besoin + candidat | Besoin existant + candidat avec CV et fiche validée |
| **R+** | Besoin + candidat | TJM vendu + date de démarrage prévue |
| **D+** | Mission | Ordre de mission en pièce jointe + candidat en **RH+** (ou contrat freelance signé) + candidat en process (ou déjà consultant) + accord si engagé ailleurs + **EC1 « go »** pour un freelance (traçabilité de la sélection) + **SIRET du client** au premier D+ d'un compte. La **PTF** (proposition technique et financière, valeur stockée `PTC`) est facultative, avec un rappel. |

Règle de jonction : **pas de D+ sans RH+.** Le premier D+ d'un compte le fait
passer client ; le **RH+** d'un candidat en fait un consultant.

**Le démarrage se fait en un geste, par qui porte la mission** (lot 11b). Le
panneau « Démarrage » — ouvert depuis la fiche mission, la checklist D+ de
« Ma journée » ou la colonne D+ du tableau des besoins — enchaîne, si besoin,
Propal, RH+ et D+, et reçoit le contrat signé, l'ordre de mission et, si
l'autorisation de travail le demande, la copie du titre de séjour.

- **Le droit vient de porter la mission** (et de la permission de placement),
  même quand le candidat est suivi par un autre BM. Hors de ce panneau, faire
  avancer un candidat reste réservé à son périmètre.
- **Aucun entretien n'est sauté** : la Propal exige le « go » au dernier EC.
  Un freelance ou un portage démarre sur son contrat signé, sans RH+.
- **L'opposition au démarchage ne bloque pas** : le candidat a signé.
- **Le démarrage ne change jamais qui suit le candidat** : sourcing et RH+
  restent crédités à ce BM, le R+ à qui porte le positionnement, le D+ au
  porteur de la mission.
- **Un accord n'est demandé qu'en cas de conflit** : un RT actif sur un AUTRE
  besoin, ou une AUTRE mission à démarrer ou en cours. Un simple CV envoyé
  ailleurs n'en est pas un. Le D+ attend alors l'accord du BM qui suit le
  candidat ou de toute personne au-dessus de lui (le suivant actif s'il est
  désactivé ; la direction s'il n'y a personne). La demande s'affiche d'abord
  dans « Ma journée » de ce BM, puis aussi chez son n+1 après deux jours
  ouvrés sans décision ; toute la ligne peut décider depuis la fiche du
  candidat. Un refus exige un motif. Qui peut accorder lui-même confirme d'une
  case, et l'accord est enregistré à son nom. Un accord vaut pour la mission,
  même si un nouveau conflit apparaît ensuite.
- Le BM qui suit le candidat est **prévenu** dans « Ma journée » pendant sept
  jours : « X démarre chez Y, passé par Z ».

**Le premier D+ d'un compte l'OUVRE** (lot 9b), et cela va plus loin que son
statut. Dans le même geste :

- le compte est **attribué** à la personne qui a fait ce D+ — un compte client
  attribué est un compte ouvert à travailler, et celui qui l'a ouvert est
  celui qui le connaît ;
- le compte et **tous** ses contacts quittent les listes de prospection, et ne
  peuvent plus y être ajoutés — ni à la main, ni par import. On ne démarche
  plus un client à froid ;
- l'ouverture est **annoncée** à tous ceux qui sont connectés (« Louis a
  ouvert le compte : NOVA RETAIL »), puis conservée dans un historique
  consultable.

Une ouverture ne se rejoue pas : un second D+ chez le même client ne change
rien à tout cela, et le compte reste à qui l'a ouvert.

### Pipeline d'un besoin (lot 10a)

**Besoin ouvert → Shooté → RT → R+ → D+**, plus **Perdu** et **Abandonné**.

- **Besoin ouvert** : exprimé, aucun CV n'est encore parti.
- **Shooté** : au moins un CV envoyé au client (un positionnement « CV
  envoyé », ou directement en RT).
- **RT**, **R+**, **D+** : comme ci-dessus.
- Ces cinq étapes **se calculent** d'après les positionnements et les
  missions — la plus avancée l'emporte. On ne les choisit pas.
- **Perdu** et **Abandonné** se décident à la main, **avec un motif
  obligatoire** pris dans une liste, à toute étape avant le D+. Un besoin clos
  se rouvre : il reprend l'étape que ses positionnements lui donnent.
- Les règles de passage ci-dessus restent : TJM et date au R+, ordre de
  mission et RH+ (ou contrat freelance) au D+.

**L'écran « RT & besoins » (lot 10d)** montre ce pipeline en six colonnes —
Besoin ouvert, Shooté, RT, R+, Démarré (D+), Perdu / abandonné. Comme les
étapes se calculent, **glisser une carte ne change pas son statut** : cela
ouvre le geste qui fait avancer l'affaire, avec ses conditions — choisir le
candidat dont le CV part (Shooté) ou qui est présenté (RT), le candidat
retenu avec TJM vendu et date prévue (R+), la mission qui démarre avec
ordre de mission et RH+ ou contrat (D+), le motif (Perdu / Abandonné).
Annuler remet la carte à sa place. Les boutons → et × font la même chose au
clavier ou au doigt. Un besoin ne saute pas d'étape qu'il faudrait deux
gestes pour franchir ; un besoin clos se rouvre. **Le retour arrière** (bouton
← ou glisser, décision de Louis du 17/12/2026) corrige une erreur, d'une
colonne à la fois : R+ → RT annule d'abord la mission « à démarrer » avec son
motif (« Erreur de saisie » pour un mauvais clic), puis ramène le candidat
en RT ; RT → Shooté ramène le candidat au
simple CV envoyé. Les dates du RT et du R+ restent dans l'historique. **Un D+
verrouille le retour arrière** : une mission démarrée ne se défait pas en
glissant.

- Chaque besoin a une **référence** (« B-0041 »), attribuée par la base.
- **Montant mensuel** d'une colonne = tarif × 20 jours ; le tarif est le
  **TJM vendu** d'un R+ quand il existe, sinon le TJM haut (un besoin sans
  TJM est annoncé « sans TJM », jamais compté zéro en silence). **Montant
  pondéré** = mensuel × probabilité de l'étape : 10 / 25 / 50 / 90 % par
  défaut, **réglables par le COSMIC FOUNDER** ; D+ compte 100 %, Perdu 0 %.
  Le pipeline pondéré des tableaux de bord lit les mêmes tarif et
  probabilités.
- **À réveiller** : un besoin du pipeline sans action depuis **5 jours**
  (échange, CV, RT, R+ ou création) ou **sans prochaine action** (aucune
  tâche ouverte, aucun rendez-vous à venir).
- Les colonnes D+ et Perdu ne gardent que les **30 derniers jours** ; les
  plus anciens restent à un clic.
- **Vente croisée** : quand quelqu'un d'autre que le BM d'un besoin envoie un
  CV ou fait un RT dessus, « Ma journée » du BM le dit pendant sept jours
  (« Antoine a envoyé le CV de Julie Martin sur ton besoin B-0041 »), et la
  carte nomme qui a positionné. Rien n'est stocké : c'est le journal qui le
  dit.

Les **besoins** et les **CV envoyés** se comptent comme indicateurs par
personne ; un CV envoyé s'affiche avec le nombre de besoins distincts
(« 7 CV sur 4 besoins »).

### Objectifs répartis en cascade (lot 10a, corrigé le 12/11/2026)

- Par personne, par période, par indicateur : cold calls, P+, RDV réalisés,
  besoins, RT, R+, D+ (à la semaine ou au mois), CA et marge (au mois), et
  **ETP en mission** (au mois, au trimestre ou à l'année). Les CV envoyés
  (« shootés ») restent dans les statistiques mais ne reçoivent pas de cible.
- **Répartition de haut en bas.** L'objectif d'une personne qui a des n-1
  porte sur **tout son périmètre** (elle et ses n-1 en cascade) ; celui d'une
  personne sans n-1 est personnel. Elle le répartit entre ses n-1 directs, et
  **sa part = son objectif − la somme attribuée à ses n-1 directs** :
  calculée, jamais saisie. Chaque n-1 répartit à son tour ce qu'il a reçu.
  Affichage : « 10 · réparti 4 · ta part 6 ».
- **Alerte seulement** si la somme attribuée dépasse l'objectif (part
  négative).
- **Suivi** : la production du périmètre se compare à l'objectif, la
  production personnelle à la part.
- **Qui fixe** : quelqu'un sans responsable (Founder, COSMIC FOUNDER) fixe
  son propre objectif ; les autres le reçoivent de leur responsable, qui
  porte la permission « Fixer les objectifs de ses n-1 ». La règle se lit
  dans l'organigramme.
- Historique conservé : un objectif retiré s'archive, chaque changement est
  au journal. Écran « Fixer les objectifs », avec « copier la période
  précédente ».
- **ETP en mission** (croissance organique) : consultants salariés et
  freelances en mission au dernier jour de la période, comptés pour la
  personne qui porte la mission ; un temps partiel compte au prorata de son
  taux d'occupation (saisi sur la mission), sinon pour 1. Affichage : ETP
  actuels / cible, croissance nette de la période (D+ moins fins de
  mission), détail salariés / freelances.

### Réglages généraux (lot 10a, renommés le 23/12/2026)

Cinq blocs, réservés à qui porte « régler le pilotage » : le jour du point
hebdo (lundi), le « pas de double appel » (délais de réservation, règle 54),
les appels à Claude (plafond et alerte), le calendrier des jours ouvrés
(lundi de Pentecôte) et le score des comptes — plus la case « annoncer les
ouvertures au groupe ». **Retirés le 23/12/2026** (décision de Louis) : la
jauge de charge et ses trois seuils (besoins qui mettent la prospection en
pause, RDV sur trois semaines, appels par jour) avec leurs exceptions par
personne, les probabilités d'aboutir d'un besoin (le pipeline pondéré), et
les écrans de conversion des objectifs (lot 10a et « mois entiers »). Les
colonnes dorment en base.

### Ma journée et tableau de bord (lot 10b)

**Ma journée** (moi seul, toutes mes sociétés ; premier onglet du tableau
de bord depuis le lot 10h, `/tableau-de-bord?onglet=journee` ; l'accueil `/`
y mène quand c'est l'accueil choisi) :

> **Depuis le 14/12/2026, Ma journée ne montre que l'actionnable** (décision
> de Louis) : le business du jour et la préparation de la semaine — RDV
> Flunter à confirmer, clients à rappeler, pipeline (RT à closer, besoins à
> staffer, RDV à préparer sous sept jours, tâches dues) —, puis « Suivi &
> administration » replié. L'état de charge, le conseil d'appels et
> « Démarrer mes appels », les objectifs du mois et les comptes à travailler
> ne s'y affichent plus (ils restent calculés : objectifs, Mode appel,
> intelligence de compte). Ce qui suit décrit l'écran d'origine du lot 10b ;
> la jauge de charge et ses trois états sont **retirés** le 23/12/2026.

- **Trois états**, recalculés à chaque affichage : **Focus besoins** dès que
  mes besoins non retenus (ouverts, shootés, en RT) atteignent le seuil de
  pause — la prospection se met en pause ; sinon **Agenda à remplir** si j'ai
  moins de RDV planifiés sur trois semaines que le seuil — la prospection
  passe en tête et double ses appels ; sinon **Équilibré**. La prospection
  reprend dès qu'on repasse **sous** le seuil (pas de seuil de reprise
  distinct : il faudrait se souvenir qu'on était en pause).
- **Jauge de charge** = (besoins + RT en cours) ÷ seuil de pause.
- **Objectifs de la semaine** : ma **part** (objectif − ce que j'ai réparti à
  mes n-1), et qui les a fixés.
- **D+ cette semaine** : checklist ordre de mission, RH+ (ou contrat
  freelance) — les pièces exigées au D+ — et **accueil client**, confirmé d'un
  clic (tracé au journal ; ne conditionne pas le D+).
- **Files, dans l'ordre** : RT à closer, besoins à staffer (démarrage le plus
  proche, puis sans candidat), rendez-vous des sept prochains jours (étiquette
  prospect / client), prospection du jour — depuis le lot 10c, **la même
  sélection que le mode appel** : mes contacts à appeler ou à rappeler,
  clients d'abord. « Démarrer mes appels » ouvre le mode appel sur elle.
  Jamais un opposé au démarchage.

**Tableau de bord** (moi et mes n-1 en cascade ; un BM sans équipe ne voit
que lui ; l'équipe d'un autre ne s'ouvre pas par l'adresse) :

- **Jauges** : une par objectif fixé sur la période. En équipe, la
  production de l'équipe face à l'objectif du responsable, avec « réparti ·
  ta part » ; en « moi seul », ma production face à ma part. Une jauge **ETP
  en mission** au mois, au trimestre et à l'année, même sans cible (la cible
  d'un mois sans objectif mensuel vient du trimestre, puis de l'année).
- **Petit mot** comparé au rythme, en jours ouvrés : atteint (« bravo »),
  en avance (≥ 110 % du rythme), dans les clous (≥ 90 %), à rattraper ; une
  période close est atteinte ou non.
- **Grille** : 4 semaines passées, la semaine en cours, 8 à venir. Une case
  passée compare la production de la personne à **sa part** de la semaine —
  à défaut, à la part de son mois ramenée à la semaine (signalé « dérivé du
  mois ») ; atteint, en bonne voie (≥ 60 % de l'attendu), en retard. Les
  semaines à venir montrent ce qui est déjà planifié : rendez-vous (ligne RDV
  planifiés) et démarrages prévus (ligne D+) ; un P+ se date à sa prise et
  n'a pas d'avenir.
- **Deux lignes de rendez-vous** : **RDV planifiés** — tous ceux dont le jour
  tombe dans la semaine, quelle que soit leur issue (réalisé, annulé, non
  honoré, encore pris) — et **RDV effectués** — ceux qui ont eu lieu. Le
  **taux de transformation** de la semaine (effectués ÷ planifiés) se lit au
  survol d'une case « RDV effectués » et dans son détail ; sans rendez-vous
  planifié, il n'y a pas de taux. La semaine en cours compte aussi les
  rendez-vous encore à venir.
- **Filtre société** : il porte aussi sur les cold calls, P+ et RDV, par la
  société de leur compte (à défaut, de leur contact) — dans l'entonnoir et
  l'explorateur aussi.
- **Mise à jour en direct**, sans recharger la page.

### Base de prospection et mode appel (lot 10c)

- **« À appeler »** : chez un **prospect** (ou sans entreprise), un contact
  « à contacter » ou en NRP ; chez un **client**, un contact sans échange
  depuis **30 jours**, quel que soit son statut — sauf « pas intéressé » et
  « injoignable ». **« À rappeler »** : une relance ouverte arrivée à
  échéance. Un contact dont la relance est fixée plus tard n'est pas « à
  appeler » : on lui a dit quand on rappellerait. Jamais un opposé au
  démarchage.
- **Le métier du prospect se déduit de son poste**, par mots-clés
  (`METIERS_PROSPECT`), jamais saisi : un mot ajouté au référentiel vaut pour
  toute la base, sans reprise.
- **« Mon périmètre » / « Toute la base Vectio »** : la seconde ajoute les
  comptes de mes sociétés dont les prospects sont suivis par un collègue —
  leur **nombre** et qui les suit, jamais un nom. Un compte d'une autre
  société n'apparaît que sur une recherche, avec « Demander l'accès ».
- **Un filtre enregistré partage des critères, pas des contacts** : pour
  soi, ou pour ses sociétés ; chacun l'applique avec son périmètre. Seul son
  auteur le supprime.
- **La sélection affichée est exactement celle que le mode appel
  parcourt.** Une session d'appels n'est pas enregistrée : c'est la
  sélection et son heure de début. Un contact appelé pendant la session y
  reste, compté comme traité.
- **Chaque résultat consigne l'appel** (un cold call chez un prospect), puis :
  Répondeur / Ne répond pas → NRP ; Pas intéressé ; Rappeler le… → une
  relance datée, contact « Contacté » (18/12/2026 ; jamais vers le bas) ; **RDV pris → un P+** (rendez-vous
  à venir, avec son lieu), contact « Contacté » — il ne passe « Rencontré »
  qu'au RDV réalisé (16/12/2026). Tout ou rien : une seule
  transaction. « Besoin détecté » n'est plus proposé (14/12/2026) : un besoin
  se crée depuis un rendez-vous (fiche du contact, bulle d'actions) ou sur le
  compte ; les appels passés qui le portent restent lisibles.
- **L'accroche suggérée ne passe pas par l'IA** : elle s'appuie sur un fait
  déjà connu (consultant en mission chez eux, collègue rencontré depuis
  moins de 90 jours, information notée) et dit lequel ; sans fait, une
  question d'ouverture présentée comme générique.
- **La fiche compte** se lit par onglets ; sa bande de résumé donne statut,
  dernier contact, missions en cours et RT, et **CA du mois** — masqué sur
  un compte vu par un accès partagé (règle 32). On ne propose d'appeler le
  contact de la prochaine action que s'il est dans son périmètre.
- **La bulle d'actions** (en bas à droite, ⌘K) : actions pré-remplies selon
  la fiche affichée, recherche universelle bornée par le périmètre et
  l'habilitation, place réservée à l'assistant IA.

### Point hebdo (lot 10f)

Un point par personne et par semaine, **du lundi au dimanche, heure de
Paris** — la semaine de la grille d'activité. Il porte sur la semaine
écoulée et se fait le jour réglé (lundi par défaut) de la semaine suivante :
c'est son **échéance**, en fin de journée. On peut l'**envoyer dès le
vendredi** de la semaine elle-même (avant un congé).

- **Pré-rempli** : les huit lignes de la grille (cold calls, P+, RDV
  planifiés, RDV effectués, besoins, RT, R+, D+) contre la part d'objectif
  de la personne, avec l'évolution sur la semaine précédente ; et les
  **faits marquants** — R+, D+, nouveaux besoins, ouvertures de compte, RT
  perdus et besoins perdus ou abandonnés avec leur motif —, qui sont des
  **liens vers les fiches**, jamais du texte recopié.
- **La personne écrit** ses réussites, ses blocages et ses priorités de la
  semaine suivante.
- **À l'envoi, chiffres et faits sont FIGÉS** dans le point (« chiffres
  arrêtés le … ») : un point de l'historique montre ce qu'on savait ce
  jour-là, même si une donnée est corrigée ensuite (trace ISO 9001).
- **Statuts** : à remplir, rempli, validé, non concerné. « En retard » se
  calcule : un point non envoyé après son échéance. **Non concerné**
  (congés, absence, formation, arrivée en cours de semaine, autre — aucune
  catégorie de santé) est posé par la ligne hiérarchique avec un motif
  court, et ne compte jamais en retard.
- **Validation** : le n+1 commente et valide ; quiconque est plus haut dans
  la ligne peut valider à sa place (« validé par X, à la place de Y ») ; si
  le n+1 est désactivé, le suivant actif devient le validateur normal. Qui
  est au sommet de l'organigramme remplit son point, que personne ne valide.
- **Validé, le point est verrouillé.** Toute modification passe par une
  **réouverture motivée**, inscrite au journal ; le point repasse « rempli »,
  ses chiffres restent ceux de l'envoi.
- **Visibilité** : la personne et toute sa ligne hiérarchique, jamais un
  pair ni une autre branche — c'est la pyramide qui décide, pas la portée de
  l'habilitation : un Founder ne voit pas le point d'un autre Founder.
- **Arrivées et départs** : aucun point n'est dû pour une semaine qui se
  termine avant l'arrivée de la personne, ni pour une semaine qui commence
  après sa désactivation.
- **Accès** : depuis la grille d'activité (pastille devant chaque nom, et le
  détail d'une case), « Ma journée » (mon point à remplir, les points à
  valider, les retards de mon équipe) et la bulle d'actions. Aucune entrée
  de menu.
- **Permissions** : « Remplir son point hebdo » (toutes les habilitations
  livrées) et « Commenter et valider les points hebdo de sa ligne » (celles
  qui encadrent).

### Challenge (lot 10g)

Un classement commercial, sur une période, créé par qui a la permission
« Créer et gérer les challenges » (le COSMIC FOUNDER, activable pour un
FOUNDER).

- **Indicateurs et barème** : un ou plusieurs indicateurs non financiers
  (P+, RDV, ouvertures de compte, RT, R+, D+), chacun avec ses points —
  **ou** un seul indicateur financier (CA facturé ou marge), classé en
  valeur. Les deux ne se combinent jamais.
- **Aucun score n'est stocké** tant que le challenge tourne : il se lit à
  la demande, aux mêmes endroits que partout ailleurs dans le CRM (règle
  21). Un challenge financier calcule ses scores avec un accès complet aux
  données — le masquage ne s'applique qu'à la sortie, pour le lecteur réel.
- **Individuel ou par équipe** composée à la main (jamais une branche
  figée de l'organigramme) : un bouton pré-remplit une équipe avec un
  responsable et sa descendance active, modifiable ensuite. **Une personne
  ne peut appartenir qu'à une seule équipe du même challenge.** Le score
  d'une équipe se calcule en TOTAL ou en MOYENNE par membre, au choix de la
  création.
- **Classement identique pour tous les participants** : même rang pour
  tous, ex æquo compris (même score → même rang, le suivant sauté). SEULES
  les valeurs financières sont masquées, ligne par ligne, selon le droit du
  lecteur (le CA suit le périmètre seul — aucune permission ne le garde
  aujourd'hui ; la marge suit en plus « Voir les salaires et les TJM
  d'achat ») et son périmètre sur la cible. Masqué, le rang et la barre
  relative restent visibles.
- **Visibilité** : privée (réservée à qui gère les challenges) ou publique
  (ses participants seulement), modifiable à tout moment ; un challenge
  privé est invisible partout pour qui n'y a pas accès — écran, liste,
  bulle d'actions, ⌘K.
- **Un indicateur financier sans source branchée** (règle 26) n'affiche
  jamais un calcul approximatif : le challenge se crée avec un message
  d'indisponibilité, et un challenge existant l'affiche de même si la
  source vient à manquer.
- **Clôture** : à l'échéance de sa période, le classement se FIGE —
  déclenché par une simple lecture (règle 20 : rien ne se réveille), de
  façon idempotente (contrainte en base), même en mode « voir comme »,
  puisque ce n'est l'action de personne (origine « Système » au journal). Un
  classement figé ne bouge plus si une donnée source est corrigée après
  coup ; un participant parti (règle 31) y reste.
- **Bonus et malus manuels** (18/12/2026, décision de Louis) : qui gère les
  challenges ajoute à la main des points à un participant (« RDV physique
  +1 », « action spéciale +5 », ou un malus), motif obligatoire. Le total =
  les points comptés + la somme de ses bonus et malus ; une équipe reçoit
  ceux de ses membres. Chaque ligne et son motif sont VISIBLES de tous ceux
  qui voient le challenge. Une ligne posée par erreur se retire (elle reste
  au journal). Plus rien une fois le challenge terminé, ni sur un challenge
  de chiffre d'affaires ou de marge (des euros, pas des points).
- **Accès** : entrée « Challenge » du menu (section Management, lot 10h),
  pour qui gère les challenges ou participe à au moins un challenge public —
  absente pour les autres ; la liste `/challenges` montre les challenges en
  cours puis les terminés. Aussi : bandeau du tableau de bord, bulle
  d'actions, recherche ⌘K.

### Variable des postes business (lot « Variable », 16/11/2026)

- **Postes** (Alternant, Business Manager, BUM, Senior BUM, Directeur),
  renommables, distincts des habilitations. Chacun a un poste **daté** ; un
  changement s'empile et ne fait rien perdre de ce qui a été gagné avant.
- **Barèmes par poste, en versions datées**, tout paramétrable à l'écran
  (Administration › Postes et variables) : prime par D+, prime d'ouverture de
  compte, prime de confirmation, bonus trimestriel par paliers, pourcentage
  de la marge du périmètre (au-delà d'un seuil facultatif), croissance
  organique et financière par paliers, modulation par l'intercontrat
  (désactivée par défaut), taux de marge minimal (prévu, sans effet). En base
  réelle, aucun barème n'est pré-rempli.
- **Quand une prime est acquise** : quand la mission atteint ses jours
  travaillés (60 par défaut) d'après les CRA validés, puis les factures
  (quantité, sinon HT ÷ TJM en vigueur). Une date d'acquisition prévue est
  affichée « estimée ». Mission terminée : en attente si l'estimation atteint
  le seuil, perdue sinon ; rupture de période d'essai : perdue.
- **Ouverture** : premier D+ sur un compte jamais client (« déjà client avant
  le CRM » exclu). **Confirmation** : second D+ du compte, même porteur au D+,
  dans les 12 mois, première mission toujours en cours. Toutes deux acquises
  avec la prime de D+ correspondante.
- **Bonus trimestriel** : D+ acquis du trimestre ; seul le palier le plus haut
  est payé ; un palier atteint après la fin du trimestre se régularise.
- **Croissance organique** : (ETP fin − ETP début) ÷ (objectif ETP − ETP
  début) ; un objectif qui ne dépasse pas le départ est « non applicable », et
  le dire dès sa saisie. **Croissance financière** : marge ÷ objectif de marge,
  l'an passé affiché pour information.
- **Attribution** : toute la prime de D+ au porteur du besoin au jour du D+
  (`porteurAuDPlusId`), jamais au sourcing. Un poste payé sur la marge n'a pas
  de prime de D+ dans son barème : pas de double comptage.
- **Barème applicable** : celui du jour du D+ pour les primes ; celui du
  PREMIER jour du trimestre pour les composantes trimestrielles.
- **Visibilité** : son variable et celui de sa descendance, jamais un pair ;
  toute consultation du variable d'un autre est consignée (une par jour).
- **Écran** : onglet « Mon variable » du tableau de bord (absent pour qui
  n'a aucun variable à voir), page « Règles du variable » générée depuis le
  barème, bascule « Moi / Mon équipe » pour un manager.
- **Paie** : chaque mois, qui porte « Valider le variable du mois » valide
  les montants dus (Administration › Variable à valider) ; ils sont figés, le
  mois ne se rouvre jamais, une hausse se paie en régularisation le mois
  suivant, et le fichier CSV de paie est téléchargeable (chaque
  téléchargement consigné).
- **Prime payée devenue non due** (rupture tardive, mission retirée…) :
  jamais retirée d'office. La validation la signale ; on décide, motif
  obligatoire et journalisé, de la **reprendre** — elle se déduit du variable
  à venir, jamais au-delà de ce que rapporte un mois (aucun mois négatif,
  jamais le fixe), le reste se reporte, et la personne le voit dans son
  onglet — ou de **ne pas la reprendre** : elle reste acquise.
- **Pourcentage de marge avec un seuil** : il ne s'applique qu'à la part de la
  marge qui dépasse le seuil ; rien en dessous. Un coût de consultant peut se saisir à la main sur
  sa fiche, faute de paie synchronisée.

### Navigation (lot 10h)

Un menu court, le même pour tous, dont chaque entrée n'apparaît que si
l'habilitation y donne accès : **Tableau de bord** ; **Prospection** (Mode
appel, Base de prospection, Besoins & RT, Comptes & contacts) ;
**Recrutement** (Candidats) ; **Management** (Objectifs, Challenge,
Missions, Consultants) ; **Finance** (Explorateur) ; en bas,
**Administration**. Le reste s'ouvre là où il sert : onglets du tableau de
bord (Ma journée, Tableau de bord, Business, Recrutement, Finance),
fiches compte et contact (Mes échanges, Réunions, Demandes d'accès), bulle
d'actions, recherche ⌘K (« Aller à… »), tuiles de l'administration. Une
ancienne adresse redirige vers la nouvelle. La page Candidats s'ouvre sur
« En process · mon agence », que l'on élargit d'un choix.

### Qualité ISO 9001 (lot « Qualité ISO 9001 », 18/11/2026)

Objectif : arriver à l'audit de certification avec presque toutes les preuves
dans le CRM. La correspondance exigence par exigence, ce qui reste hors du
CRM et le plan du lot sont dans **`docs/ISO9001-CORRESPONDANCE.md`**. Tout
le lot est derrière l'interrupteur `QUALITE_ISO`, et les bilans RH derrière
`BILANS_RH` — tous deux allumés en production le 26/11/2026.

**Le registre des réclamations (10.2, 8.7)** — sous-lot Q1. Une
réclamation (d'un client, d'un consultant), une non-conformité (interne ou
trouvée en audit), une action issue du registre des risques, ou une piste
d'amélioration. Elle se rattache à au plus une fiche — compte, mission ou
consultant — et **se lit comme elle** : une réclamation sur une mission
reste chez qui voit la mission. Ceux qu'elle désigne (qui l'a déclarée, qui
la pilote, qui porte une de ses actions) la voient toujours.

- **Déclarer** : tout le monde (`QUALITE_DECLARER`, dans le socle).
- **Piloter** : par défaut le porteur de la fiche rattachée, sinon qui
  déclare. Le pilote traite SA réclamation sans autre permission ; qui porte
  `QUALITE_TRAITER` traite toutes celles qu'il voit, et seul lui change le
  pilote.
- **Le chemin** : analyser la cause → décider des actions (curative,
  corrective, préventive ; responsable et échéance) → chaque action est dite
  faite par son responsable → son efficacité est vérifiée → clôture. Une
  réclamation ne se clôt que si toutes ses actions sont faites et vérifiées
  et si la dernière vérification les juge efficaces ; sinon, une autre
  action. « Close sans action » exige un motif écrit et n'existe plus dès
  qu'une action a été décidée.
- **L'étape affichée se calcule** sur le statut et les actions (« à
  analyser », « action à décider », « actions en cours », « efficacité à
  vérifier », « prête à clore »), jamais stockée.
- **Ma journée** rappelle au responsable d'une action ce qui arrive à
  échéance dans les sept jours ou est en retard, et au pilote ce qui
  l'attend. Calculé à l'affichage, aucune tâche posée (règle 20).
- **Au départ** d'un collaborateur, ses pilotages non clos et ses actions pas
  faites passent au repreneur ; une réclamation close garde ses auteurs.
- **Anonymiser** un consultant vide les textes des réclamations qui le
  concernent (lui ou ses missions), et garde type, gravité, dates et
  décisions.
- **Une personne désignée hors périmètre** (déclarant, pilote, responsable
  d'une action) voit la réclamation et agit dessus, mais la fiche liée — le
  compte, la mission, le consultant — lui est dite « Fiche hors de votre
  périmètre », sans nom ni lien (décision du 19/11/2026).

**Suivi de mission et satisfaction (8.5.1, 9.1.2)** — sous-lot Q2.

- **Les rythmes sont des réglages** (*Administration › Qualité*,
  `QUALITE_PILOTER`) : premier point à 30 jours du D+, puis tous les 90 jours
  avec le consultant et avec le client (séparément), une enquête tous les
  6 mois pour une mission en cours, une enquête de fin de mission attendue
  pendant 60 jours après la fin. Une date **« Suivi qualité à partir du »**
  efface tout ce qui la précède — points, enquêtes, évaluations —, pour
  allumer le suivi sans que les missions d'avant apparaissent en retard.
  Toute échéance se recalcule à la lecture.
- **Un point de suivi est enregistré sur la mission**, avec deux comptes
  rendus : « la mission » (visibilité de la mission) et « le consultant »
  (visibilité de la personne, seulement pour un point avec lui). Il apparaît
  dans l'historique « Suivi » du consultant, de mission en mission,
  intercontrat compris ; qui voit le consultant sans voir la mission y lit le
  point SANS le client ni le compte rendu « mission ».
- **L'enquête de satisfaction** est la réponse du client, recueillie par
  l'ingénieur d'affaires et saisie avec le moyen (email, téléphone,
  rendez-vous, formulaire) : note sur 5 et commentaire. Elle reste côté
  client (fiche mission, fiche compte), jamais sur le profil du consultant.
- **Une note basse ou un point « problème » propose une réclamation** — un
  lien, jamais une création automatique.
- **Ma journée** rappelle au porteur de la mission les points dus dans les
  sept jours ou en retard, et les enquêtes attendues.

**Évaluation des prestataires (8.4)** — sous-lot Q3a. Un prestataire est
quelqu'un que VECTIO achète au TJM — freelance ou porté
(`estPrestataireExterne`, dérivé de la règle 35) ; la société de portage
n'est pas évaluée en tant que telle (choix par défaut du plan).

- **Quand** : à la fin de chaque mission (attendue pendant le délai réglé, 60 jours par défaut, par le
  porteur de la mission) et une fois par an tant qu'il est en mission (par
  qui le suit), douze mois après la dernière évaluation.
- **Comment** : une note de 1 à 5 par critère de la GRILLE en vigueur, une
  conclusion (à reconduire, sous réserve, à ne plus solliciter) et un
  commentaire. La grille est VERSIONNÉE (*Administration › Qualité*,
  `QUALITE_PILOTER`) : publier une nouvelle version ne change aucune
  évaluation passée. Version 1 : qualité du travail, respect des délais,
  communication, respect des règles du client, suivi administratif.
- **Une évaluation ne se modifie pas** : c'est un jugement daté ; une erreur
  s'archive et l'on en refait une.
- **Visibilité** : celle du prestataire ; le commentaire d'une évaluation de
  fin de mission, et la mission elle-même, suivent la mission.

**Compétences : bilans, entretiens de parcours, formations (7.2)** — sous-lot
Q3b, derrière l'interrupteur `BILANS_RH` (allumé en production le
26/11/2026, les règles R1 à R12 validées par Louis).

- **Pour qui** : les collaborateurs du CRM et les consultants SALARIÉS. Un
  collaborateur non salarié du groupe est déclaré « non concerné », avec un
  motif. Un consultant a un **manager** — proposé (le porteur de sa mission),
  confirmé à la main, journalisé, inchangé en intercontrat.
- **Date d'entrée** : saisie par les RH, proposée pour un consultant (son
  premier démarrage), jamais posée sans confirmation.
- **Bilan annuel** : un modèle de rubriques VERSIONNÉ (*Administration ›
  Bilans et entretiens*). Le responsable rédige et soumet ; la personne écrit
  ses rubriques et valide ; le responsable valide — figé. Une écriture après
  la validation de la personne l'annule ; rouvrir exige un motif et efface les
  deux validations. Un consultant n'a pas d'accès : son manager enregistre sa
  validation en déposant le bilan SIGNÉ. Campagne : du 1er décembre au
  31 janvier ; la première est celle de 2026.
- **Entretien de parcours professionnel** (loi n° 2025-989) : règles R1 à
  R12 de `docs/ISO9001-CORRESPONDANCE.md`, délais réglables ; aucun texte
  libre, le compte rendu signé fait foi (déposé pour un consultant, date de
  remise pour un collaborateur). Alerte trois mois avant dans Ma journée du
  responsable direct.
- **Qui voit** : la personne, sa ligne hiérarchique (ou celle de son manager)
  et `RH_ENTRETIENS` — jamais un pair, jamais par la portée. Chaque lecture du
  dossier d'un autre est tracée (*Traces d'accès*). Rappel « aucune donnée
  sensible » en tête du dossier et sous chaque zone de texte. Hors de l'API.

**Le dossier ISO 9001 et la revue de direction (9.3, 7.5)** — sous-lot Q5,
*Administration › Dossier ISO 9001* (`QUALITE_PILOTER`).

- Pour une période (l'année en cours par défaut) : une section par
  exigence — indicateurs qualité, registre des réclamations, points de suivi,
  enquêtes, évaluations des prestataires, compétences (dates et états, pour
  `RH_ENTRETIENS` seulement), journal des passages d'étape du recrutement,
  points hebdo validés —, chacune exportable en CSV, toutes en un classeur
  Excel. Plus la liste des PIÈCES TENUES HORS DU CRM (politique qualité,
  cartographie, audits…), avec leur emplacement et leur révision.
- **Minimisation** : candidats et consultants désignés par un identifiant
  court ; les textes libres seulement si on coche la case. Les collaborateurs
  sont nommés — c'est la preuve des responsabilités.
- **Chaque export laisse sa ligne au journal AVANT de partir** ; il se lit
  dans *Traces d'accès*.
- **La revue de direction** reprend les données d'entrée de 9.3.2 dans leur
  ordre, nomme ce qui est tenu hors du CRM, et s'imprime ou s'enregistre en
  PDF depuis le navigateur. Les décisions se prennent en séance.

### Cycle de vie d'une mission

**Besoin → RT → R+ → mission « À démarrer » → D+ → « En cours » → « Terminée »**

- Une mission naît **toujours d'un besoin**, jamais d'une saisie à part.
- Au **R+**, la mission est créée automatiquement au statut **« À démarrer »**
  (consultant, compte, besoin, entité, BM, TJM vendu, date de démarrage
  prévue repris sans ressaisie).
- Au **D+**, on confirme la date réelle de démarrage et on joint l'ordre de
  mission : la mission passe **« En cours »**. C'est le D+ qui fait du compte
  un client et du candidat un consultant.
- Si le consultant ne démarre pas (désistement, projet gelé) : la mission
  passe **« Annulée avant démarrage »** avec un motif, et le besoin est rouvert.
- Les indicateurs comptent le R+ à sa date et le D+ à sa date ; le CA
  prévisionnel inclut les missions « À démarrer ».

## 3 ter. Organisation et visibilité (pyramide)

L'organisation commerciale est une **pyramide** : chaque utilisateur a un
**responsable** (sauf la direction), et appartient à une **agence**.

```
Direction (Louis…)            → voit tout, Mistral et Consulting
 └─ Responsable d'agence       → ses missions + celles de toute son équipe
     └─ Ingénieur d'affaires   → ses propres missions
```

- **Périmètre d'un utilisateur** = ses propres fiches + celles de toutes les
  personnes situées sous lui, à n'importe quelle profondeur. Ajouter un
  niveau (directeur régional, etc.) ne demande aucun code : on renseigne
  simplement le responsable.
- **Les sociétés** (lot 9d) : VECTIO MISTRAL, VECTIO CONSULTING — et toute
  société qu'on ajoutera depuis l'organigramme, sans livraison. Chaque
  utilisateur est rattaché à **une ou plusieurs** (un ingénieur d'affaires en
  région vend les deux). Le **Groupe VECTIO** ouvre toutes les sociétés — les
  Founders y sont rattachés, agence « VECTIO », et le COSMIC FOUNDER l'est
  toujours, par son habilitation même (lot 10·0) — mais ne porte aucune
  affaire : un compte, un besoin, une mission naissent toujours dans une
  société, celle de leur créateur. Chaque société a ses **Founders
  référents**. On ne rattache quelqu'un qu'aux sociétés qu'on a soi-même
  (le Groupe les donne toutes) ; un nouvel utilisateur naît avec au moins une
  société, ou n'est pas créé du tout ; et seul le COSMIC FOUNDER change ses
  propres sociétés.
- **Cloisonné par périmètre ET par société** (lecture et écriture) :
  contacts, besoins, positionnements, missions, CA, marges, tableaux de
  bord. Un Directeur a toute la pyramide, mais de ses seules sociétés : un
  Directeur Mistral ne voit pas Consulting.
- **Un contact appartient à une ou plusieurs sociétés** (11/12/2026) : un
  interlocuteur qui travaille avec Mistral ET Consulting se voit dans les
  deux. Il naît dans la société de son compte ; ses sociétés se changent
  depuis sa fiche ou les listes — on n'ajoute ou ne retire que les sociétés
  dont on fait partie (les Founders : toutes), et il en garde au moins une.
  Changer son compte ne change pas ses sociétés. Les listes de contacts
  montrent la société active par défaut, « Les deux » d'un clic.
- **Les comptes se voient dans toute leur société** : on voit qu'une
  entreprise existe et **qui la suit** (« suivi par X »), et c'est tout ce
  qu'il faut pour ne pas la démarcher en double. Ses **contacts** et ses
  affaires, eux, suivent le périmètre.
- **Un compte ouvert dans une autre société** n'est pas visible, mais il est
  **signalé** — à la recherche comme à la création : « Compte déjà ouvert chez
  VECTIO CONSULTING, suivi par X — Founder référent : Y », avec un bouton
  **Demander l'accès**. Aucun autre détail.
- **L'accès partagé** : un Founder (ou COSMIC FOUNDER) ouvre à quelqu'un d'une
  autre société un compte de la sienne, en **lecture seule** ou en **lecture
  et écriture**, avec une date de fin facultative — en réponse à une demande
  ou d'office, depuis la fiche du compte. Il ouvre le compte, ses contacts,
  échanges, tâches, besoins, positionnements, **missions en cours et leurs
  consultants** ; **jamais les chiffres** — CA, marge, TJM, coûts —, qui
  n'entrent pas non plus dans les tableaux de bord de qui regarde. En
  écriture, on y consigne, on y positionne ses candidats et on y crée des
  besoins pour **sa** société. Demandes et accès sont listés dans **Demandes
  d'accès** (depuis le lot 10h : tuile de l'administration, fiche compte et
⌘K ; le nombre en attente s'annonce sur l'entrée « Administration » et dans
Ma journée de qui doit décider), journalisés et
  révocables. Un accès prêté ne se reprête pas.
- **Le vivier est commun au groupe** : les personnes **disponibles** ou en
  **intercontrat** sont visibles de tous ceux qui voient le vivier, avec
  « sourcé par X », « placé par X » ou « intercontrat chez [société, BM] » —
  savoir qu'un développeur est libre n'est pas une information commerciale.
  Dès qu'une personne est **en mission** (ou « à démarrer »), elle ne se
  voit plus que de **ceux qui la suivent** : son porteur, le porteur de sa
  mission (ou un accès partagé à son compte), la ligne hiérarchique de
  chacun, et les Founders. **Depuis le 17/12/2026, consultants compris**
  (décision de Louis) : un Business Manager hors de ce périmètre ne la voit
  ni dans la liste Consultants, ni sur sa fiche, ni son occupation — la
  liste ne la montre plus à tous. Les **chiffres** de la page (consultants,
  en mission, en intercontrat, taux) restent ceux de TOUT le groupe, les
  mêmes pour tous. Chaque consultant dit à qui il est
  rattaché (« Suivi par X · manager Y »). Une mission terminée la rend au
  vivier commun.
- **Le dédoublonnage, lui, cherche dans TOUTE la base**, périmètre non
  compris, et c'est ce qui rend les deux règles ci-dessus tenables : créer une
  entreprise ou un contact qui existent déjà est refusé, et le message nomme
  qui les suit. Sans lui, cloisonner la lecture serait le pire des deux
  mondes — on ne verrait pas la fiche, et on en créerait une seconde.
- **Une opposition au démarchage se voit toujours** : qu'un interlocuteur de
  cette entreprise ait refusé toute sollicitation n'est pas une information
  commerciale, c'est une protection (RGPD). Elle est signalée même quand la
  personne est suivie par une autre équipe.
- **Direction** : toute la pyramide de ses sociétés ; le périmètre total —
  toutes les sociétés — est celui du Groupe, donc des Founders.
- **Réattribution** : un responsable peut réattribuer les fiches de son
  périmètre (départ, congé, rééquilibrage), en masse si besoin ; le journal
  garde l'historique de qui suivait quoi.
- **Attribution en cascade** (lot 9b) : à côté du transfert d'un portefeuille
  entier, on confie des COMPTES désignés — et, par défaut, leurs contacts — à
  quelqu'un de son équipe. La chaîne que cela dessine (les Founders aux
  Directeurs, les Directeurs à leurs Responsables, ceux-ci à leurs Managers)
  n'est écrite nulle part : elle découle de la seule règle « on n'attribue
  qu'à quelqu'un de son périmètre ». Ajouter un niveau ne demande donc rien
  d'autre que de renseigner un responsable. La cascade s'arrête au périmètre :
  les contacts portés par un collègue qu'on ne voit pas restent chez lui, et
  leur nombre est annoncé.
- **Départ d'un collaborateur** : tout ce qu'il porte encore — comptes,
  contacts, besoins, candidats, positionnements, missions à démarrer ou en
  cours, tâches à faire, son équipe, ses agences — passe à UNE personne, puis
  il est désactivé : il ne se connecte plus et quitte les listes, sélecteurs
  et filtres, mais son nom reste dans l'historique. Une mission terminée garde
  son porteur, pour que le chiffre d'affaires reste attribué à qui l'a fait.
  Une fiche sans AUCUNE trace (une invitation faite par erreur) se supprime ;
  une fiche désactivée s'anonymise à la demande (section 7).
- **Données sensibles** (réglages par défaut, à confirmer) : un ingénieur
  d'affaires voit le TJM et la marge de ses missions ; le salaire d'un
  consultant n'est visible que par la direction (et la fonction RH).
- Le périmètre est appliqué dans la couche de services : il vaut pour
  l'interface, l'API et l'assistant IA.

## 4. Indicateurs visés

- **Entonnoir business** par BM et par semaine : Cold calls → P+ (pris) →
  RDV (réalisés) → RT → R+ → D+, avec le taux de transformation entre chaque
  étape, et pour P+ et RDV le détail prospect / client. Chaque indicateur se
  compte à SA date : le P+ à sa prise, le RDV au jour où il a eu lieu, le RT
  à sa date, le CV envoyé à son envoi. Tous viennent d'un seul service
  (`src/lib/services/indicateurs.ts`).
- **Entonnoir recrutement** : Sourcing/Préqual → EC1 → EC2 (→ EC3) → Propal
  → RH+, avec les taux de passage et les motifs de no go. Un EC facultatif
  sauté n'est pas compté comme atteint, et le taux d'une marche se calcule sur
  la dernière marche OBLIGATOIRE qui la précède.

- **BM** : actions du jour, besoins actifs, positionnements en cours, taux de
  transformation positionnement → mission.
- **Responsable d'agence** : les mêmes indicateurs que le dirigeant, limités
  à son périmètre, avec le détail par ingénieur d'affaires.
- **Dirigeant** : CA et marge par entité / agence / BM / client, missions en cours,
  fins de mission à 30/60/90 jours, taux d'intercontrat, pipeline pondéré,
  CA prévisionnel.
- **Recrutement** : candidats sourcés, présentés, retenus ; délai moyen de
  staffing d'un besoin.
- **Mon sourcing de la semaine** (lot 10e, `lireStatsSourcing`), du lundi au
  dimanche comme la grille d'activité : **échanges** = appels, SMS, emails,
  messages LinkedIn, visios et entretiens que J'AI consignés sur un candidat ;
  **entretiens** = les EC que J'AI menés ; **RT issus du sourcing** = les RT
  posés dans la semaine, par n'importe qui, sur des candidats que JE suis.

## 4 bis. Les indicateurs financiers, et ce qu'ils veulent dire

Ces définitions ne sont pas de la documentation : ce sont les **règles de
calcul**. Elles vivent en un seul endroit dans le code —
`src/lib/finance.ts` pour les calculs, `src/lib/services/pilotage.ts` pour la
lecture (règle 21) — et ici pour que l'on puisse discuter d'un chiffre sans
ouvrir le code. Quand un chiffre surprend, c'est cette section qui tranche.

Tous les montants sont stockés en **centimes** et les quantités de jours en
**centièmes de jour** (règle 27 d'`AGENTS.md`).

| Indicateur | Définition exacte | Ce qu'il ne dit pas |
|---|---|---|
| **CA facturé** | Somme du HT des factures émises sur la période, hors brouillons, hors annulées, hors factures disparues de chez le fournisseur. | Ce qui est encaissé. |
| **Non affecté** | Part du CA facturé qu'aucune mission ne porte encore. Visible de la direction seule, parce qu'une facture non rapprochée n'entre dans aucun périmètre. | — |
| **CA réalisé** | Jours **validés** en paie × TJM en vigueur au mois concerné. Un CRA encore « saisi » n'y entre pas : il peut changer. | Ce qui est facturé. L'écart entre les deux est un contrôle. |
| **Jours non ventilés** | Jours travaillés qu'on n'a pas su attribuer à une mission — plusieurs missions le même mois, aucune mission, temps compté en heures. Comptés à part, **jamais à zéro**. | — |
| **CA prévisionnel** | Jours **facturables** restants des missions en cours et à démarrer, d'ici leur fin qui fait foi (depuis le 11/12/2026) : chaque mois, ses jours **ouvrés** (fériés exclus, lundi de Pentecôte selon le réglage du calendrier) × « jours facturables par an » ÷ jours ouvrés de l'année, avec la version des **Paramètres financiers** en vigueur ce mois-là — le paramètre de la moulinette ; × TJM, plus les HNO. **Une estimation réaliste** : congés et absences sont retirés au prorata. Sans paramètre saisi, repli sur les jours ouvrés, **signalé** à l'écran. | Un encaissement promis. Il sert à dimensionner l'effort. |
| **Réel estimé (CRA théorique)** | Là où aucun CRA n'est saisi, et jusqu'à aujourd'hui seulement : les jours **facturables** de la mission (même calcul que le CA prévisionnel) au TJM vendu et au coût journalier. L'occupation, elle, reste rapportée aux jours ouvrés. Un CRA réel saisi REMPLACE l'estimation pour tout son mois, réparti au prorata des jours ouvrés dans les vues Jour et Semaine. Toujours marqué « ≈ … estimé (CRA théorique) ». | Le réel : samedis, dimanches, fériés et nuits n'y entrent qu'avec le CRA réel. |
| **HNO (heures non ouvrées)** | Quantités du CRA réel par type — samedi et dimanche ou férié en jours, nuit en heures, astreinte en unités (semaine ou jour) — valorisées par les majorations de la mission, côté vente (CA) et côté achat (coût) : jour = base × (1 + %) + forfait par jour ; heure de nuit = base × (1 + %) ÷ heures par jour (Paramètres financiers, 7 par défaut) + forfait par heure ; astreinte = % de la base ou forfait. Sans majoration, un samedi vaut la base et une astreinte rien. | — |
| **Charges d'une période** | Somme des postes de charges de la société (Finance › Charges) : ceux d'exploitation pour l'EBITDA, ceux d'amortissement pour l'EBIT, au prorata des jours ouvrés du mois ; un mois sans saisie reprend le dernier mois saisi avant lui, poste par poste, sans les postes retirés depuis, marqué « estimé » ; aucun mois avant : inconnues, jamais zéro. | — |
| **Pipeline pondéré** | Tarif du besoin (TJM vendu d'un R+, sinon TJM haut) × probabilité de son étape, réglée par le COSMIC FOUNDER (10 / 25 / 50 / 90 % par défaut). Le seul chiffre du CRM qui soit une estimation. | — |
| **Marge théorique** | CA réalisé − (jours × coût journalier de la mission). Celle qu'on a vendue, connue dès le R+. Le coût est celui **saisi** sur la mission ; à défaut, le coût **calculé** (salaire et paramètres financiers, ou TJM d'achat), arrondi à l'euro, **pour qui voit le salaire seulement** — les autres lisent « coût non renseigné ». Le **variable** prend le même coût (paie, sinon coût saisi, sinon calculé), avec les paramètres et le salaire du mois concerné — la toute première version des paramètres valant aussi pour les mois qui la précèdent : une version suivante ne remonte jamais dans le passé, et un mois validé ne bouge jamais (régularisation). | Ce que l'entreprise a réellement gagné. |
| **Coût journalier calculé** | Salarié : brut annuel × (1 + charges) × (1 + structure) ÷ jours facturables par an (saisis dans les paramètres depuis le 03/12/2026, plus déduits des jours ouvrés et des congés) + frais par jour travaillé. Freelance, portage : le TJM d'achat. Paramètres de la version en vigueur. Un seul calcul (`src/lib/cout-employeur.ts`). | — |
| **Taux d'intercontrat (liste des consultants)** | Salariés sans mission démarrée aujourd'hui (« à démarrer » compris) ÷ salariés. Un payé au TJM sans mission ne coûte rien : il n'y entre pas. | — |
| **Marge réelle** | CA réalisé − coût employeur **de la paie**, sur les seuls mois dont le coût est connu. Réservée à qui porte la permission « Voir les salaires et les TJM d'achat », dans son périmètre. | — |
| **Encours client** | Reste à encaisser (TTC − payé) sur les factures qui comptent. | — |
| **Retard de paiement** | Part de l'encours dont l'échéance est passée, par tranche de 30, 60, 90 jours et au-delà. Une facture **sans échéance** n'est jamais en retard. | — |
| **DSO** | encours TTC ÷ CA TTC de la période × nombre de jours de la période. Méthode « simple » : elle suppose un CA régulier, et exagère sur un mois creux suivi d'un mois chargé. | — |
| **Taux d'occupation** | Jours produits ÷ (jours ouvrés × nombre de consultants). Les jours non ventilés y sont **comptés** : ils ont été travaillés. | — |
| **TJM moyen** | Moyenne des TJM **pondérée par les jours produits** : « à quel prix travaillons-nous ? », et non « à quel prix vendons-nous ? ». | — |
| **Durée moyenne de mission** | Jours civils entre démarrage réel et fin, sur les missions **terminées** seulement. Une mission en cours n'a pas de durée. | — |
| **Taux de renouvellement** | Parmi les missions dont la fin **d'origine** tombe dans la période, part de celles qui portent au moins un avenant **signé**. | — |

### Les indicateurs qualité (lot « Qualité ISO 9001 », Q4)

Calculés par `mesurerQualite` (`services/indicateurs-qualite.ts`), seul
endroit, lu par l'onglet « Qualité », les objectifs et le dossier ISO 9001.
Un chiffre se rattache au porteur de la mission ou du besoin, au pilote d'une
réclamation, au responsable d'une action ; le périmètre de qui regarde borne
les personnes (sans les accès partagés).

| Indicateur | Définition |
|---|---|
| Satisfaction moyenne | Moyenne des notes (sur 5) des réponses recueillies sur la période. Sans réponse : « — », jamais 0. |
| Taux de renouvellement | Missions (en cours ou terminées) dont la fin PRÉVUE tombe dans la période et qui ont un avenant SIGNÉ, sur toutes celles-là — hors fins « fin du projet » et « réinternalisation », qui ne sont pas un échec du placement. 0 sur 0 : « — ». |
| Délai jusqu'au premier CV | Médiane, en jours calendaires, entre la création d'un besoin (créé sur la période) et son premier positionnement. Un besoin sans CV est « en attente », jamais zéro ; un besoin saisi APRÈS son premier CV (reprise d'historique) est écarté et nommé. |
| Réclamations ouvertes | Non closes à la FIN de la période — une réclamation close après compte comme ouverte pour une période passée. |
| Actions en retard | Pas faites (ou faites après) à la fin de la période (ou aujourd'hui), échéance dépassée. |
| Points de suivi en retard | Aujourd'hui, sur les missions en cours. |

**Les objectifs qualité sont des NIVEAUX** (`qualite: true` dans
`INDICATEURS_OBJECTIF`) : au trimestre ou à l'année, comparés à la fin et non
au prorata, avec un SENS (plus haut ou plus bas est mieux), et ils ne se
répartissent pas en cascade — la part d'un responsable est sa cible entière.
Ils se lisent dans l'onglet « Qualité », pas dans les jauges d'activité.

### Les cinq contrôles

Ils se calculent à l'affichage et n'écrivent rien (`lireAlertesFinancieres`).
Tous portent sur le **dernier mois clos**, jamais sur le mois en cours.

| Contrôle | Quand il sonne | Quand il se tait |
|---|---|---|
| **CRA manquant** | Pas de CRA pour le mois clos sur une mission en cours, ou un CRA encore « saisi ». | Mission démarrée après ce mois ; CRA validé ; ou silence de plus de deux mois — le contrôle suivant le dit plus gravement. |
| **Travail non facturé** | CRA **validé** ventilé sur une mission, sans facture couvrant ce mois. Le montant en jeu est chiffré. | Facture émise sur le mois ou **le mois suivant** ; CRA non validé. |
| **Écart facture / CRA** | Le facturé s'écarte des jours × TJM de plus de 5 % **et** de plus de 50 €. Le sens est dit : sous-facturer, c'est de l'argent qu'on ne réclame pas. | Écart sous l'un des deux seuils — des frais ou une astreinte gonflent légitimement une facture. Les factures du même mois sont additionnées avant comparaison. |
| **Facture échue impayée** | Échéance passée et reste à encaisser, avec l'âge de la créance. Classées du plus ancien au plus récent. | Facture non échue, soldée, ou **sans échéance** : on n'invente pas un délai de paiement. |
| **Mission sans CRA** | Mission en cours, démarrée depuis assez longtemps, sans aucun CRA sur les deux derniers mois clos. | Un CRA existe, même non validé. |

Seuil d'écart réglable par `FINANCE_TOLERANCE_ECART_POURCENT`.

### Les trois tableaux de bord financiers

Un écran (l'onglet Finance du tableau de bord, `/tableau-de-bord?onglet=finance`), trois vues, les mêmes chiffres — comme le
pilotage du lot 5. **Il est ouvert à tout le monde**, à la différence de
l'explorateur et de l'écran de rapprochement : un ingénieur d'affaires doit
voir le CA et la marge de ses missions, ses CRA manquants et ses factures en
retard, sinon les contrôles ne servent qu'à faire des reproches en réunion.
C'est le périmètre qui borne ce qu'il voit, et la marge réelle lui reste
masquée.

| Vue | Qui | Ce qu'elle ajoute |
|---|---|---|
| **Mes affaires** | tout le monde | Ses propres missions : CA facturé et réalisé, marge théorique, ses CRA manquants, ses factures en retard. |
| **Mon équipe** | tout le monde (bornée au périmètre) | Le détail par ingénieur d'affaires, en écartant celles et ceux qui n'ont aucun chiffre. |
| **Direction** | les habilitations de portée « groupe » | La comparaison des deux entités et celle des agences. |

Chaque vue montre **le mois et l'année** : le mois pour savoir où l'on en est,
l'année pour savoir si elle est faite. Les tuiles du mois portent l'écart avec
le mois précédent — un chiffre seul ne dit pas s'il est bon.

La vue demandée est **ramenée à ce que le rôle permet**
(`vuePilotageAutorisee`) : retirer l'option du sélecteur ne suffit pas, une
adresse se tape et un lien se partage. Les chiffres étaient déjà justes, mais
le titre « Direction » au-dessus de son propre portefeuille est un mensonge
involontaire.

### L'explorateur

Un écran (`/pilotage/explorateur`), réservé à la permission « Ouvrir
l'explorateur d'indicateurs ». On y choisit un ou plusieurs indicateurs, une
dimension de découpage (entité, agence, ingénieur d'affaires, client, groupe
client, secteur, consultant, mois, trimestre, année), une période et une
comparaison.

Quatre choses à savoir pour s'en servir :

1. **Les filtres sont dans l'adresse.** La vue se partage en copiant le lien,
   se met en favori, et revient avec le bouton « précédent ». « Mettre de
   côté » lui donne un nom dans le menu, mais c'est bien l'adresse qui est
   enregistrée.
2. **Un clic sur un chiffre ouvre les lignes qui le composent** — factures,
   mois de CRA, ou missions selon l'indicateur. C'est ce qui rend l'écran
   vérifiable plutôt que croyable.
3. **Le total n'est pas la somme des lignes**, et c'est volontaire : il est
   calculé en un seul passage sur la période, parce qu'un taux, une moyenne ou
   un DSO ne s'additionnent pas. Quand il dépasse la somme des lignes, l'écran
   le dit — il y a des factures qu'aucune valeur du découpage ne porte.
4. **Une variation se lit dans l'unité de l'indicateur** : une marge gagne des
   POINTS, un DSO des jours, un chiffre d'affaires un pourcentage. Un mois
   entier se compare au mois entier précédent, une année à l'année précédente ;
   une période quelconque à la même durée juste avant.

L'export Excel passe par le même service que l'écran : il contient exactement
ce qu'on voyait, périmètre et masques compris.

Deux principes valent pour toute cette section :

1. **Un chiffre inconnu n'est jamais zéro.** Un coût manquant, un CRA non
   ventilé, une facture non rapprochée sont rendus À PART. Un total qui les
   noierait serait flatteur et faux — et on le croirait.
2. **Le périmètre d'une facture passe par sa mission.** Elle n'a pas de porteur
   à elle. Une facture non rapprochée n'appartient donc à personne : seule la
   direction la voit, et c'est elle qui la rapproche.

### Le score d'un compte (lot « Intelligence de compte », poids validés le 25/11/2026)

Un score sur 100, **explicable** : chaque critère rend ses points, son
maximum et sa raison, et le total est la somme des lignes affichées. Calculé
à l'affichage (`src/lib/score-compte.ts`), jamais stocké ; **le même pour
tous les lecteurs** ; aucune raison ne nomme une personne ; aucune pénalité ;
un compte n'est noté que sur ses propres données (les filiales ne
s'additionnent pas). Les six maxima se règlent dans *Administration › Charge
et point hebdo* (somme 100) ; les paliers ci-dessous vivent dans le code.

| Critère | Calcul | Max |
|---|---|---|
| Signaux reçus | Signaux du radar sur 90 jours : moins de 30 j = 10, 30–60 j = 6, 60–90 j = 3 ; ×1,5 pour un appel d'offres ou un besoin de prestation explicite (une offre d'emploi compte ×1) ; plafonné | 25 |
| Relation avec les décideurs | Meilleur niveau d'un décideur : identifié 4, contacté 8, rencontré 12, en confiance 16 ; +4 si un sponsor est au moins rencontré | 20 |
| Couverture de la carte | Par direction attendue : 1 pt si quelqu'un y est connu, 1 de plus si un décideur y est identifié ; ramené sur 15 | 15 |
| Nos gens chez ce client | Consultant en mission 10, sinon mission terminée depuis moins de 3 ans 6 ; +2 par ancien du compte dans le vivier (5 ans, jusqu'à +6) ; +3 si une référence a l'accord du candidat ; plafonné | 15 |
| Historique de besoins | 4 pts par besoin des 24 derniers mois (jusqu'à 12) ; +3 si un R+ ou un D+ | 15 |
| DSI en place | 6 si quelqu'un est à la DSI (DSI, RSSI, CTO, directeur informatique : famille déclarée ou déduite du poste) ; +4 si au moins un interlocuteur est nommé | 10 |

**Le niveau de relation se calcule** (`src/lib/relation.ts`) : identifié s'il
existe, contacté après un appel décroché, un email ou un message, rencontré
après un rendez-vous réalisé ; seul « en confiance » se déclare, et l'on
retient le plus élevé. **La famille de direction** se déduit du poste ou du
service quand elle n'est pas déclarée (`src/lib/familles-direction.ts`).

**Les 10 comptes à travailler** : les comptes du portefeuille (pyramide et
sociétés de qui regarde), prospects, prospects qualifiés, clients inactifs
et clients (filtre « prospects seulement »), hors ESN concurrentes,
partenaires et exclus, **hors secteur public et marchés publics sauf
exception cochée** ; ex-æquo départagés par la dernière interaction la plus
ancienne, puis le nom. **La prochaine personne** (`src/lib/prochaine-personne.ts`)
suit cinq règles dans l'ordre — décideur jamais contacté ; faute de
décideur, un sponsor ou prescripteur déjà en contact ; un ancien manager cité
avec l'accord du candidat ; un décideur contacté jamais rencontré ; le
premier trou de la carte — sur les seuls contacts que la personne voit,
jamais un opposé au démarchage ni un bloqueur.

## 5. Feuille de route

Tout est développé **en local et gratuitement** jusqu'au lot 3b, qui est la
seule étape payante : on la déclenche quand l'outil est prêt.

| Lot | Contenu | Où | État |
|---|---|---|---|
| 1 · Socle prospection | Comptes, contacts, besoins, activités, tâches, listes, import Excel | Local | Fait |
| 2 · Fondations | Couche de services, archivage, journal des modifications, entité porteuse, utilisateur courant, tests | Local | Fait |
| 3a · Prêt pour la mise en ligne | PostgreSQL en Docker, infrastructure Azure décrite (Bicep) mais non déployée, connexion simulée au format Easy Auth, rôles et droits, protections des commandes destructrices | Local | Fait |
| 4 · Recrutement | Candidats, positionnements, alertes « déjà contacté », documents (stockage local en dev, SharePoint en ligne), RGPD candidats | Local | **Livré**, parcouru à l'écran le 28/10/2026 |
| 5 · Missions | Organisation en pyramide et périmètres, missions et marge, cycle de vie R+ → D+, processus Cold call → P+ → RDV, fiche consultant et intercontrat, alertes de fin, tableaux de bord, accueil par rôle | Local | **Livré**, parcouru à l'écran le 28/10/2026 |
| 6 · IA et API | API documentée et serveur MCP sur la même couche de services, connexion Microsoft déléguée, échanges Outlook, comptes-rendus Teams à valider, radar de prospection, préparation de rendez-vous | Local + tenant Microsoft (gratuit) | **Livré** ; Microsoft et IA restent à exercer (inscription d'application requise) |
| 7 · Pilotage financier | Lecture de Payfit (CRA, coûts) et Qonto (factures, paiements), rapprochement avec les missions, cinq contrôles automatiques, explorateur d'indicateurs et trois tableaux de bord financiers | Local (exports ou bac à sable) | **Livré**, parcouru à l'écran le 28/10/2026 |
| 8 · Habilitations | Les rôles deviennent des DONNÉES : habilitations composées depuis un écran, catalogue de permissions dans le code, accès sur invitation, mode « voir comme » | Local | **Livré** |
| 9a · Connexion et listes | « Mon profil » en haut à droite, « Vous êtes » rangé en outil de développement, une seule liste à choix pour tout le CRM | Local | **Livré** |
| 9b · Prospection et ouverture de compte | Vue de travail des listes de prospection, attribution en cascade des comptes, bascule prospect → client au premier D+, annonce d'ouverture en direct | Local | **Livré**, parcouru à l'écran le 05/11/2026 |
| 9c · Gestion des utilisateurs | Création rapide (« Créer comme… »), départ avec réattribution puis désactivation, suppression d'une fiche sans trace, anonymisation RGPD d'un utilisateur parti, fin des restes du rôle SUPPORT | Local | **Livré**, parcouru à l'écran le 05/11/2026 |
| 9d · Sociétés du groupe | Sociétés en données, rattachement à une ou plusieurs, périmètre pyramide ET sociétés, comptes signalés « déjà ouverts chez… », accès partagés (demande, accord, échéance, révocation), vivier commun avec sa provenance, reprise des données existantes | Local | **Livré**, parcouru à l'écran le 05/11/2026 |
| Base réelle locale | Vraies données dès maintenant sur le Mac : bases démo et réelle, bascule et badge à l'écran, commandes destructrices qui refusent la réelle, sauvegarde chiffrée quotidienne vers OneDrive avec rotation et rappel, restauration répétée | Local (Mac) | **Livré** le 05/11/2026 |
| 10 · Expérience utilisateur et pilotage | Correctifs préalables (10·0), P+ / RDV séparés et étiquetés prospect / client, pipeline Besoin ouvert → Shooté → RT → R+ → D+ / Perdu / Abandonné, objectifs en cascade (10a) ; Ma journée et Tableau de bord avec grille d'activité (10b) ; base de prospection, mode appel, fiche compte, bulle d'actions (10c) ; RT & besoins en colonnes (10d) ; sourcing éclair (10e) ; point hebdo (10f) ; challenge (10g) ; navigation à 14 entrées et lisibilité (10h). Maquettes : docs/maquettes/ | Local | **10·0 livré** le 11/11/2026 (fondateur au Groupe, création d'utilisateur tout ou rien, « voir comme » tracé au journal) ; **10a livré** le 12/11/2026 (P+ pris / RDV réalisé étiquetés prospect / client, relance du lendemain, pipeline des besoins calculé avec Perdu / Abandonné motivés, client d'avant le CRM, objectifs répartis de haut en bas avec part calculée, ETP en mission, réglages de charge, indicateurs à un seul endroit et dans l'explorateur) ; **10b livré** le 12/11/2026 (Ma journée avec charge, agenda, objectifs de la semaine, checklist du D+ et files numérotées ; tableau de bord en cascade avec jauges d'objectifs dont ETP, grille d'activité passée et planifiée, détail d'une case, mise à jour en direct) ; **10c livré** le 12/11/2026 (base de prospection par compte avec filtres métier, secteur, séniorité, statut, clients d'abord, filtres enregistrables et partageables, « Toute la base » en nombre seulement ; mode appel sur la même sélection, six résultats dont RDV pris = P+ et besoin en trois champs ; fiche compte à onglets avec bande de résumé ; bulle d'actions et recherche ⌘K ; « Mode appel » et « Base de prospection » au menu) ; **10d livré** le 13/11/2026 (RT & besoins en six colonnes à la place de la liste, glisser-déposer et boutons → / × qui ouvrent le geste du passage, montants mensuel et pondéré, probabilités réglables, référence B-0000, besoins à réveiller, avis de vente croisée dans Ma journée) ; **10e livré** le 13/11/2026 (sourcing éclair : recherche tolérante dans tout le vivier, lecture locale du CV, échange ou EC1 en un geste, « ne rien garder » sans trace, portage salarial, email d'information RGPD après aperçu et alerte à un mois dans Ma journée) ; **10f livré** le 13/11/2026 (point hebdo : chiffres de la grille figés à l'envoi, faits marquants en liens, validation par la ligne hiérarchique et « à la place de », verrou et réouverture motivée, semaine non concernée, rappels dans Ma journée, pastilles dans la grille ; l'application refuse de démarrer hors de l'heure de Paris) ; **10g livré** le 13/11/2026 (challenge : barème multi-indicateurs à points, ou un seul indicateur financier classé en valeur ; individuel ou par équipe composée à la main, calcul total ou moyenne, une personne dans une seule équipe du challenge ; classement identique pour tous, valeurs financières masquées ligne à ligne selon le droit et le périmètre du lecteur ; privé réservé à qui gère les challenges, public à ses participants ; clôture figée à l'échéance, déclenchée par une lecture et idempotente par la base, même en « voir comme » ; bandeau autonome sur le tableau de bord, accès par la bulle d'actions et ⌘K, sans entrée de menu) ; **10h livré** le 13/11/2026 (menu court en cinq sections avec Challenge dans Management ; un seul tableau de bord à cinq onglets, chacun à son adresse, le dernier ouvert retenu ; Comptes & contacts, Candidats liste / colonnes, « Mes RT » dans Besoins & RT ; administration en tuiles ; « Aller à… » dans ⌘K ; anciennes adresses redirigées ; texte courant à 15 px, rien sous 12 px, texte secondaire au contraste AA, réglage « Taille du texte » dans Mon profil ; un test garantit que chaque page garde un point d'accès) |
| 11 · Thème clair, dépôt de fichiers et démarrage | Thème clair « Blanc net », choix du thème et accent par société (11a) ; zone de dépôt partagée et démarrage R+ → RH+ → D+ par le BM qui porte le R+ (11b, prompt dans PROMPTS-LOTS.md) | Local | **11a livré** le 13/11/2026 (thème Clair par défaut, Sombre ou « Comme mon ordinateur » dans Mon profil, posé par le serveur sans clignotement ; écran de connexion selon l'ordinateur ; accent de la société de rattachement — Mistral bleu, Consulting vert —, au choix du logo pour le Groupe ; police Inter ; toutes les couleurs dans globals.css par rôle, couleur écrite en dur refusée par un test ; contraste AA mesuré sur 50 écrans dans les 4 combinaisons) ; **11b livré** le 16/11/2026 (une seule zone de dépôt de fichier pour tout le CRM, CV joignable dès la création d'un candidat ; panneau Démarrage : Propal, RH+ et D+ en un geste par le BM qui porte la mission, accord du BM du candidat seulement en cas de conflit, crédit inchangé — vérifié identique avant/après sur la démo et la base réelle) |
| Objectifs · cohérence semaine, mois, année | Un objectif annuel de référence, réparti au prorata des jours ouvrés (fériés français) en semaines, mois et trimestres qui retombent exactement sur l'année ; modification à partir de la semaine en cours sans toucher au passé ; ETP en stock ; croissance organique et marge réelle du périmètre comme objectifs ; conversion des objectifs existants. Base du variable et des lettres d'objectifs | Local | **Livré** le 16/11/2026 (objectif annuel par personne et indicateur, versions datées au rythme exact par jour ouvré, fériés français et lundi de Pentecôte réglable par année ; saisie à la semaine, au mois, au trimestre ou au total de l'année, appliquée à partir de la semaine en cours ; « saisi : 8 / mois · 6,5 en mai (17 jours ouvrés) » ; ETP en stock ; croissance organique ; marge réelle du périmètre — CA facturé moins coûts réels, intercontrat imputé au porteur de la dernière mission, « coûts non renseignés » plutôt qu'un chiffre partiel ; conversion du lot 10a avec aperçu, une fois, depuis l'Administration). Base réelle migrée le 17/11/2026, conversion des objectifs pas encore faite |
| Variable | Postes datés, barèmes versionnés et paramétrables, primes de D+ / ouverture / confirmation acquises sur jours travaillés, bonus trimestriel, marge et croissances, onglet « Mon variable », validation mensuelle figée et fichier de paie | Local | **Livré** le 16/11/2026 (7 étapes ; démo : barèmes BM et Alternant au 01/01/2026, aucune prime encore acquise faute de CRA suffisants). Base réelle migrée le 17/11/2026, aucun barème saisi |
| Débloquer en un clic | Chaque refus nomme ses manques, code par code, et dit comment les lever : sur place dans la fenêtre du blocage, « aller à » l'écran exact avec retour automatique et saisie conservée, ou à qui demander ; les refus (opposition au démarchage, « no go », fiche anonymisée…) restent sans bouton. Règle 41 | Local | **Livré** le 18/11/2026, derrière l'interrupteur `DEBLOQUER_EN_UN_CLIC` (allumé en recette, éteint en production) : recrutement (EC1, EC, Propal, RH+, remise en process), Shooté / RT / R+ et sortie d'un R+, démarrage D+ (entretiens à mener, remise en process), rendez-vous réalisé, doublons de compte et de contact, email d'information RGPD. Restent à brancher les blocages d'administration (voir `DECISIONS.md`, section 4) |
| Audit avant mise en ligne | Rapport classé par gravité (`docs/AUDIT-MISE-EN-LIGNE.md`) puis corrections : documents cloisonnés, authentification qui refuse de démarrer si elle est mal réglée, registre RGPD, performance, doublons candidats masqués, traces d'accès, journal et écran des erreurs, migrations additives vérifiées, annonces par société | Local | **Livré** le 17/11/2026 (bloquants B1–B4, importants I1, I3, I5, I9, I10, I11, I13 ; base réelle migrée après sauvegarde). Restent I2, I4, I7, I8, I12 ; I6 livré le 26/11/2026 (ligne suivante) |
| Qualité ISO 9001 | Arriver à l'audit de certification avec presque toutes les preuves dans le CRM (`docs/ISO9001-CORRESPONDANCE.md`) : registre des réclamations et actions correctives (Q1), suivi de mission et satisfaction client (Q2), évaluation des prestataires (Q3a), bilans annuels, entretiens de parcours professionnel et formations (Q3b), indicateurs et objectifs qualité (Q4), dossier ISO 9001 et revue de direction (Q5). Règle 42 | Local | **Livré** le 19/11/2026, derrière les interrupteurs `QUALITE_ISO` et `BILANS_RH`, **allumés en production** le 26/11/2026 sur décision de Louis (R1 à R12 validées, délais et modèle gardés ; date « Suivi qualité à partir du » et dates d'entrée à saisir juste après l'allumage). Cinq migrations additives, pas encore appliquées à la base réelle |
| Conservation des contacts (I6) | 36 mois réglables après le dernier échange venu du contact, sa collecte ou la fin d'une mission qu'il suivait ; écran Conservation RGPD et fiche ; prolongation motivée et anonymisation (une fiche ou une sélection) ; opposition qui survit à l'effacement en empreintes HMAC, vérifiée par les imports et les créations | Local | **Livré** le 26/11/2026. Une migration additive, pas encore appliquée à la base réelle |
| Intelligence de compte | Stratégie de chasse : parcours passé des candidats structuré (« Expériences »), rapprochement tolérant avec les comptes, anciens managers cités ; onglet Cartographie (groupe → directions → personnes, chaîne d'influence, nos gens chez ce client, références, trous de la carte) ; score explicable, 10 comptes à travailler et prochaine personne à approcher ; assistant d'IA préparé mais éteint. Règle 43 | Local | **Livré** le 25/11/2026 ; l'interrupteur `INTELLIGENCE_COMPTE` est **allumé en production** le 26/11/2026 (préalables E1 / I6 et clé des empreintes levés, poids du score gardés, registre T7 complété) ; assistant derrière `ASSISTANT_COMPTE`, éteint partout. Une migration additive, pas encore appliquée à la base réelle |
| Corrections terrain V1 | Les défauts trouvés en production : EC2 facultatif, consultant dès le RH+, salaires en euros (annuel ou mensuel), paramètres financiers et coût journalier calculé, salaire visible du porteur de mission, PTC, mission corrigeable, coût et marge sur la mission et aux tableaux de bord (variable compris), annonce d'ouverture plein écran, SIRET et Annuaire des entreprises. Règles 44 et 45 ; recette : `docs/RECETTE-CORRECTIONS-TERRAIN-V1.md` | Local | **Livré** le 02/12/2026 sur la branche `corrections-terrain-v1`, en attente de fusion (après la branche qualité). Six migrations, toutes additives, dont trois écrivent des données (journalisées) ; `ANNUAIRE_ENTREPRISES` allumé en production. À vérifier en recette : l'annonce à deux navigateurs (repli décidé : vérification toutes les 30 s) |
| Pré-remplissage | Un CV ou un export PDF LinkedIn déposé remplit « Nouveau candidat » (identité, coordonnées, poste, compétences, parcours rattaché aux comptes) ou « Nouveau contact » (poste occupé, entreprise rapprochée d'un compte, « Créer le compte prospect »), lu sur place, sans IA ; seuls les champs vides se remplissent. Même profil LinkedIn = même contact ; opposition au démarchage refusée pour un contact, signalée pour un candidat. Objectif : une fiche en moins de 30 secondes. Règle 23 | Local | **Livré** le 02/12/2026 sur la branche `pre-remplissage` ; interrupteur `PRE_REMPLISSAGE` allumé en recette, éteint en production jusqu'à la recette de Louis. Aucune migration |
| Export des données d'une personne (I7) | Droit d'accès et portabilité : « Exporter ses données » sur la fiche d'un candidat, d'un consultant, d'un contact ou d'un collaborateur produit une archive (page lisible, JSON, documents) ; permission dédiée, trace « Export » avant le fichier, salaire selon la règle 19, données de tiers exclues | Local | **Livré** le 03/12/2026 ; interrupteur `EXPORT_DONNEES_PERSONNE` allumé en recette, éteint en production. Une migration additive (la permission aux habilitations qui portent `GERER_RGPD`) |
| Contrôle du contenu des fichiers (I4) | Au dépôt d'un document et à l'import : refus des macros (Word, OpenDocument, .doc), des PDF à script, à lancement ou à fichier joint, des objets OLE, des programmes déguisés et des archives qui gonflent au-delà de 200 Mo ; macros permises dans un fichier d'import, lu par le serveur seul. SharePoint analyse en production | Local | **Livré** le 03/12/2026 ; interrupteur `CONTROLE_CONTENU_FICHIERS` allumé en recette, éteint en production. Aucune migration. Geste SharePoint : `DisallowInfectedFileDownload` |
| Node 24 | Le projet passe en Node 24 (fin de vie de Node 22 le 30/04/2027) : postes, intégration continue, déploiement, App Service | Local, puis Azure (0 €) | **Livré** le 03/12/2026 côté code ; les gestes Azure et postes sont décrits dans EXPLOITATION § 4.6, dans l'ordre |
| Payfit — journal comptable | Coût employeur de chaque salarié lu dans `accounting-v2` (débits − crédits des comptes 64, par contrat), mêmes clés que l'export déposé. Ni bulletin, ni CRA, ni notes de frais par l'API | Local | **Livré** le 02/12/2026, à vérifier avec une vraie clé ; interrupteur `CONNEXION_PAYFIT` éteint en production. Aucune migration |
| Aide à l'appel | Le mode appel affiche « Pour accrocher » : opposition au démarchage du groupe en tête, client du même secteur (code NAF) nommé seulement s'il est « référence citable », notre histoire avec le compte, les personnes rencontrées, les signaux datés et deux ou trois phrases appuyées sur ces faits. Sans IA, dans le périmètre de qui appelle. Phrases communes au groupe, réglables. Règle 46 | Local | **Livré** le 02/12/2026 ; interrupteur `AIDE_APPEL` allumé en recette, éteint en production. Une migration additive (`20261204090000_aide_appel` : code NAF, référence citable, phrases, deux permissions) |
| Documents de mission | PTC générée depuis le besoin dès le Shooté (candidat cité par son trigramme), ordre de mission et suivi de mission générés depuis la mission, à partir de modèles .docx déposés et versionnés par société. Responsable de suivi = le porteur ; cases de frais tenues sur la mission ; cinq points de suivi repris des points qualité. Vocabulaire à risque et section « Livrables » manquante signalés au dépôt, jamais corrigés : validation par avocat. Règle 47 | Local | **Livré** le 03/12/2026 ; interrupteur `DOCUMENTS_MISSION` allumé en recette, éteint en production. Une migration additive (`20261205090000_documents_mission` : deux tables de modèles, téléphone professionnel, trois cases de frais, permission). Six modèles convertis à déposer (`modeles/documents-mission/`) |
| Dossier de compétences | Depuis la fiche candidat : le dernier CV lu sur place (sans IA), rangé en dossier relisible — compétences par famille, langues, formation, expériences chronologiques, missions une par ligne — puis généré en Word sur le modèle de la société, sous trigramme. Orientation vers un besoin positionné (ordre seulement), canevas de texte de présentation, liste de ce que le CRM ne fait pas sans IA. Un nom ou une coordonnée restés dans le texte font refuser. Règle 48 | Local | **Livré** le 03/12/2026 ; interrupteur `DOSSIER_COMPETENCES` allumé en recette, éteint en production. Aucune migration, aucune permission nouvelle. Deux modèles neutres à déposer (`modeles/dossier-competences/`) |
| Connexions API (Qonto, Flunter) | Factures et clients lus par l'API Qonto, en lecture seule, mêmes clés que l'export (pas de doublon au passage de l'un à l'autre) ; appels sortants Flunter importés d'un bouton en cold calls, au nom de chacun, sans doublon, sans transcription. Clés au coffre ; sans elles, « non configuré ». Payfit : constat de l'API remis à Louis, rien codé. Pennylane : pas maintenant | Local | **Livré** le 03/12/2026 ; interrupteurs `CONNEXION_QONTO` et `CONNEXION_FLUNTER` allumés en recette, éteints en production. Aucune migration |
| Moulinette TJM | Le fichier Excel de Louis dans le CRM : coût journalier d'un salarié ou d'un freelance, tarif de référence (objectif en % du prix de vente ou en € / jour), marge d'un prix de vente, augmentation de TJM, et l'inverse coût → salaire. Fenêtre ouverte depuis le menu (Finance, sous l'Explorateur), la bulle d'actions et ⌘K ; aperçu sur la fiche candidat, la fiche consultant et le R+ d'un positionnement (règle 19 pour le salaire). Mois de salaire, transport mensuel et objectifs de marge (40 % / 25 %) dans les Paramètres financiers | Local | **Livré** le 03/12/2026 ; interrupteur `MOULINETTE_TJM` allumé en recette, éteint en production. Une migration additive (quatre colonnes des paramètres financiers) |
| Blocages d'administration | Neuf refus mènent à leur solution : mission « annuler » ↔ « terminer », accès partagé à la place d'une attribution hors société, point hebdo validé (qui le rouvre), poste occupé, habilitation portée, dernier COSMIC FOUNDER, collaborateur actif, facture à référence, coûts manquants de la marge réelle | Local | **Livré** le 03/12/2026 ; interrupteur `BLOCAGES_ADMINISTRATION` allumé en recette, éteint en production. Aucune migration |
| Index unique du SIREN | Un compte = un SIREN garanti par la base : index unique sur le SIREN sans espaces, archives comprises. La migration refuse de s'appliquer s'il reste des doublons ; la mise en production les vérifie avant la sauvegarde et s'arrête sans rien toucher | Local | **Livré** le 03/12/2026. Une migration (index seul). Sans interrupteur : un index ne s'éteint pas. Préalable : fusionner les doublons en production |
| Correctif · Import des panels | Importer les panels Excel de prospection MISTRAL et CONSULTING tels qu'ils sont tenus : code de suivi « S » et couleur des lignes (statut, étiquettes, opposition au démarchage), initiales des BM mémorisées, société choisie à l'import, numéros FullEnrich lus, compte rendu chiffré | Local | **Livré** le 25/11/2026, sans interrupteur. Une migration additive (`20261125220000_import_des_panels`), non appliquée à la base réelle du Mac (sans usage). Import réel : fiche « Importer un panel », `docs/EXPLOITATION.md` § 5 ter |
| Lot 11a · Bibliothèque documentaire | Plan de classement paramétrable (processus, types, durées de conservation, codification, règle de rangement versionnée) ; bibliothèque des modèles lue par tous, gérée par le COSMIC FOUNDER ; chaque document classé à sa naissance (société, processus, statut) et rangé sous la référence de sa fiche (« C-0142 »), jamais un nom ; recherche cloisonnée ; section 7.5 du dossier ISO ; PTC devient PTF à l'écran | Local, puis Azure (0 €) | **Livré** le 03/12/2026, interrupteur éteint en production (règle 50) ; contrats générés et pièces rattachées à une mission ou un collaborateur : 11b |
| Lot 11b · Contrats et vigilance | Modèles de la bibliothèque proposés à leur étape (Propal, RH+, D+, renouvellement, variable, matériel) selon statut, cadre et CDI/CDD ; brouillon généré puis version signée déposée dessus ; données du contrat sur la fiche candidat (jamais naissance ni sécurité sociale) ; vigilance URSSAF d'un sous-traitant dès 5 000 € HT, qui bloque le D+ ; contrats clients sous le compte, rappel deux mois avant l'échéance ; documents rangés sous la référence de leur fiche (M-, E-, U-, B-, C-) | Local, puis Azure (0 €) | **Livré** le 03/12/2026, interrupteur `CONTRATS_VIGILANCE` éteint en production (règle 51) |
| Lot 12 · Exports | Listes de prospection, comptes et contacts en Excel (filtres et tri de l'écran, opposition au démarchage marquée) ; tableaux de bord, variable, objectifs, point hebdo et revue de direction en Excel (ce qui est affiché) et en PDF (impression de la page) ; réservé aux Founders (`EXPORTER_DONNEES`), revue de direction au COSMIC FOUNDER ; chaque export tracé (qui, quoi, combien de lignes) dans Traces d'accès ; aucun export groupé | Local, puis Azure (0 €) | **Livré** le 03/12/2026, interrupteur `EXPORTS` éteint en production (règle 52) |
| Lot 14 · Pas de double appel | Un contact avec qui un BM a eu un vrai échange (appel décroché, message reçu, RDV) lui est réservé 90 jours — ou jusqu'à son prochain RDV pris ou sa prochaine relance s'ils sont plus loin (16/12/2026) —, 14 après un appel ou un message sans réponse (réglables) : il sort du mode appel des autres, entre sociétés comme au même numéro de téléphone, et la base et sa fiche disent « Suivi par X jusqu'au JJ/MM ». Un contact client n'est dans le mode appel de personne : son porteur le retrouve dans « Ma journée » après 30 jours de silence. Libération par qui suit, sa ligne ou le COSMIC FOUNDER (`LIBERER_RESERVATIONS`) | Local, puis Azure (0 €) | **Livré** le 07/12/2026, interrupteur `ANTI_DOUBLE_APPEL` éteint en production (règle 54) |
| Lot 13 · Journal réservé | La carte « Journal des modifications » (compte, contact, besoin, candidat, consultant, mission), le journal d'une réclamation et de ses actions, les traces d'accès et le nom de qui a anonymisé une fiche ne se lisent que par le COSMIC FOUNDER (`VOIR_JOURNAL`) ; « voir comme » montre ce que voit la personne regardée ; l'export RGPD d'une personne garde son journal | Local, puis Azure (0 €) | **Livré** le 04/12/2026, interrupteur `JOURNAL_RESERVE` éteint en production (règle 53) |
| Fiche mission, dépôt de pièce, RDV Flunter | Une pièce de candidat se dépose par qui voit sa fiche (règle 51) ; fiche mission en bandeau d'identité et deux colonnes, dont l'interlocuteur client (règle 77) ; un rendez-vous noté dans Flunter attend sa confirmation en P+ dans Ma journée de qui a appelé, date obligatoire (règle 25) | Local | **Livré** le 10/12/2026 ; interrupteur `RDV_FLUNTER_A_CONFIRMER` allumé en recette, éteint en production. Aucune migration |
| Nettoyage des interrupteurs | Les fonctions terminées perdent leur interrupteur et leur ancienne règle « éteinte » ; « Contrôles de mise en ligne » ne liste plus que les coupe-circuits (Annuaire, Qonto, Payfit, Flunter, correspondance besoin) et le dossier de compétences, éteint. Règle 40 | Local | **Livré** le 10/12/2026. Aucune migration |
| Tableau de bord : hors pilotage commercial et filtre société | Un profil non commercial (CFO, CTO…) coché « Hors pilotage commercial » quitte « Mon équipe », son total et la cascade d'objectifs, sans quitter la pyramide ; « Mon équipe » ne liste que les personnes de la société choisie (Mistral, Consulting), le Groupe toute la pyramide. Règles 63 et 73 | Local | **Livré** le 11/12/2026. Migration additive `20261231240000_hors_pilotage_commercial` |
| Société des candidats et consultants | Chaque candidat et consultant porte une société (Mistral, Consulting) : choisie à la création si l'on en a plusieurs, modifiable sur la fiche, affichée et filtrable dans les listes Candidats et Consultants — sans cloisonner le vivier. Les Founders apparaissent sous chaque société dans « Mon équipe ». Règles 32 et 73 | Local | **Livré** le 11/12/2026. Migration additive `20261231250000_entite_candidat` (avec reprise journalisée) |
| Flunter en production | Les quatre fonctions Flunter (import des appels, relecture automatique, envoi des listes avec « ne pas appeler », RDV à confirmer en P+) allumées en production, la clé `FLUNTER_CLE_API` étant posée au coffre de production. Règle 25 | Local | **Livré** le 11/12/2026 ; interrupteurs `CONNEXION_FLUNTER`, `FLUNTER_AUTO`, `ENVOI_FLUNTER`, `RDV_FLUNTER_A_CONFIRMER` allumés en recette ET en production. Aucune migration |
| Interface instantanée | Chaque clic répond tout de suite : barre fine en haut à chaque changement de page, valeur modifiée sur place affichée aussitôt (et remise si le serveur refuse, avec le message), listes cochées et points hebdo envoyés ou validés anticipés, mode appel qui affiche le résultat choisi et ne peut pas enregistrer deux fois. Règle 78 | Local | **Livré** le 11/12/2026. Aucune migration, aucun service touché |
| « Déjà rencontré » | Un rendez-vous pris (P+) sort le contact de toutes les listes de prospection et le range dans la liste « Déjà rencontré » de qui a pris le rendez-vous : une campagne Flunter froide ne rappelle plus quelqu'un qu'on a rencontré, et cette liste peut s'envoyer à Flunter pour une relance voulue. Règle 79 | Local | **Livré** le 11/12/2026. Migration additive `20261231260000_liste_deja_rencontre` |
| Prévisionnel en jours facturables | Le CA et la marge prévisionnels, et le réel estimé (CRA théorique), se comptent en jours facturables — le paramètre « jours facturables par an » des Paramètres financiers, celui de la moulinette — et non plus sur tous les jours ouvrés. Le CRA réel ne change pas. Sans paramètre, repli signalé sur les jours ouvrés. Règle 57 | Local | **Livré** le 11/12/2026. Aucune migration |
| Liste depuis la sélection | Dans le Mode appel, « Nouvelle liste depuis cette sélection » fait des critères en cours (métier, secteur, poste, séniorité, localisation, entreprise, recherche) une liste de prospection, d'un nom. Figée à l'instant ; les contacts qui ne peuvent pas y entrer (opposés, clients, suivis par un collègue) sont nommés avec leur raison ; au-delà de 20 000, refus. Aussi dans Comptes & contacts, onglet Contacts : « Nouvelle liste avec ces filtres » prend tous les contacts visibles, clients et suivis par un collègue compris ; seuls les opposés et les archivés sont écartés. Et depuis la page d'une liste, « Ajouter depuis la base » remplit cette liste EXISTANTE avec les mêmes filtres ; les déjà présents sont comptés à part. Règle 80 | Local | **Livré** le 11/12/2026. Aucune migration |
| Résultat Flunter corrigé | Un résultat d'appel corrigé dans Flunter après l'import (« Ne répond pas » → « Rendez-vous pris ») se reporte sur la fiche du contact à la relecture suivante (deux derniers jours) : statut Flunter, statut du contact et alerte « RDV à confirmer ». L'appel n'est jamais recréé ; Mes connexions dit combien de résultats ont été mis à jour. Règle 25 | Local | **Livré** le 11/12/2026. Aucune migration, aucun interrupteur |
| Contact multi-sociétés | Un contact appartient à une ou plusieurs sociétés (Mistral, Consulting) : il se voit dans chacune, ses sociétés se changent sur sa fiche, dans Comptes & contacts, dans une liste et dans le Mode appel (seulement celles dont on fait partie ; les Founders, toutes), et un filtre « Société » (la société active par défaut, « Les deux » d'un clic) range les listes. Changer le compte d'un contact ne change pas ses sociétés. Règle 81 | Local | **Livré** le 11/12/2026. Migration additive `20261231270000_contacts_societes` (reprise : une ligne par contact) |
| Envoi Flunter par lots | Une liste part à Flunter en entier, d'un seul clic, par lots de 100 contacts que l'écran enchaîne en disant où il en est ; une coupure ou une limite de Flunter se reprend sans rien doubler. Seuls les numéros français partent : un numéro étranger ou non valide reste sur la fiche et le contact est nommé. Au réimport d'un panel, un numéro illisible (« x », tronqué) est remplacé par celui du fichier ; un numéro valide ne bouge jamais. Règles 5 et 25 | Local | **Livré** le 14/12/2026. Aucune migration, aucun interrupteur |
| Ma journée actionnable | Ma journée ne montre plus que ce qui est à faire : rendez-vous à confirmer, clients à rappeler, pipeline (RT, besoins, RDV de la semaine, tâches) et le suivi replié. Le conseil « N appels pour poser N RDV », la carte des objectifs du mois et les comptes à travailler en sont retirés. Règle 63 | Local | **Livré** le 14/12/2026. Affichage seulement, aucune migration |
| Corriger un échange | Un échange saisi à la main (appel, email, rendez-vous, note) se corrige depuis l'historique : objet, compte rendu, date, lieu, type ou résultat, sans changer ce qu'il compte dans l'entonnoir. Un échange remonté de Flunter ou d'Outlook (un RDV Outlook confirmé compris) ne se corrige que dans son compte rendu, depuis le 22/12/2026. Règle 82 | Local | **Livré** le 14/12/2026 ; compte rendu des échanges remontés le 22/12/2026 (branche `lot/outlook-horizon-compte-rendu`). Aucune migration |
| Flunter sans double appel, vues partagées | L'envoi d'une liste à Flunter écarte et nomme les contacts réservés par un collègue ; un contact travaillé après l'envoi sort des campagnes des autres et reste dans celle de qui l'a réservé (**remplacé le 18/12/2026**, ligne « Composition de liste » ci-dessous). L'onglet Contacts propose des vues partagées (un nom, des filtres), gérées par les Founders, ouvertes par tous dans leur propre périmètre. Règles 25, 54, 80, 83 | Local | **Livré** le 14/12/2026. Migration additive `vues_contacts_partagees` |
| Flunter & composition de liste : le CRM ne refuse rien tout seul | Une liste part EN ENTIER vers Flunter ; la réservation ne retire plus personne d'une campagne (seuls l'opposé et le contact sorti de la liste en sortent). À la composition (Mode appel, onglet Contacts), quatre cases — clients, RDV à venir, appelés ces 14 jours, réservés par un collègue (seule cochée par défaut) ; chaque écarté est nommé et s'ajoute d'un clic. L'opposition au démarchage reste toujours exclue. Règles 25, 54, 80 | Local | **Livré** le 18/12/2026, fusionné dans `main`. Aucune migration |
| Le CRM ne refuse rien PARTOUT, plusieurs listes par contact | Toute entrée dans une liste — case de la fiche, ajout en masse, import, déplacement, composition — passe par la même porte : quatre cases (clients, RDV à venir, appelés ces 14 jours, réservés par un collègue, seule cochée par défaut), l'opposition toujours exclue, chaque écarté nommé avec « Ajouter quand même ». Un contact peut être dans plusieurs listes. Un RDV pris l'ajoute à « Déjà rencontré » sans le retirer de ses autres listes. Règles 79, 80, 87 | Local | **Livré** le 18/12/2026 , fusionné dans `main`. Aucune migration |
| Bulle d'actions déplaçable | La bulle « Actions » se glisse où l'on veut (souris ou doigt), sa place est gardée par navigateur et ramenée dans l'écran ; double-clic pour la remettre en bas à droite. Règle 84 | Local | **Livré** le 14/12/2026. Aucune migration |
| Statuts de contact nettoyés | « En discussion » devient « À relancer », « Intéressé » devient « Rencontré » ; « Besoin détecté » n'est plus un résultat d'appel proposé (les anciens restent lisibles). Règle 14 | Local | **Livré** le 14/12/2026. Aucune migration |
| Corriger l'adresse e-mail | Une adresse mal tapée à l'invitation se corrige depuis la ligne de l'utilisateur (Utilisateurs, Organigramme), sans rien supprimer ni exiger l'absence de trace : la connexion Microsoft et les appels Flunter suivent. Réservé à qui gère les utilisateurs ; le compte créateur ne se corrige que par lui-même, un Admin CRM que par le créateur ; une adresse déjà prise est refusée en nommant qui l'a. Au journal, hors de l'API. Règles 15, 31, 61 | Local | **Livré** le 15/12/2026. Aucune migration, aucun interrupteur |
| RDV Flunter : « C'est déjà fait » | Sur chaque « RDV pris via Flunter à confirmer » de Ma journée, « Voir la fiche » mène aux échanges du contact et « C'est déjà fait » retire la ligne sans créer de P+, quand le rendez-vous a déjà été saisi à la main. Un nouvel appel « RDV pris » rouvre l'alerte ; le dédoublonnage automatique ne change pas. Règles 9, 20, 25 | Local | **Livré** le 15/12/2026. Migration additive `rdv_flunter_traites`, aucun interrupteur nouveau (`RDV_FLUNTER_A_CONFIRMER`) |
| Transcription des appels Flunter | La transcription d'un appel Flunter et son résumé sont gardés sur l'échange importé et se lisent, repliés, dans l'historique de la fiche contact. Décision de Louis qui revient sur « ni transcription, ni résumé » : vidés à l'anonymisation, rendus par l'export RGPD, jamais envoyés à Claude ; l'audio (enregistrement, messagerie) n'entre toujours pas. Règles 16, 25, 60 | Local | **Livré** le 15/12/2026. Migration additive `transcription_flunter`, aucun interrupteur |
| Ma journée : « À recontacter » | Dans Ma journée, sous les cartes business, la liste de mes contacts à qui une relance est due ou prévue, avec sa date (en retard en rouge, « à planifier » sans date), « Appeler » et « Voir la fiche ». C'est la sélection « À relancer » du Mode appel, « mes contacts » : « Voir les N » rouvre le même filtre. Le statut « À relancer » (posé par un « Rappeler », Flunter compris) entre désormais dans ce filtre. Règles 17, 20, 21, 63 | Local | **Livré** le 15/12/2026. Aucune migration, aucun interrupteur |
| « À recontacter » : relances datées seulement | Le bloc de Ma journée ne montre plus que les relances DATÉES convenues, et jamais un contact qui a un rendez-vous pris à venir. Les contacts là par leur seul statut, sans date (« à planifier »), en sortent. Le filtre « À relancer » du Mode appel revient comme avant : le statut « À relancer » n'y entre plus. Règles 17, 20, 21, 63 | Local | **Livré** le 15/12/2026. Aucune migration, aucun interrupteur |
| « Rencontré » au RDV réalisé, onglet « Mes RDV » | Un rendez-vous PRIS (Mode appel, fiche, Flunter « RDV pris ») laisse le contact « Contacté » ; seul un RDV confirmé RÉALISÉ (fiche contact, Ma journée, ou saisi passé) le fait « Rencontré ». Nouvel onglet « Mes RDV » au Tableau de bord : mes rendez-vous ou ceux de mon équipe, Date · Client · Contact · Fonction · Statut (Prévu, Effectué, No-show, Annulé) · Information · Action, lignes teintées par état, filtres par état et par portée. Règles 17, 20, 21, 33, 34, 85 | Local | **Livré** le 16/12/2026. Aucune migration, aucun interrupteur |
| Mes RDV : la colonne Client suit le contact | Un rendez-vous consigné avant que le contact ait un compte affichait « — » dans la colonne Client. Elle montre désormais le compte du rendez-vous, sinon le compte actuel du contact. Affichage seul : rien n'est réécrit, aucun chiffre ne change. Règle 85 | Local | **Livré** le 20/12/2026, fusionné dans `main` le 21/12/2026. Aucune migration, aucun interrupteur |
| Objectifs : onglet « Mon point hebdo » | La page Objectifs porte un onglet « Mon point hebdo » qui ouvre le point hebdo de la personne connectée (le même que ⌘K et la bulle d'actions). Le menu de gauche ne change pas. Règles 34 et 36 | Local | **Livré** le 21/12/2026, fusionné dans `main` le 21/12/2026. Aucune migration, aucun interrupteur |
| « Mon équipe » hiérarchique et Cockpit | « Mon équipe » commence par le lecteur (racine marquée « moi »), sa chaîne dessous ; des personnes de même responsable sont au même niveau ; le total est celui de moi + mon équipe. « Détail par semaine » s'ouvre déplié ; l'onglet du tableau de bord se lit « Cockpit ». Les lignes disent « Prénom N. », le nom complet au survol. Le suivi des candidats gagne les colonnes Poste et Prétention (réservée, règle 55). Règles 34 et 63 | Local | **Livré** le 21/12/2026, fusionné dans `main` le 21/12/2026. Aucune migration, aucun interrupteur |
| Exclusivité Flunter et déjà rencontrés | Un contact n'est jamais dans deux campagnes Flunter : le premier envoi le garde, les suivants l'écartent et le nomment. Un contact déjà rencontré (liste « Déjà rencontré ») n'est rappelé ni en campagne froide ni dans le Mode appel, sauf depuis sa liste « Déjà rencontré » (campagne de relance de son BM) ; sa fiche reste appelable. Filtre région dans l'onglet Contacts. Règle 94 | Local | **Livré** le 21/12/2026, fusionné dans `main` le 21/12/2026. Aucune migration, aucun interrupteur |
| Territoires A : département du contact | Un contact a son code postal ; son département se lit sur lui, sinon sur le siège de son compte. Filtres Département dans le Mode appel et l'onglet Contacts, colonnes « Code postal » et « Département » à l'export, colonne « Code postal du contact » à l'import (jamais un code saisi remplacé). Règle 95 | Local | **Livré** le 21/12/2026, fusionné dans `main` le 21/12/2026. Migration additive `code_postal_contact`, aucun interrupteur |
| Territoires B : zones réservées | Dans une société, un département se réserve à un Business Manager (Administration › Territoires, Founders). Ses prospects sortent de la prospection FROIDE des autres BM (Mode appel, envoi Flunter, composition de liste — case cochée par défaut), écartés et nommés ; la fiche porte un badge « Réservé à … », jamais un masquage. Une attribution l'emporte sur la zone. Règle 96 | Local | **Livré** le 21/12/2026, fusionné dans `main` le 21/12/2026. Migration additive `reservations_territoire`, aucun interrupteur |
| Territoires C : contacts d'un collègue visibles, coordonnées réservées | Un BM voit tous les contacts de sa société (nom, poste, entreprise, qui les suit, missions en cours du compte en résumé) ; email, fixe et mobile ne se voient que pour ses contacts et les libres que personne d'autre n'a rencontrés. Masqué par le service : liste, fiche, Mode appel, export, API ; taper son email ne le fait pas remonter. L'écriture reste cloisonnée. Règle 97 | Local | **Livré** le 21/12/2026, fusionné dans `main` le 21/12/2026. Aucune migration, aucun interrupteur |
| Recherche « Prénom Nom » partout | Taper « Jean Dupont » ou « Dupont Jean » trouve la fiche : chaque mot doit figurer dans au moins un champ. Candidats, consultants, Mode appel, listes, missions, utilisateurs, « Positionner un candidat ». Règle 2 | Local | **Livré** le 21/12/2026, fusionné dans `main` le 21/12/2026. Aucune migration, aucun interrupteur |
| Corriger un EC | « Modifier » sur chaque entretien enregistré : compte rendu, avis, date et intervieweur se corrigent (jamais le niveau), journalisés, jamais en « voir comme » | Local | **Livré** le 21/12/2026, fusionné dans `main` le 21/12/2026. Aucune migration, aucun interrupteur |
| Type d'acquisition d'un candidat | « Arrivé par » : Annonce, Sourcing ou Non précisé, à côté de la source (l'outil). Choisi au sourcing éclair, repris par l'import, modifiable sur la fiche ; Indicateurs qualité ventile les sourcés par type d'acquisition. Règle 92 | Local | **Livré** le 21/12/2026, fusionné dans `main` le 21/12/2026. Migration additive `type_acquisition_candidat`, aucun interrupteur |
| Références de candidats | Les références qu'un candidat donne se saisissent sur sa fiche ; son porteur les retrouve dans Ma journée (« Références à prendre ») et dans une séance dédiée, appelle d'un clic, consigne l'appel et, une fois la référence prise, peut en faire un contact. Jamais sans l'accord du candidat, jamais vers une personne opposée, jamais une réservation de contact. Règle 93 | Local | **Livré** le 21/12/2026, fusionné dans `main` le 21/12/2026. Migration additive `references_candidats`, aucun interrupteur |
| RDV Outlook : la fenêtre tenue | Ma journée ne montre plus de rendez-vous Outlook lointains (septembre 2027) et ne perd plus ceux des prochaines semaines : l'agenda se lit du plus proche, la fenêtre va désormais jusqu'à trois mois devant, et tout rendez-vous hors fenêtre est écarté. Règle 89 | Local | **Livré** le 21/12/2026, fusionné dans `main` le 21/12/2026. Aucune migration, aucun interrupteur |
| Import de candidats : « Rapprocher par nom » | Une case de l'import des candidats, décochée par défaut, pour reprendre un fichier historique sans email, LinkedIn ni téléphone : une ligne complète la SEULE fiche active du même nom (champs vides seulement) ; homonymes et noms introuvables ne sont ni touchés ni créés, le compte rendu les liste. Règles 4, 5, 9 | Local | **Livré** le 20/12/2026, fusionné dans `main` le 21/12/2026. Aucune migration, aucun interrupteur |
| Recherche de Comptes & contacts | Une seule recherche en haut de Comptes & contacts : remplie, elle montre les comptes ET les contacts qui correspondent, en deux sections, chaque ligne vers sa fiche ; « Voir les N » ouvre l'onglet filtré. « Jean Dupont » comme « Dupont Jean » trouvent le contact : la recherche se fait par mots, pour les comptes aussi. Rien hors de son périmètre n'apparaît. Règles 2, 17, 21, 86 | Local | **Livré** le 16/12/2026. Aucune migration, aucun interrupteur |
| Réservation par étapes, « Déjà contacté » | Après un vrai échange, un contact reste réservé à qui l'a eu jusqu'à la plus lointaine de deux dates : la fenêtre réglée (~90 jours) depuis cet échange, ou son prochain rendez-vous pris ou sa prochaine relance prévue. Un RDV booké dans six mois garde le prospect six mois ; une relance dépassée ne prolonge rien. Dans la liste du Mode appel, un prospect revenu au pool mais déjà échangé porte « Déjà contacté par X · dernier échange le JJ/MM ». Règles 54, 74 | Local | **Livré** le 16/12/2026. Aucune migration, aucun interrupteur |
| Listes par BM (lot 1 sur 3) | Chaque liste de prospection a un BM, qu'un Founder change d'un clic (après un aperçu des comptes attribués à un autre BM). Un compte n'est jamais coupé entre deux BM par une répartition. (Depuis le 18/12/2026, un contact peut être dans plusieurs listes.) « Terminer / Rouvrir » une liste. « Répartir entre BM » (Founders) depuis Comptes & contacts et le Mode appel : aperçu, parts égales ou un nombre par BM, puis listes créées ou complétées. Administration › Chevauchements des listes montre, sans corriger, les contacts déjà dans plusieurs listes. « Porteurs des comptes » (Founders) dit qui porte quels comptes et les réattribue en masse entre BM, clients exceptés ; « Terminer plusieurs listes » libère d'un geste les contacts des anciennes listes. Lots 2 et 3 (Flunter) : la campagne d'une liste appartient à son BM ; sortir d'une liste retire de la campagne ; « Appels Flunter de l'équipe » (Founders) consigne chaque appel à son auteur réel, met de côté un auteur inconnu, pose tout de suite une opposition dite au téléphone, et la fiche contact dit de quelle liste et de quel BM venait l'appel. Interrupteur éteint, Flunter se comporte exactement comme avant (prouvé par un test). Règle 87 | Local | **Livré** le 16/12/2026, interrupteur `LISTES_PAR_BM` éteint en production. Migrations additives `20261231310000_listes_par_bm` et `20261231320000_listes_par_bm_flunter` |
| RDV Outlook à confirmer | Les rendez-vous de l'agenda Outlook de chacun avec un contact du CRM (14 jours en arrière, un an devant depuis le 22/12/2026, branche `lot/outlook-horizon-compte-rendu`) apparaissent dans SA Ma journée, « à confirmer » ; un clic, le compte rendu et la prochaine action (facultatifs), et le P+ est consigné à son nom. Rien n'est écrit sans ce clic, rien n'est lu en « voir comme », rien n'est écrit chez Microsoft. La connexion Microsoft s'ouvre en ligne (adresse de retour corrigée) ; la manip Entra de Louis est dans EXPLOITATION. Règle 88 | Local | **Livré** le 18/12/2026 ; coupe-circuit `AGENDA_OUTLOOK` allumé en recette et en production le 18/12/2026 (fusionné dans `main`). Aucune migration |
| Visibilité consultants et retour arrière | Un consultant en mission ne se voit plus que de ceux qui le suivent (son porteur, le porteur de sa mission, leur ligne, les Founders) — liste Consultants, fiche et titre de page compris ; disponible ou en intercontrat, il reste visible de tous. Les chiffres de la page (consultants, intercontrat, taux) restent ceux de tout le groupe, les mêmes pour tous. Chaque consultant dit qui le suit et son manager. Dans Besoin & RT, le bouton ← (ou le glisser) ramène un candidat d'une étape : R+ → RT en annulant la mission « à démarrer » avec son motif, RT → Shooté ; un D+ verrouille. Règles 17, 19 et 33 | Local | **Livré** le 17/12/2026, sans interrupteur ni migration |
| Attribution, visibilité, recherche | Un import sans colonne BM ni « Attribuer à » fait naître des fiches SANS porteur (jamais à qui importe) ; « Libérer » rend non attribués des comptes de son équipe, ou les fiches d'un import (Porteurs des comptes, Founders). Comptes & contacts montre tous les comptes et contacts de sa société : ceux d'un collègue GRISÉS, « Suivi par », « Demander l'accès », sans coordonnées. « Neomi » trouve « Néomi » (Comptes & contacts, ⌘K, Mode appel). La toute première lecture Flunter d'une personne remonte 90 jours. « Listes par BM » et le dossier de compétences par règles deviennent PERMANENTS (interrupteurs retirés). | Local | **Livré** le 18/12/2026 (branche, pas fusionné), migration additive `recherche_sans_accents` |
| Bonus / malus de challenge | Des points ajoutés ou retirés à la main à un participant, motif obligatoire, visibles de tous ; s'ajoutent au score sans rien recalculer. | Local | **Livré** le 18/12/2026, migration additive |
| Nationalité du candidat | Texte libre sur la fiche candidat et consultant, visible de qui voit la fiche ; import (case vide seulement), anonymisation, export RGPD. | Local | **Livré** le 18/12/2026, migration additive |
| Importer des CV | Plusieurs CV d'un coup (page d'import › « Importer des CV ») : chacun crée sa fiche par la porte du sourcing éclair, ou complète celle qui existe (CV attaché si elle n'en a pas, champs vides seulement). Société, source et « Sourcé par » choisis une fois ; envoi par lots avec une barre de progression ; un bilan où chaque CV est nommé (créé, attaché, complété, nom corrigé, déjà connu, échec). Règle 71 | Local | **Livré** le 18/12/2026, fusionné dans `main`. Aucune migration |
| Import CV robuste | Le nom de chaque fiche vient du nom du fichier (« NOM Prénom »), le texte du CV n'étant qu'un secours ; un CV scanné, un faux « .pdf » ou un email invalide n'empêchent plus la fiche. Ré-importer un paquet ne crée aucun doublon : une fiche est retrouvée par son CV (même fichier, même contenu), son email, son téléphone ou son profil. Les noms faux d'un premier import (« Centres d'intérêt ») sont remplacés par celui du fichier, s'ils n'ont pas été modifiés à la main. Règle 71 | Local | **Livré** le 18/12/2026, fusionné dans `main`. Migration additive `20261231380000_empreinte_document` |
| RDV plus clairs et statuts en couleur | Un rendez-vous se lit « RDV planifié / effectué / annulé / non honoré (client absent) », un seul badge coloré et sa date en évidence sur la fiche. Statuts de contact : « Intéressé », « Rencontré » (posé seulement quand un RDV est effectué), « Pas le bon interlocuteur » (avec « Créer le bon interlocuteur ») ; « À relancer » est retiré (ses contacts passent « Contacté »). Un appel ne fait plus redescendre un contact « Intéressé » ou « Rencontré ». Badges aux bordures franches. Règle 14 | Local | **Livré** le 18/12/2026, fusionné dans `main`. Migration additive `20261231390000_statuts_contact_rencontre` |
| Panels : codes de suivi corrigés | Dans un panel importé, une ligne RDV devient un vrai rendez-vous (P+ au nom du BM, daté par le commentaire si possible, le commentaire en compte rendu) : le contact est « déjà rencontré » et sort de la prospection à froid. Un RDV daté dans le futur reste « pris » (pas encore « Rencontré ») mais sort déjà de la prospection à froid. ECHANGE fait « Contacté ». « Intéressé » ne se pose plus, ni à la main ni par Flunter (un « warm / hot lead » fait « Contacté ») ; les fiches qui le portent l'affichent toujours. Règles 5, 14, 25, 79 | Local | **Livré** le 22/12/2026, fusionné dans `main`. Aucune migration, aucun interrupteur |
| Candidats : recherche, vocabulaire, mobilité, diplôme | « metrologie » trouve « Métrologie » dans les candidats. Sur la fiche, chaque présentation se lit comme dans Besoins & RT (« CV envoyé le … · RT le … · R+ le … · D+ le … ») et « Présenter à un client » positionne le candidat sur un besoin actif. La liste se filtre par mobilité. Le diplôme (intitulé, école, année) se saisit sur la fiche, visible de qui voit le candidat, à part du dossier RH. Règles 2, 14, 17, 42, 64 | Local | **Livré** le 22/12/2026, fusionné dans main. Deux migrations additives, aucun interrupteur |
| Jauges du Cockpit et taux réel des Objectifs | Les jauges du Cockpit disent leur état d'un coup d'œil : anneau en pointillés sans objectif, halo doré et « +X » au-delà, badge de conversion ▲ / ▼, barre prospects / clients sous P+ et RDV. Dans Objectifs, le taux réel des six derniers mois clos s'affiche sous chaque taux cible, vert ou rouge face à une cible saisie, neutre sinon. Aucun calcul changé. Règles 1, 20, 21, 33 | Local | **Livré** le 23/12/2026, fusionné dans main. Aucune migration, aucun interrupteur |
| Changer l'auteur d'un échange | Un rendez-vous ou un échange mal attribué (consigné par qui importe un panel au lieu du vrai BM) se recrédite à la bonne personne, depuis la ligne de l'historique : le contact entre dans « Déjà rencontré » du nouvel auteur et, sans porteur, lui est attribué. Réservé aux Founders, journalisé, hors de l'API. Règles 29, 61, 79, 98 | Local | **Livré** le 23/12/2026, fusionné dans main. Une migration additive, aucun interrupteur |
| Flèches de l'entonnoir vers R+ | Bandeau des Objectifs : les flèches entre les étapes pointent vers R+ (←) — l'activité remonte vers le résultat. Purement visuel : ordre, calculs, taux et paire d'étapes inchangés (contrôle 139) | Local | **Livré** le 23/12/2026, branche `lot/fleches-entonnoir`, fusionnée le 23/12/2026. Aucune migration, aucun interrupteur |
| Recrutement chez un client, mail no go | Onglet « Recrutement » de Besoins & RT : un client recrute en interne un candidat présenté (chasse de tête), objet à part, hors de toute statistique ; la victoire fait « Recruté chez le client » sans mission, et le fee (salaire × %) compte à part en « CA recrutement » du porteur. « Profil recherché » en grande zone ; mail no go pré-rempli (mailto) depuis des modèles gérés par les Founders. Règle 99 | Local | **Livré** le 23/12/2026, branche `lot/recrutement-nogo`, fusionnée le 23/12/2026. Migration additive `recrutement_client_mail_no_go`, aucun interrupteur |
| Créer un besoin : un seul point d'entrée | « Créer un besoin », depuis Besoins & RT, ⌘K, la bulle, un compte ou un candidat, ouvre un choix à deux cartes décrites — Prestation (mission, comptée dans les stats) ou Recrutement (le client embauche, hors stats, un fee) —, rien de pré-coché. Chaque formulaire et chaque fiche porte un bandeau qui nomme son type ; aucune conversion, une erreur s'archive et se recrée (règle 100, contrôle 140) | Local | **Livré** le 24/12/2026, branche `lot/choix-type-besoin`, fusionnée le 24/12/2026. Aucune migration, aucun interrupteur |
| Écarter et répondre | Sur la fiche d'un candidat en recrutement, « Écarter et répondre » le passe en no go et ouvre le mail de réponse, en un geste (on choisit le modèle s'il y en a plusieurs). Ouvrir le mail note seul « mail de no go ouvert le … par … » ; « Marquer comme envoyé » disparaît. Rien en « voir comme » (règle 99, contrôle 141) | Local | **Livré** le 24/12/2026, branche `lot/ecarter-et-repondre`, fusionnée le 24/12/2026. Aucune migration, aucun interrupteur |
| Disponibilité en délai, nationalité en choix | Fiche, liste, formulaire et sourcing éclair : la disponibilité se choisit en délai (Immédiate · Sous 1 mois · Sous 3 mois · Sous 6 mois · Au-delà de 6 mois) avec une date indicative « ≈ » ; une date précise, facultative, prime. Filtres, suivi et correspondances lisent l'une ou l'autre. La nationalité se choisit (Française · UE · Hors UE) ; les anciens textes sont rangés, gardés en « saisie d'origine », « À préciser » sinon. L'autorisation de travail ne bouge pas et ne se déduit jamais (règles 16 et 101, contrôle 142) | Local | **Livré** le 29/12/2026, branche `lot/disponibilite-nationalite`, pas encore fusionnée. Deux migrations additives, aucun interrupteur |
| Taux à double sens, Réglages généraux | Bandeau d'une société : taper une valeur recalcule le % qui y entre, taper un % re-déduit la valeur aval de la période ; le dernier tapé fait foi, l'amont ne bouge jamais. « Réglages généraux » réduit à cinq blocs ; jauge de charge, pipeline pondéré et écrans de conversion retirés. Règles 21, 33, 38, 63 | Local | **Livré** le 23/12/2026, branche `lot/taux-double-sens-reglages`, fusionnée le 23/12/2026. Aucune migration, aucun interrupteur |
| Objectifs : grille en dégradé, total en somme | La grille « Détail par semaine » se colore en cinq bandes (rouge → vert), semaines à venir comprises, « RDV planifiés » sur l'objectif de P+ ; « Total du périmètre » = part perso + N-1, en lecture seule, lu partout (grille, point hebdo, Ma journée, Cockpit). Règles 21, 33 | Local | **Livré** le 23/12/2026, branche `lot/objectifs-grille-total`, fusionnée le 23/12/2026. Aucune migration, aucun interrupteur |
| Objectifs : un Founder fixe les siens, l'échelle se dit | Correctif : la part perso tapée avant le périmètre se relit ; une valeur tapée au trimestre ou à l'année se relit telle quelle (les mois figés sont retirés, le reste réparti exactement dans les mois ouverts) ; « Objectifs mensuels / trimestriels / annuels » et « la somme des 12 mois » sur le tableau et les bandeaux. Règles 33, 38 | Local | **Livré** le 23/12/2026, branche `lot/objectifs-founder-periodes`, fusionnée le 23/12/2026. Aucune migration, aucun interrupteur |
| Outlook : RDV inconnus actionnables | Dans Ma journée, un rendez-vous Outlook avec un invité inconnu se lie à une fiche existante (l'adresse s'y ajoute si la fiche n'en a pas), crée le contact (entreprise proposée d'après le domaine) ou s'ignore pour toujours. Un rendez-vous reconnu dont le P+ est déjà dans la fiche est pré-marqué « déjà consigné » et se retire d'un clic, sans doublon. Mes connexions ne signale plus « offline_access » à tort. Règle 89 | Local | **Livré** le 18/12/2026, fusionné dans `main`. Migration additive `20261231400000_rdvs_outlook_traites` |
| Éditer un challenge en cours | « Modifier » sur la page d'un challenge en cours ouvre son formulaire pré-rempli : ajouter ou retirer un Business Manager, changer la période ou le barème. Le classement se recalcule sur toute la période ; un challenge clôturé reste figé. Participants et barème entrent au journal. Règle 88 | Local | **Livré** le 18/12/2026, fusionné dans `main`. Aucune migration |
| Missions visibles dans tout le groupe | Chacun voit combien de missions sont en cours dans chaque société, et chaque mission qu'il ne suit pas en ligne résumée : société, client, consultant, intitulé. La liste des Consultants dit « en mission chez … ». Tarifs, coûts, marges, HNO, dates et fiche restent réservés à la société de la mission. Règles 17, 19 et 32 | Local | **Livré** le 18/12/2026, fusionné dans `main`. Aucune migration |
| Comptage des missions en tête de page | En haut de la page Missions, en grands chiffres et sans faire défiler : ses missions en cours, celles de tout le groupe et celles de chaque société (même à zéro), pour tout le monde et quel que soit le filtre. Le résumé des missions qu'on ne suit pas reste plus bas. Règles 17 et 19 | Local | **Livré** le 19/12/2026, fusionné dans `main` le 20/12/2026. Aucune migration |
| Taux d'intercontrat : le sien, le groupe, par société | En tête de la page Consultants : « Toi : X % · Groupe : Y % · Mistral : … · Consulting : … », visible de tous. Une donnée RH, sans montant ; le taux passe en rouge au-delà de 15 %. Les noms restent cloisonnés dans la liste filtrée. Règle 19 | Local | **Livré** le 19/12/2026, fusionné dans `main`. Aucune migration |
| Un seul taux d'intercontrat | Le tableau de bord et la page Consultants affichent le même taux : la part des SALARIÉS sans mission en cours, « à démarrer » compris ; un freelance sans mission n'y entre pas. La tuile du tableau de bord dit « X % des N salariés ». Règles 19 et 21 | Local | **Livré** le 19/12/2026, fusionné dans `main`. Aucune migration |
| RH : date d'entrée future | Sur le dossier RH, une date d'entrée future (une arrivée prévue) s'enregistre ; un collaborateur sans date d'entrée ne se voit plus réclamer de bilan annuel, seulement sa date. Règles 42 et 76 | Local | **Livré** le 19/12/2026, fusionné dans `main`. Aucune migration |
| RDV Outlook : formulaire simple | Dans Ma journée, « Consigner le P+ » d'un rendez-vous Outlook ouvre le même formulaire que Flunter : la date, pré-remplie avec celle de l'agenda et modifiable, et une note facultative ; plus de « prochaine action ». Règles 20, 33 et 89 | Local | **Livré** le 19/12/2026, fusionné dans `main`. Aucune migration |
| Retours de Sophie | « Nouveau compte » en ligne dans un besoin ; autorisation de travail (UE / Titre de séjour / À vérifier / Non) en colonne, filtrable, modifiable sur place, sans plus aucune exigence de titre de séjour ; EC3 retiré, toutes les étapes en avant en un clic ; tableau « Suivi des candidats » (bloc Recrutement du tableau de bord et `/candidats/suivi`) ; région déduite du code postal du compte, filtre « Région » du Mode appel et référents de région pour information. Règles 14, 15, 17, 21, 34, 63, 65, 67 | Local | **Livré** le 19/12/2026, fusionné dans `main`. Migration additive `20261231410000_referents_regions`. Même branche : **placement éclair** (règle 91) — « Mettre en mission » (fiche candidat) et « Placer un candidat directement » (fiche besoin) : compte, besoin, R+, RH+ et D+ en une transaction, dates passées sans gonfler le mois en cours, documents proposés en brouillon |
| Correctifs RDV Outlook + suivi candidats | Le suivi des candidats quitte le tableau de bord (page `/candidats/suivi` seule) ; consigner un RDV Outlook ou Flunter alors qu'un P+ du contact existe à un jour près demande « consigner quand même ? » ; les cartes de Ma journée montrent les RDV déjà bookés. Règles 15, 17, 20, 21, 25, 89, 90 | Local | **Livré** le 19/12/2026, fusionné dans `main`. Aucune migration |
| Objectifs personnels à toutes les échelles | L'objectif d'une personne (périmètre et part perso) se tape en semaine, mois, trimestre ou année, comme celui d'une société. Au trimestre ou à l'année, il se répartit dans les mois en cours et à venir ; un mois déjà fixé pour lui-même ou passé ne change pas. Le trimestre et l'année restent la somme de leurs mois. | Local | **Livré** le 18/12/2026 (branche, pas fusionné), migration additive `origine_part_perso` |
| Nouveau contact : créer l'entreprise à la main | Sans fichier déposé, le champ « Entreprise » propose « Créer l'entreprise « X » » quand elle n'existe pas, et « Créer une nouvelle entreprise » dessous. Même service que depuis un export LinkedIn : nom voisin = filiale ou entité distincte, même clé = on choisit le compte existant, jamais de doublon. Règles 5, 28, 43, 81 | Local | **Livré** le 15/12/2026. Aucune migration, aucun interrupteur |
| Ma journée refondue | Le business d'abord et toujours visible (priorité du jour, RDV Flunter à confirmer, clients à rappeler, pipeline, comptes à travailler) ; suivi et administration dans UNE section repliée qui annonce ses compteurs, points hebdo à valider regroupés par personne | Local | **Livré** le 10/12/2026 ; validé en recette, il REMPLACE l'ancienne Ma journée (interrupteur retiré le 10/12/2026). Aucune migration |
| 3b · Mise en ligne | Création des ressources Azure, vraie connexion Microsoft, déploiement automatique, sauvegardes ; la production démarre vide (décision du 25/11/2026) | Azure (payant) | Quand je le décide |

Les lots 4 à 9 peuvent être faits dans l'ordre voulu après le 3a ; le 3b peut
être déclenché à n'importe quel moment après le 3a.

> **« Livré » ne veut pas dire « tout vérifié ».** Les écrans de ces lots
> ont été ouverts un à un, et `npm run test:ecrans` le refait à chaque
> livraison ; mais les PARCOURS — faire passer un candidat d'étape en étape,
> confirmer un rapprochement, connecter un compte Microsoft — se font en
> cliquant, et la liste de ce qui reste à cliquer est dans
> [`docs/DECISIONS.md`](DECISIONS.md), section 6. C'est là aussi que vivent les
> décisions en attente et les idées pas encore tranchées : ce fichier-ci ne dit
> que ce qui est décidé.

### Ce qui se teste en local, et comment

| Sujet | En local | En ligne (3b) |
|---|---|---|
| Base de données | PostgreSQL en Docker | Azure Database for PostgreSQL |
| Connexion | Écran `/connexion` qui fabrique la même identité qu'Easy Auth (en-tête `X-MS-CLIENT-PRINCIPAL`) ; en cours de session, changer d'identité est un outil réservé à qui porte toutes les permissions | Easy Auth + Microsoft Entra ID |
| Documents (CV, DC, OM) | Dossier local `.documents/` derrière une interface de stockage unique | SharePoint via Microsoft Graph |
| Secrets | Fichier `.env` (jamais versionné) | Azure Key Vault |
| Teams / Outlook / SharePoint | Enregistrement d'application gratuit dans notre tenant Microsoft 365 | Inscription « VECTIO CRM — Outlook (prod) », quatre droits ; SharePoint par l'identité managée du site |
| Service d'IA | **Aucun par défaut** : le CRM refuse d'analyser tant que `IA_FOURNISSEUR` n'est pas renseigné. Autorisé, il appelle l'API Anthropic avec une clé facturée à l'usage | Même service, clé dans Key Vault |
| API et assistant IA | Jetons de développement déclarés dans `.env`, valables sur la base du poste | Jetons Microsoft Entra ID, vérifiés contre les clés du tenant |
| Paie et facturation | **Aucune par défaut** : la fabrique rend un adaptateur qui refuse tant que `FINANCE_PAIE` et `FINANCE_FACTURATION` ne sont pas renseignés. Sinon, exports CSV / Excel déposés à la main, ou bac à sable de l'outil | API Payfit et Qonto, clés dans Key Vault — **en lecture seule** |
| Erreurs | Console | Application Insights |

## 5 bis. Le jour J (lot 3b)

La procédure, commande par commande, est dans `docs/EXPLOITATION.md`,
section 3 ; les gestes de l'administrateur Microsoft 365, dans
`docs/ADMINISTRATEUR-M365.md`. Dans les grandes lignes :

1. Abonnement Azure (essai gratuit, puis paiement à l'utilisation avant
   l'ouverture à l'équipe) et alerte de budget à 100 €/mois sur l'abonnement.
2. Inscriptions Entra, puis consentements d'administrateur (l'associé
   administrateur global).
3. Socle (coffres, journaux, identités GitHub), secrets posés directement
   dans les coffres, puis machine, base, sites et alertes — tout depuis Azure
   Cloud Shell, après un aperçu (`what-if`).
4. Recette chargée des données de démonstration, livrée par GitHub, vérifiée
   (Easy Auth, refus de démarrer sans lui, écran d'erreur, Application
   Insights, alerte).
5. SharePoint branché AVANT le premier vrai CV (le dépôt est fermé en
   production tant qu'il ne l'est pas).
6. Production : **elle démarre vide** (décision du 25/11/2026). La mise en
   production par le bouton de GitHub applique les migrations, qui posent
   les données de départ ; `npm run initialiser-production` crée le compte
   fondateur, une seule fois ; tout le reste se saisit à l'écran. La base
   réelle du Mac n'est pas copiée : elle et ses sauvegardes sont
   **conservées**, jusqu'à demande explicite de suppression, et la coupure
   de sa sauvegarde automatique est proposée juste après.
7. Test de restauration le jour même ; MFA obligatoire avant l'ouverture.

## 6. Hébergement (lot 3b, décisions du 18/11/2026)

- **Azure, région France Central**, un seul groupe de ressources
  (`rg-vectio-crm`) : **une machine** App Service Linux B2 (une instance,
  aucune mise à l'échelle automatique) pour **deux sites**, et **un serveur**
  PostgreSQL Flexible B1ms pour **deux bases**.
- **Depuis le 25/11/2026, la base est chez Supabase, à Paris** (un projet Pro
  pour la production, un projet gratuit pour la recette) : Microsoft n'a plus
  de capacité B1ms en France Central. Tout le reste reste sur Azure, et le
  retour est écrit (`docs/EXPLOITATION.md`, section 3 bis). Seule l'adresse de
  la base, au coffre, change : le code ne sait pas qui l'héberge.
- **Deux environnements** : la **production** (l'équipe) et la **recette**
  (données de démonstration). Chacun a sa base, son rôle de connexion limité
  à elle, son coffre et sa connexion Microsoft.
- **Connexion Microsoft Entra ID** (Easy Auth) : les comptes M365 existants,
  **MFA obligatoire** avant l'ouverture à l'équipe ; le CRM refuse de démarrer
  sans Easy Auth.
- **Aucun secret dans GitHub** : identité fédérée (OIDC) pour livrer ; chaque
  mot de passe naît dans un coffre Key Vault et n'en sort pas.
- **Déploiement** : chaque push sur `main` livre la recette ; la production
  part sur un bouton, seulement si la recette est verte, avec le même paquet,
  après une sauvegarde de la base, et migrations additives seulement.
  Depuis le 18/11/2026 (règle 40 d'AGENTS.md) : tout se fait sur une
  branche, n'entre dans `main` qu'en fin de lot, et la production part une
  fois par semaine, hors heures de bureau, sauf correction urgente. Un
  chantier inachevé entre dans `main` éteint par un interrupteur de
  fonction (`EXPLOITATION.md`, section 4).
- **Sauvegardes** : 7 jours de restauration à un instant donné, une
  sauvegarde à la demande avant chaque mise en production, un export mensuel
  hors d'Azure, et un test de restauration documenté.
- **Coûts bornés** : stockage de base fixe (alerte à 80 %), journaux plafonnés
  à 0,5 Go par jour, aucune mise à l'échelle. ≈ 24 €/mois pendant les
  gratuités de 12 mois, ≈ 40 € ensuite (`EXPLOITATION.md`, section 8).
- **Supervision** : Application Insights (auto-instrumentation), alertes
  erreurs serveur, base injoignable, site indisponible, processeur et disque
  de la base, échéance d'un secret.
- **SharePoint** sert aux **documents** (CV, dossiers de compétences, ordres
  de mission, contrats), via Microsoft Graph, un site par environnement
  (`Sites.Selected`). **Jamais à la base de données.**
- **Microsoft Graph** : quatre droits délégués au démarrage
  (`offline_access`, `User.Read`, `Calendars.Read`, `Mail.Send`) ; la
  remontée des emails et l'analyse de réunion attendent le point I2.
- **Nom de domaine** dédié en HTTPS (ex. `crm.vectio-consulting.fr`), facultatif.

## 7. RGPD

- Registre des traitements : **`docs/RGPD-REGISTRE.md`** (article 30), cinq
  traitements, avec les écarts connus entre le registre et l'outil.
- Durées de conservation calculées et signalées par l'outil : contacts
  36 mois (réglables) après le dernier échange VENU d'eux, leur collecte ou
  la fin d'une mission qu'ils suivaient — décision de Louis du 25/11/2026,
  lot I6 ; candidats non retenus 2 ans. Une opposition survit à
  l'anonymisation d'un contact (empreintes HMAC). **Aucune purge ni anonymisation automatique** : à l'échéance,
  l'administrateur décide lui-même, candidat par candidat ou par sélection
  confirmée — renouveler le consentement, prolonger avec un motif écrit, ou
  anonymiser (écran *Administration → Conservation RGPD*).
- Source, date de collecte et opposition conservées sur chaque personne.
- **Candidats sourcés (lot 10e)** : information de l'article 14 envoyée
  après aperçu, preuve gardée sur la fiche (date, adresse) et au journal ;
  les CV sont lus sur le serveur du CRM, jamais par un service d'IA.
- **Collaborateurs partis** : même principe que les candidats. Rien n'est
  automatique ; un administrateur anonymise, à la demande, une fiche déjà
  désactivée. Son nom devient « Ancien utilisateur n°X » partout, son adresse
  et son lien au compte Microsoft sont effacés, l'historique reste entier.
- Données hébergées dans l'UE ; DPA signé avec l'hébergeur.

### Ce que le lot 6 ajoute au registre

- **Sous-traitant « service d'IA » (facultatif, désactivé par défaut).** Tant
  qu'aucun fournisseur n'est déclaré dans la configuration, aucune donnée ne
  quitte le CRM. Autorisé, il reçoit : la transcription d'une réunion qu'on
  lui demande d'analyser, et le nom, le site et le secteur d'une entreprise
  dont on cherche les actualités. **Rien d'autre** — ni besoin, ni contact, ni
  chiffre. Chaque appel, réussi ou refusé, laisse une ligne horodatée et
  nominative dans `appels_ia` (écran *Administration → Appels à l'IA*), **sans
  aucun contenu** : c'est la preuve de ce qui est sorti, pas une seconde copie
  de ce qu'il y avait dedans. Un contrat de sous-traitance est à signer avec
  le fournisseur avant toute utilisation réelle.
- **Transcriptions de réunion.** Elles contiennent les paroles de personnes
  extérieures au groupe. Le CRM **refuse d'analyser** une réunion dont on n'a
  pas dit comment les participants ont été informés (annoncé en séance,
  mentionné dans l'invitation, accord écrit), et **ne conserve aucune
  transcription** : elle est lue chez Microsoft — qui la garde déjà selon la
  politique du tenant —, envoyée au service autorisé, puis jetée. Le CRM garde
  le résumé et les propositions, c'est-à-dire le travail, pas la matière
  première.
- **Emails et rendez-vous Outlook.** Seuls le sujet, la date, le sens et les
  participants déjà connus du CRM sont enregistrés. **Jamais le corps d'un
  message** : un fichier de données personnelles qu'on ne constitue pas n'est
  pas à justifier. La lecture est déléguée — le CRM ne voit que la boîte de la
  personne qui a connecté son compte, et elle peut la déconnecter d'un clic.
- **Signaux de prospection importés (radar).** Même régime que les autres
  imports : `source` et `dateCollecte` sur chaque personne créée, et un
  interlocuteur opposé au démarchage n'est jamais rattaché à une tâche de
  relance.
