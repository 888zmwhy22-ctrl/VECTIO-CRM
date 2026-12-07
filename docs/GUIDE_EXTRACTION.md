# Guide d'extraction — dossiers de compétences Vectio

Ce guide s'adresse à Claude : c'est la procédure à suivre quand on te
demande de traiter un ou plusieurs fichiers du dossier `A_traiter/`.

## Règle la plus importante : ne rien perdre du CV

Le dossier de compétences doit reprendre **l'intégralité** du contenu
utile du CV — toutes les missions, toutes les réalisations, toutes les
technologies citées pour chaque expérience. On reformule en puces propres
et professionnelles, mais on ne résume pas, on ne coupe pas, on ne choisit
pas "les plus intéressantes" en laissant les autres de côté. Un CV de 8
pages doit donner un dossier tout aussi complet (le nombre de pages du
dossier peut différer de celui du CV à cause de la mise en page, mais pas
son contenu). Si un CV a des sous-listes ou des phrases coupées sur
plusieurs lignes (ex: "Développement de pipelines permettant : /
l'ingestion, / la transformation, / le routage"), reconstitue-les en une
puce complète et lisible plutôt que de les couper ou d'en perdre un
morceau.

## Deux modes

- **Mode neutre** : seul un CV (ou profil LinkedIn) est fourni. On produit
  un dossier de compétences complet et fidèle, sans orientation
  particulière.
- **Mode orienté client** : un « besoin client » est fourni en plus du CV
  (voir ci-dessous). Le dossier reste tout aussi complet, mais l'ORDRE des
  compétences et des missions à l'intérieur de chaque expérience est pensé
  pour parler directement à ce besoin — sans jamais rien supprimer ni
  inventer (voir section dédiée plus bas).

## D'où vient le « besoin client » ?

L'utilisateur peut le fournir de deux façons (à combiner si besoin) :
- **Dans son message** : il te décrit ou colle directement le besoin/l'offre
  du client dans sa demande (ex: "traite ce CV pour ce besoin : ...").
- **En fichier** : il dépose un fichier (texte, Word ou PDF — appel d'offre,
  fiche de poste, email client...) dans `A_traiter/` à côté du CV. Si
  plusieurs fichiers sont présents dans `A_traiter/`, essaie de déterminer
  lequel est le CV et lequel est le besoin client à partir de leur contenu
  (un CV parle à la première personne d'un parcours ; un besoin client
  décrit une recherche de profil, une mission, des critères).

S'il n'y a aucun besoin client (ni dans le message, ni en fichier),
utilise le mode neutre.

## Procédure, pour chaque candidat à traiter

1. **Lire le CV en entier** (PDF/Word, ou export LinkedIn) et en extraire
   toutes les informations : identité, compétences, langues, formations,
   et pour CHAQUE expérience professionnelle la totalité de ses missions
   et réalisations. N'invente rien ; si une information manque, fais une
   estimation raisonnable et prudente (ex: niveau de langue non précisé),
   mais reste fidèle et complet vis-à-vis du document source.

2. **Si un besoin client est fourni**, le lire et en dégager : les
   compétences/technologies précises recherchées, le type de mission, le
   niveau de séniorité attendu, le contexte métier/secteur, les éventuels
   soft skills mentionnés.

3. **Construire un JSON** conforme au schéma ci-dessous, dans un fichier
   temporaire (par exemple `A_traiter/_tmp_<nom>.json`).

4. **Calculer le trigramme d'anonymisation** du candidat (voir section
   dédiée ci-dessous, « Anonymisation ») à partir du champ `nom` du JSON —
   il sert à la fois au nom de fichier final et, automatiquement via
   `docx_builder.py`, à l'en-tête du document (le nom complet n'apparaît
   JAMAIS dans le document ni dans les fichiers transmis au client).

5. **Lancer le script de mise en page** :
   ```
   python3 docx_builder.py --template Dossiers/VECTIO_Template.docx \
       --data A_traiter/_tmp_<nom>.json \
       --output "Dossiers/Vectio dossier <Intitulé mission> <Trigramme>.docx"
   ```
   (le script affiche aussi le trigramme calculé en sortie, à titre de
   vérification croisée avec le nom de fichier choisi).

6. **Rédiger le texte de présentation pour l'email client** (voir section
   dédiée ci-dessous) et l'enregistrer dans
   `Dossiers/Vectio dossier <Intitulé mission> <Trigramme> - Pitch.txt`.

7. **Nettoyer** : déplacer le CV source, le fichier de besoin client
   éventuel, et le JSON temporaire de `A_traiter/` vers `Archive/` (garder
   une trace de tout, ne pas supprimer — Claude n'a pas le droit de
   supprimer des fichiers dans ce dossier). Ces fichiers internes/archivés
   peuvent garder le nom complet du candidat (traçabilité interne de
   Louis) — seuls les fichiers transmis ou destinés au client sont
   anonymisés.

8. Dire à l'utilisateur quel(s) dossier(s) ont été générés dans
   `Dossiers/`, et — en mode orienté client — un mot sur les points mis en
   avant et pourquoi (2-3 phrases, pas un roman). Donner aussi directement
   le texte de présentation dans la réponse (prêt à copier-coller dans
   l'email), en plus du fichier `.txt`.

## Anonymisation (délit de marchandage)

Tout document ou texte destiné à être transmis au client (dossier, email
de présentation) doit anonymiser le candidat : on ne mentionne jamais son
nom complet, afin d'éviter tout risque de délit de marchandage (mise à
disposition de personnel non autorisée identifiable avant contractualisation).

- **Trigramme** : 1ère lettre du prénom + 2 premières lettres du nom de
  famille, en majuscules, séparées par un underscore. Ex: "Lowen COLDEFY"
  → `L_CO`. `docx_builder.py` le calcule automatiquement à partir du champ
  `nom` du JSON (fonction `_compute_trigram`) et l'affiche à la place du
  nom complet dans l'en-tête du document généré — rien à faire de
  particulier côté JSON, le champ `nom` complet reste utile pour le nommage
  des fichiers internes/archivés.
- **Nom des fichiers transmis au client** : toujours sous la forme
  `Vectio dossier <Intitulé mission> <Trigramme>.docx` et
  `Vectio dossier <Intitulé mission> <Trigramme> - Pitch.txt`. `<Intitulé
  mission>` est un libellé court du besoin/poste visé (ex: "CDP & Delivery
  Manager", "Data Engineer GCP") choisi par Claude à partir du besoin
  client ; en mode neutre (pas de besoin client), utiliser l'intitulé de
  poste du candidat (`poste`) comme libellé.
- **Texte de présentation (pitch)** : ne jamais commencer par ni mentionner
  le nom complet du candidat — utiliser "Le candidat" ou une référence au
  trigramme (ex: "Le candidat (réf. L_CO)") à la place (voir règles
  détaillées ci-dessous).
- Les fichiers internes de travail (`A_traiter/_tmp_<nom>.json`,
  archives dans `Archive/`) ne sont PAS concernés par cette anonymisation
  — ils restent nommés avec le nom complet pour la traçabilité interne de
  Louis.

Si plusieurs candidats sont présents dans `A_traiter/`, traite-les un par
un en suivant cette procédure pour chacun.

## Texte de présentation pour l'email client (« pitch »)

En plus du dossier, produis systématiquement un court texte de
présentation du candidat (**50 à 100 mots**), destiné à être collé
directement dans l'email qui accompagne le dossier envoyé au client. Ce
n'est pas un résumé du dossier complet : c'est une accroche commerciale
qui donne envie de lire le dossier joint.

Règles :

- **En mode orienté client** : mettre en avant en priorité les
  expériences/compétences du candidat qui répondent concrètement au
  besoin exprimé — pas une liste exhaustive, seulement 2-3 points forts
  les plus parlants pour ce client précis.
- **En mode neutre** (pas de besoin client fourni) : présenter le profil
  de façon générale — son intitulé, son ancienneté, 2-3 points forts
  marquants de son parcours.
- Même règle d'or que pour le dossier : **ne jamais inventer** une
  compétence ou une réalisation absente du CV.
- Ton professionnel et commercial (c'est un email à un client), phrases
  courtes, pas de jargon interne, pas de liste à puces — un paragraphe
  fluide.
- Commence par "Le candidat" (ou "Le profil proposé"), jamais par son nom
  complet — anonymisation oblige (voir section « Anonymisation » ci-dessus) ;
  on peut mentionner son intitulé de poste et son ancienneté globale
  (nombre d'années d'expérience), et référencer le trigramme si utile
  (ex: "Le candidat (réf. L_CO) est ...").
- Ne recopie pas mot pour mot des phrases du besoin client — reformule
  avec les propres réalisations du candidat.

Enregistre ce texte dans
`Dossiers/Vectio dossier <Intitulé mission> <Trigramme> - Pitch.txt`
(texte brut, sans formatage), en plus de le donner directement dans ta
réponse à l'utilisateur.

## Adapter au besoin client — règles impératives

**Objectif** : que le client, en lisant le dossier, se dise que ce
candidat correspond exactement à ce qu'il cherche — en mettant en lumière
ce qui, chez le candidat, répond réellement à son besoin. Ce n'est PAS
réécrire ou raccourcir le profil du candidat : le dossier reste complet
(voir règle la plus importante ci-dessus), seul l'ordre dans lequel les
choses apparaissent change.

**Règle d'or, non négociable : ne jamais inventer, ne jamais supprimer.**
On ne fabrique jamais une compétence, un outil, une techno, une
certification ou une réalisation absente du CV, même si le besoin client
la mentionne explicitement. On ne retire pas non plus une mission ou une
expérience parce qu'elle semble peu pertinente pour ce besoin précis —
elle reste dans le dossier, simplement plus bas dans l'ordre. La confiance
du client dans les dossiers Vectio dépend de cette règle.

Ce qu'on PEUT faire, dans cette limite stricte :

- **Intitulé (`poste`)** : le reformuler pour qu'il résonne avec le besoin
  client, uniquement si c'est une description fidèle du profil (ex: un
  candidat "Data Engineer" avec une forte expérience GCP/Airflow peut être
  présenté comme "Data Engineer GCP / Airflow" face à un besoin GCP, mais
  pas comme "Architecte Cloud" s'il ne l'est pas).
- **Compétences (`competences`)** : mettre en premier les lignes qui
  répondent directement au besoin client ; reprendre le vocabulaire exact
  du besoin client quand il désigne la même chose que le CV. Toutes les
  compétences du CV restent présentes, seule leur position dans la liste
  change.
- **Expériences (`experiences`)** : garder TOUTES les expériences ET
  TOUTES leurs missions (rien n'est coupé) ; à l'intérieur de chaque liste
  de missions, réordonner pour mettre en premier celles qui font écho au
  besoin client.
- **Vocabulaire** : quand une réalisation du CV peut se décrire avec le
  terme utilisé par le client sans trahir la réalité, préfère ce terme.

Ce qu'on ne fait PAS :
- Retirer une expérience, une formation ou une mission, même peu pertinente.
- Grossir une réalisation mineure en réalisation majeure.
- Copier des phrases du besoin client comme si c'était une réalisation du
  candidat.

## Style attendu (dans tous les cas — c'est un document commercial)

- Sobre, professionnel, complet : chaque mission/réalisation du CV devient
  une puce claire (une ligne ou deux, verbe d'action en tête), sans
  jargon interne incompréhensible, mais SANS perte d'information.
- Les compétences sont regroupées par thème cohérent (langages,
  cloud/data, outils, méthodes, soft skills...) sous forme de lignes de
  mots-clés séparés par des virgules — jamais une seule compétence par
  ligne, jamais une liste à puces. Reprends bien TOUTES les technologies
  mentionnées dans le CV quelque part dans ces lignes.
- Chaque expérience a une courte ligne de **contexte** (1-2 phrases, champ
  `contexte`) juste après l'intitulé du poste et avant les missions : le
  nom du projet et/ou du client, et une phrase résumant l'objectif de la
  mission. Reprends ce contexte s'il est déjà écrit dans le CV (beaucoup
  de CV ont une ligne "Projet : ... / Client : ..." ou un paragraphe
  d'intro avant les missions) ; sinon, rédige une phrase courte et neutre
  à partir de ce que tu sais de l'expérience.
- Les noms d'entreprises/clients sont en MAJUSCULES.
- Expériences et formations sont classées de la plus récente à la plus
  ancienne (l'ordre chronologique ne change jamais, même en mode orienté
  client — seul l'ordre des missions à l'intérieur de chaque expérience
  peut changer).
- Calcule l'ancienneté professionnelle totale à partir de la date de
  début de la plus ancienne expérience professionnelle (hors stages
  courts si le CV les distingue clairement) jusqu'à aujourd'hui.

## Schéma JSON attendu

```json
{
  "nom": "Prénom NOM (nom de famille en majuscules) — sert au nommage interne et au calcul automatique du trigramme d'anonymisation ; n'apparaît jamais tel quel dans le document généré",
  "poste": "Intitulé de poste court, ex: 'Data Engineer'",
  "annees_experience": "ex: '8 ans d'expérience'",
  "competences": [
    "6 à 10 lignes, chacune une liste de mots-clés séparés par des virgules, groupés par thème — TOUTES les technologies du CV doivent apparaître quelque part ; les plus pertinentes pour le besoin client en premier si un besoin est fourni"
  ],
  "langues": [
    { "langue": "Français", "niveau": "courant" },
    { "langue": "Anglais", "niveau": "professionnel, niveau B2" }
  ],
  "formations": [
    { "annee": "2022", "diplome": "...", "etablissement": "..." }
  ],
  "experiences": [
    {
      "periode": "'Depuis <Mois> <Année>' pour le poste actuel, sinon '<Mois> <Année> – <Mois> <Année>'",
      "entreprise": "NOM DU CLIENT/EMPLOYEUR EN MAJUSCULES",
      "titre": "Intitulé du poste occupé",
      "contexte": "1-2 phrases : projet/client et objectif de la mission (reprendre celui du CV s'il existe)",
      "missions": ["TOUTES les missions/réalisations de cette expérience d'après le CV, une puce par élément, rien de coupé — reordonner (pas raccourcir) selon le besoin client si un besoin est fourni"]
    }
  ]
}
```

Un exemple (structure et mise en forme) est disponible dans
`Dossiers/VECTIO_Template.docx` — le champ `contexte` n'y figure pas
encore (ancienne version du template) mais le script sait déjà l'afficher
correctement.

## Limites connues

- **PDF scannés (image, sans texte sélectionnable)** : à signaler à
  l'utilisateur, une étape d'OCR est nécessaire avant de pouvoir traiter
  le fichier.
- Si le script `docx_builder.py` renvoie une erreur du type
  *« Impossible de repérer les paragraphes-modèles »*, c'est que le
  template `Dossiers/VECTIO_Template.docx` a été modifié dans sa
  structure (titres de section renommés, etc.) — le signaler à
  l'utilisateur plutôt que de forcer une génération.
- Si le besoin client est ambigu ou très générique, dis-le à l'utilisateur
  plutôt que de deviner une orientation — un dossier neutre mais complet
  vaut mieux qu'un dossier orienté sur une mauvaise interprétation.
