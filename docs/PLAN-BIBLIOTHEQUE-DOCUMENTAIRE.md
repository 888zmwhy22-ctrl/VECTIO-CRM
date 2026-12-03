# Lot 11 — Bibliothèque documentaire ISO, contrats, messages de direction

> **Plan validé par Louis le 03/12/2026** (décisions au § 4, plan de
> classement paramétrable à l'étape 6, inventaire OneDrive au § 5).
> Ordre : 11c, puis 11a, puis 11b. Interrupteur `BIBLIOTHEQUE_DOCUMENTAIRE`,
> allumé en recette, éteint en production.

## 1. Inventaire : ce qui existe déjà

| Besoin | Ce que le CRM a aujourd'hui | Où |
|---|---|---|
| Déposer un modèle Word, le versionner | `modeles_documents` (un type × une société) et `modeles_documents_versions` (fichier en base, numéroté, journalisé). **Quatre types FIGÉS dans le code** : PTC, ordre de mission, suivi de mission, dossier de compétences | `src/lib/documents-mission.ts`, `services/documents-mission.ts`, Administration › Modèles de documents |
| Champs de fusion | Un catalogue **par type** (`CHAMPS_MODELE`) ; un champ inconnu refuse le dépôt ; une donnée absente s'imprime « [à compléter] » et l'écran la nomme avant | idem, moteur `src/lib/documents/docx.ts` (docxtemplater) |
| Signaler ce qu'un avocat doit relire | `VOCABULAIRE_A_RISQUE`, `SECTIONS_ATTENDUES`, `MENTION_AVOCAT` : signalés, jamais corrigés | `src/lib/documents-mission.ts` |
| Un document | `documents` : **toujours rattaché à un candidat** (`candidatId` obligatoire), plus `missionId` / `besoinId` en classement ; `modeleVersionId` vide = pièce déposée, rempli = générée | `schema.prisma` |
| Pièces exigées | RH+ : `CONTRAT` déposé (+ titre de séjour si besoin). D+ : contrat, ordre de mission, titre de séjour ; PTC facultative avec rappel. Une pièce GÉNÉRÉE ne compte jamais | `recrutement.ts` (`preparerPassageEtape`), `demarrage.ts` (`piecesDuDPlus`) |
| SharePoint | **Branché en PRODUCTION** dès que `SHAREPOINT_PROD` désigne la bibliothèque (`STOCKAGE_DOCUMENTS = sharepoint`, `infra/modules/site.bicep`). **La recette n'en a pas, par choix** (EXPLOITATION) : elle range sur son disque, d'où l'arborescence locale identique prévue à l'étape 3. Aujourd'hui, un dossier par CANDIDAT (« NOM Prénom — id ») sous « Candidats » | `src/lib/documents/stockage-sharepoint.ts` |
| Dossier ISO 9001 | Rassemble les sections qualité, ne recalcule pas | `services/dossier-iso.ts` |

**Ce qui manque pour les contrats** (aucune de ces données n'existe dans le CRM) :

- **cadre / non cadre** ;
- **CDI / CDD**, et pour un CDD sa date de fin et son motif ;
- **période d'essai** : durée, date de fin, renouvellement ;
- **adresse postale** du salarié (déjà « non tenue par le CRM » dans l'ordre de mission) ;
- **date et lieu de naissance**, **n° de sécurité sociale** : JAMAIS dans
  le CRM (décision D3), « [à compléter] » dans Word ;
- **société de portage** d'un candidat porté (raison sociale, SIREN, adresse) ;
- le **poste et la classification Syntec** d'un salarié : **position** et
  **coefficient**.

**Toutes ces données entrent au lot 11b** (décision de Louis), sauf
naissance et sécurité sociale : cadre / non cadre, CDI / CDD, période
d'essai, adresse postale, société de portage, position et coefficient
Syntec. Elles entrent aussi dans l'export du droit d'accès et dans
l'anonymisation (règle 16).

## 2. Le plan, en six étapes

### Étape 1 — Une bibliothèque de modèles générique

On garde la table `modeles_documents` et ses versions, mais le TYPE cesse
d'être une liste fermée du code. Un modèle porte :

| Champ | Valeurs |
|---|---|
| `code` | « FOR-GRH-05 » : saisi, unique par société, ne change jamais (règle 14) |
| `intitule` | « CDI cadre » |
| `processus` | `COM`, `GRH`, `FIN`, `MGT` (référentiel) |
| `typeIso` | `FORMULAIRE`, `POLITIQUE`, `PROCEDURE`, `REGISTRE`, `TABLEAU` |
| `entite` | la société (jamais le Groupe, comme aujourd'hui) |
| version | numérotée à chaque dépôt, comme aujourd'hui, plus un **indice ISO saisi** (« V3 ») |
| `etape` | où il est proposé : `PROPAL`, `RH_PLUS`, `D_PLUS`, `FIN_PERIODE_ESSAI`, `RENOUVELLEMENT`, `BILAN`, `PRET_MATERIEL`, `RESTITUTION_MATERIEL`, `BESOIN` (PTF), `MISSION` (ODM, suivi), `CANDIDAT` (DC), `AUCUNE` (archivé seulement, une politique par exemple) |
| conditions | statut (salarié, freelance, portage), cadre / non cadre, CDI / CDD — chacune « peu importe » par défaut |

Un modèle sans étape (une politique, une procédure) se range et se consulte
dans la bibliothèque, mais ne se génère nulle part.

**Les champs de fusion se déclarent dans le modèle**, comme tu le demandes :
le CRM lit les `{champs}` du fichier au dépôt et les confronte à un
**catalogue unique par fiche source** (candidat, consultant, mission,
besoin, compte, collaborateur, matériel). Un champ inconnu refuse le dépôt,
comme aujourd'hui, avec la liste de ceux qui existent pour cette étape.

Les quatre types d'aujourd'hui deviennent quatre modèles de la bibliothèque,
**par une migration de données** (valeurs gardées, règle 14) : rien n'est à
redéposer.

### Étape 2 — Les contrats, générés au bon moment

| Moment | Document | Fiche source | Montants depuis le CRM |
|---|---|---|---|
| Propal | Promesse d'embauche (FOR-GRH-52) | candidat | salaire proposé (`propositionSalaireCentimes`) |
| RH+ | CDI / CDD cadre ou non cadre (FOR-GRH-05, -06, -37, -38) | candidat | salaire proposé, poste |
| D+ (freelance) | Contrat de sous-traitance (FOR-COM-20) | mission | TJM d'achat |
| D+ (portage) | Contrat de sous-traitance avec la société de portage | mission | TJM d'achat, société de portage |
| Fin de période d'essai | FOR-GRH-07 / 08 / 09 | consultant | — |
| Renouvellement | Avenant (FOR-GRH-41) | mission | TJM, nouvelles dates |
| Variable | Annexe variable (FOR-GRH-50) | collaborateur | barème du poste (`baremes`) |
| Matériel | Prêt et restitution (FOR-GRH-13, -46) | collaborateur ou consultant | — |

Le CRM **propose** le bon modèle d'après l'étape et les conditions ; s'il en
trouve deux, il demande lequel ; s'il n'en trouve aucun, il le dit
(« Aucun modèle CDI cadre pour MISTRAL : à déposer dans la bibliothèque »).

**La pièce signée remplace l'exigence** : un document généré naît
« brouillon », passe « envoyé » d'un clic, et devient « signé » quand on
redépose le fichier signé **sur ce document** (la version signée garde le
lien vers son brouillon et son modèle). Le RH+ et le D+ comptent une pièce
`CONTRAT` signée — déposée seule, ou signée d'après un brouillon. Une pièce
générée non signée ne compte toujours pas (règle 47).

#### Deux ajouts de Louis (03/12/2026)

**Les pièces de vigilance d'un sous-traitant** (freelance ou société de
portage). Le Code du travail (L8222-1, D8222-5) les exige du donneur d'ordre
pour tout contrat d'au moins **5 000 € HT**, à la conclusion **puis tous les
six mois** jusqu'à la fin de l'exécution. Ce que le CRM exigera :

| Pièce | Quand | Pourquoi |
|---|---|---|
| **Attestation de vigilance URSSAF** (datée) | au D+, puis tous les 6 mois | obligation légale ; sans elle, solidarité financière en cas de travail dissimulé |
| **Preuve d'immatriculation** : Kbis de moins de 3 mois pour une société (de portage comprise) ; avis de situation SIRENE pour un micro-entrepreneur | au D+, puis tous les 6 mois | même article (D8222-5, 2°) : c'est l'autre pièce obligatoire |
| **Liste nominative des salariés étrangers** soumis à autorisation de travail | au D+, puis tous les 6 mois, **société de portage seulement** | D8254-2 ; un freelance seul n'a pas de salarié |
| Attestation d'assurance responsabilité civile professionnelle | au D+, facultative avec rappel | pas une obligation légale, mais l'usage chez les clients grands comptes |

- Le seuil de 5 000 € HT se juge sur le montant **prévu** de la mission
  (TJM d'achat × jours prévus), recalculé à chaque renouvellement : un
  contrat qui le franchit par avenant fait naître l'exigence.
- Chaque pièce porte sa **date**, et l'échéance (date + 6 mois) se calcule à
  l'affichage : « Action requise » au **BM porteur** de la mission tant
  qu'elle court (Ma journée, fiche mission), sans tâche écrite d'avance
  (règle 20). Le D+ est bloqué sans attestation de vigilance ni preuve
  d'immatriculation en cours de validité ; ensuite, le CRM signale, il ne
  bloque rien.
- À faire confirmer par ton avocat : le CRM rappelle, il ne vérifie pas
  l'authenticité d'une attestation (elle se contrôle sur le site de
  l'URSSAF, avec son code de sécurité).

**Le contrat client** (CLIENTS › ADMINISTRATIF) : un type « contrat client »
(contrat-cadre, référencement) rattaché au COMPTE, avec sa date
d'échéance. Rappel « Action requise » au BM porteur du compte **deux mois**
avant l'échéance, calculé à l'affichage. Lu comme le compte (règle 32).

### Étape 3 — Le classement ISO 9001 (7.5)

Chaque document, généré ou déposé, porte : société, processus, type ISO,
code et version du modèle source, fiche rattachée, auteur, date, **statut**
(brouillon, envoyé, signé) et **échéance de conservation**.

- **La fiche rattachée s'élargit** : aujourd'hui un document appartient
  toujours à un candidat. Un contrat de sous-traitance appartient à la
  mission, une annexe variable à un COLLABORATEUR. La migration rend
  `candidatId` facultatif et ajoute `utilisateurId` et `compteId` ; une
  contrainte vérifie qu'un document a au moins une fiche. La lecture suit la
  fiche (`refusSurDocument` s'étend : un document de collaborateur se lit
  par la pyramide et les RH, comme le dossier RH — règle 42).
- **La durée de conservation est une DONNÉE par type** (Administration ›
  Bibliothèque), en mois après un point de départ (signature, fin de
  mission, départ du salarié). **Aucune valeur n'est inventée** : un type
  sans durée affiche « durée à fixer ». L'échéance se calcule à l'affichage
  et se SIGNALE ; rien ne s'efface tout seul (règle 16).
- **SharePoint range** chaque fichier sous
  `<SOCIÉTÉ> / <PROCESSUS> / <TYPE> / <ANNÉE> / <fiche>`, au lieu du dossier
  par candidat d'aujourd'hui. Le stockage local du poste suit la même
  arborescence, pour que la recette la montre. Voir la décision D4 pour le
  nom de la fiche.
- **Un écran « Bibliothèque »** : recherche par code, processus, type,
  société, période, statut, fiche ; on y ouvre un document comme sa fiche
  (règle 17 : ce qu'on ne voit pas n'apparaît pas). Le dossier ISO 9001
  ajoute une section « Maîtrise des informations documentées » : la liste
  des modèles en vigueur (code, version, date), et le décompte des
  documents par processus et statut.
- **Pas de reprise de tes anciens dossiers**, comme tu le demandes.

### Étape 4 — « PTC » devient « PTF »

Partout où on LIT : libellés, écrans, aides, documents, nom des fichiers
générés, nom des modèles (`mistral-ptf.docx`), la doc. **La valeur stockée
reste `PTC`** (règle 14 : elle est en base, au journal et dans les pièces
déjà déposées). Le nom de code interne des fonctions suit le libellé quand
c'est sans risque. Au passage, le libellé dit enfin partout « technique et
**financière** » : deux écrans disent aujourd'hui « commerciale ».

### Étape 5 — Les messages de direction

Une nouvelle permission **`VOIR_CONSEILS_DIRECTION`**, donnée au seul
COSMIC FOUNDER. Elle est vérifiée dans les SERVICES qui rendent ces
messages (règle 15), jamais par un écran qui les cache. Chaque message
reçoit sa catégorie dans le code, à un seul endroit — la liste du § 3 est
la liste validée.

### Étape 6 — Un plan de classement PARAMÉTRABLE

Décision de Louis : rien de ce classement n'est écrit en dur.

| Donnée | Ce qu'elle porte | Réglée où |
|---|---|---|
| **Processus** | code (« GRH »), libellé, ordre, actif | Administration › Plan de classement |
| **Types de document** | code (« FOR »), libellé, processus par défaut, **durée de conservation** (vide = « à fixer », D5) et son point de départ | idem |
| **Codification** | le gabarit d'un code de modèle (« {type}-{processus}-{numéro} ») : un code déposé qui ne le suit pas est SIGNALÉ, jamais refusé | idem |
| **Règle de rangement** | le gabarit du chemin SharePoint, fait de jetons connus seulement — `{societe}`, `{processus}`, `{type}`, `{annee}`, `{fiche}` —, jamais un nom de personne (D4) | idem |

- **Versionné** : chaque changement est une version datée (comme les
  paramètres financiers, règle 44) ; un document garde le chemin qu'il a
  reçu — changer la règle ne déplace RIEN de déjà rangé.
- **Journalisé** champ par champ ; **jamais supprimé** : un processus ou
  un type se retire (`actif` faux), et son code, une fois employé, ne
  change plus (règle 14).
- **Réservé au COSMIC FOUNDER** (`GERER_MODELES_DOCUMENTS`, D1).
- **Les valeurs de départ** sont celles du § 5 : COM, GRH, FIN, MGT, et
  les types relevés dans tes dossiers QUALITÉ — posées par la migration,
  modifiables ensuite à l'écran.

### Étape 7 — Recette, docs, nouveauté

Contrôle d'écran : un BM ne lit aucun conseil de direction, ni sur une
fiche, ni en tapant l'adresse ; un document d'une autre société ou hors
périmètre n'apparaît pas dans la recherche. Mises à jour d'AGENTS (une
règle 49), VISION, DECISIONS, EXPLOITATION, RGPD (les nouvelles données
personnelles des contrats, et leur effacement).

**Découpage décidé (D6)**, chacun fusionné éteint dès qu'il est vert :
**11c** messages de direction (étape 5), puis **11a** bibliothèque et
classement (étapes 1, 3, 4, 6), puis **11b** contrats (étape 2).

## 3. Les messages existants, classés (validé)

**Conseil de direction** → visible seulement avec `VOIR_CONSEILS_DIRECTION` :

| # | Message | Où aujourd'hui | Qui le voit aujourd'hui |
|---|---|---|---|
| C1 | « Modèles à faire valider par un avocat » (`MENTION_AVOCAT`) | génération d'une PTC, d'un ODM, d'un suivi ; Administration › Modèles | tout BM qui génère ; qui gère les modèles |
| C2 | Formulations à risque dans un modèle (`VOCABULAIRE_A_RISQUE`) | dépôt d'un modèle | `GERER_MODELES_DOCUMENTS` (Cosmic, Founder) |
| C3 | Section attendue absente (« livrables » d'une PTF) | dépôt d'un modèle | idem |
| C4 | Rubriques absentes d'un modèle de dossier (« LANGUES ») | dépôt d'un modèle | idem |
| C5 | Indicateurs et objectifs qualité non tenus, revue de direction | onglet Qualité, dossier ISO | `QUALITE_PILOTER` / `QUALITE_TRAITER` (Cosmic, Founder, Directeur) |
| C6 | Contrôles de mise en ligne (interrupteurs, clés, secrets) | Administration › Contrôles de mise en ligne | sa tuile |
| C7 | Problèmes signalés et journal des erreurs du serveur | Administration › Signalements, Erreurs | leurs tuiles |

**Action requise** → inchangé, visible de qui doit agir :

| # | Message | Où |
|---|---|---|
| A1 | Blocages d'un passage d'étape, pièces manquantes (les 18 codes de `CATALOGUE_MANQUES`, plus RH+ et D+) | fenêtres de blocage |
| A2 | PTF manquante au D+ (rappel) | panneau de démarrage |
| A3 | Démarrage en retard, fin de mission proche, intercontrat | Missions, tableau de bord |
| A4 | Les cinq contrôles financiers (CRA manquant, non facturé, écart, impayé, mission sans CRA) | onglet Finance |
| A5 | Relances qualité, points de suivi, évaluations prestataires, bilans et entretiens RH | Ma journée |
| A6 | Point hebdo à remplir, à valider ; accords de démarrage à donner (et l'escalade au n+1) | Ma journée |
| A7 | Information RGPD d'un candidat en retard ; rendez-vous à conclure | Ma journée, fiche candidat |
| A8 | Part d'objectif négative | Objectifs (qui fixe) |
| A9 | Prime payée devenue non due | Validation du variable (`VALIDER_VARIABLES`) |
| A10 | Échéances de conservation RGPD (candidats, contacts, utilisateurs) | Administration › RGPD (`GERER_RGPD`) |
| A11 | Société ou établissement fermé (Annuaire) | fiche compte |

**Ni l'un ni l'autre** → inchangé : les REFUS de règle (opposition au
démarchage, doublon, fichier refusé, fiche archivée), les informations
(annonce d'ouverture de compte, nouveautés, avis de vente croisée, avis de
démarrage), et les bandeaux de « voir comme ».

## 4. Décisions de Louis (03/12/2026)

- **D1 — Les modèles ne se déposent que par le COSMIC FOUNDER.**
  `GERER_MODELES_DOCUMENTS` lui est réservée (habilitations livrées et
  migration de données pour les bases existantes). Les avertissements de
  dépôt (C1 à C4) sont des conseils de direction : lui seul les voit.
- **D2 — Tout le pilotage qualité est réservé au COSMIC FOUNDER** :
  indicateurs non tenus ET revue de direction (`QUALITE_PILOTER` retirée
  aux Founders et Directeurs). Seules les ACTIONS concrètes — point de
  suivi à faire, pièce manquante — vont aux BM concernés.
- **D3 — Ni date ni lieu de naissance, ni n° de sécurité sociale** dans le
  CRM : « [à compléter] » dans Word. Jamais de nationalité.
- **D4 — Les dossiers SharePoint se nomment par la RÉFÉRENCE de la
  fiche** (« C-0142 », « M-0031 »), jamais par un nom de personne.
- **D5 — Les durées de conservation se saisissent** par Louis ; sans
  durée, « à fixer ».
- **D6 — L'ordre : 11c, 11a, 11b.**

## 5. Tes dossiers OneDrive, et ce que le CRM en reprend

> Correspondance validée par Louis le 03/12/2026. « CLIENTS › ADMINISTRATIF »
> passe en **11b** (contrat client, ci-dessus).

Inventaire du 03/12/2026 : **noms de dossiers seulement**, aucun fichier
ouvert, arrêt au-dessus de tout dossier nommé d'après une personne. Trois
espaces : GROUPE, MISTRAL, CONSULTING (les deux sociétés ont la même
arborescence CLIENTS / CONSULTANTS ; DIRECTION n'existe que chez MISTRAL).
« Repris » veut dire : les NOUVEAUX documents de ce genre se génèrent ou se
rangent dans le CRM. **Aucun ancien fichier n'est importé** (ta décision).

| Dossier | Proposition | Dans le CRM |
|---|---|---|
| GROUPE › QUALITÉ › <société> › SMQ ISO 9001 (COM, GRH, FIN, MGT) | **Dès ce lot** | les quatre processus de départ ; tes formulaires déposés comme modèles de la bibliothèque, par toi (D1) |
| GROUPE › QUALITÉ › MISTRAL › RÉFÉRENTIEL | **Dès ce lot** | la liste des types et la codification (étape 6) |
| GROUPE › QUALITÉ › MISTRAL › KPI | Hors CRM | le CRM calcule ses indicateurs qualité (règle 42, Q4) ; un tableau à part ferait une seconde vérité |
| GROUPE › QUALITÉ › MISTRAL › RGPD | Plus tard | le registre des traitements reste un document ; ce que le CRM fait déjà (export, anonymisation, conservation) n'y est pas recopié |
| GROUPE › QUALITÉ › CIR, RSE, JEI | Hors CRM | dossiers fiscaux et extra-financiers |
| CLIENTS › <client> › BESOINS | **Dès ce lot** | la PTF rangée sous COM, dossier du besoin (`B-…`) |
| CLIENTS › <client> › ADMINISTRATIF | **11b** | le contrat client (contrat-cadre, référencement) rattaché au compte, rappel deux mois avant l'échéance |
| CLIENTS › PROSPECTS, ANCIENS FICHIERS AO | Hors CRM | la prospection vit dans le CRM ; les anciens appels d'offres restent des archives |
| CONSULTANTS › DOSSIERS › <personne> › contrat de travail | **11b** | contrats générés puis signés (étape 2) |
| … › documents administratifs | **Dès ce lot** | les pièces déposées sur la fiche (titre de séjour…), rangées sous GRH |
| … › dossier de compétences, ordre de mission | **Dès ce lot** | déjà générés par le CRM (règles 47, 48) ; seul le rangement change |
| … › EA – EP | **Dès ce lot** | les pièces RH du bilan (règle 42, Q3b), rangées sous GRH, lues par la pyramide |
| … › formation, changement de statut | Plus tard | types à créer dans la bibliothèque le jour où un modèle existe |
| … › santé sécurité | Hors CRM | donnée de santé : aucune raison de la faire entrer |
| CONSULTANTS › PACK ADMINISTRATIF EMBAUCHE, DOCUMENTS VIERGES | **Dès ce lot** | ce sont des modèles : tu les déposes dans la bibliothèque, après relecture (jamais copiés par moi) |
| CONSULTANTS › SOUS TRAITANTS | **11b** | contrat de sous-traitance (freelance, portage), rangé sous la mission |
| CONSULTANTS › FORMATION | Plus tard | |
| RECRUTEMENT › CANDIDATS VALIDÉS | **Dès ce lot** | documents de la fiche candidat, dossier `C-…` |
| RECRUTEMENT › ANNONCES | Plus tard | un type « annonce » rattaché au besoin, si tu le veux |
| RECRUTEMENT › CVTHÈQUE | Hors CRM | le vivier est dans le CRM ; pas de reprise |
| DIRECTION (juridique, finance, RH interne, achats, academy) | Hors CRM | statuts, banque, URSSAF, comptabilité : rien que le CRM doive générer ; la RH interne attend un dossier collaborateur (plus tard) |
| COMMUNICATION, CRM, ESPACE ÉQUIPE, PROSPECTION | Hors CRM | |
