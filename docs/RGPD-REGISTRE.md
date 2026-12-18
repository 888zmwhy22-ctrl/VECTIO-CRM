# Registre des activités de traitement — VECTIO CRM

> Article 30 du RGPD. Rédigé le 16/11/2026 à partir de ce que le code fait
> **réellement** (schéma `prisma/schema.prisma`, services, infrastructure) —
> pas de ce qu'il devrait faire. Tout ce que le code ne permet pas de savoir
> est marqué **[À COMPLÉTER PAR LOUIS]**. Une durée « signalée » est calculée et
> affichée par le CRM, mais appliquée par une personne (règle 16 :
> aucune suppression automatique).

## Responsable du traitement

| | |
|---|---|
| Organisme | Groupe VECTIO — sociétés **VECTIO Mistral** et **VECTIO Consulting** (une ou deux entités responsables ? responsables conjoints ?) **[À COMPLÉTER PAR LOUIS]** |
| Adresse, SIREN | **[À COMPLÉTER PAR LOUIS]** |
| Représentant | Louis Dubarry **[fonction À COMPLÉTER PAR LOUIS]** |
| Délégué à la protection des données | **[À COMPLÉTER PAR LOUIS]** (désigné ou non ; contact pour l'exercice des droits) |
| Outil | VECTIO CRM, hébergé sur Microsoft Azure, région France Central ; **base de données chez Supabase, région Paris (eu-west-3)** depuis le 25/11/2026, en attendant qu'Azure ait de la place pour PostgreSQL |

## Vue d'ensemble — un traitement par ligne

| N° | Traitement | Finalité | Base légale | Personnes | Données | Destinataires | Sous-traitants | Hors UE | Conservation appliquée par le CRM | Sécurité |
|---|---|---|---|---|---|---|---|---|---|---|
| T1 | Prospection B2B | Identifier, contacter et suivre des interlocuteurs en entreprise ; ouvrir des comptes clients | Intérêt légitime (6.1.f), droit d'opposition | Contacts professionnels de prospects et clients | Identité, coordonnées pro (et perso si fournies), poste, LinkedIn, échanges, opposition | Ingénieurs d'affaires du périmètre ; direction | Azure, Supabase, Microsoft 365, Evaboot, FullEnrich | Selon outils (voir § T1) | **36 mois** (réglables) après le dernier échange venu du contact, sa collecte ou la fin d'une mission qu'il suivait — signalée, anonymisation par un administrateur ; opposition gardée en empreintes | Voir § 6 |
| T2 | Recrutement et vivier | Sourcer, évaluer et proposer des candidats ; garder un vivier | Mesures précontractuelles (6.1.b) pendant le process ; intérêt légitime puis consentement pour le vivier | Candidats | Identité, coordonnées, CV, parcours, prétentions, autorisation de travail, entretiens et avis | Recruteurs et ingénieurs d'affaires (vivier commun / périmètre) | Azure, Supabase, Microsoft 365 | Non, si le tenant Microsoft 365 est en UE | **24 mois** après le dernier contact ou consentement — signalée, anonymisation par un administrateur | Voir § 6 |
| T3 | Consultants et missions | Staffer et suivre les missions, renouvellements, intercontrat | Exécution du contrat de travail ou de prestation (6.1.b) ; obligation légale (autorisation de travail) | Consultants salariés et freelances ; contacts clients | Identité, contrat, titre de séjour, rémunération, missions, TJM, CRA | Porteur de la mission et sa hiérarchie ; RH ; direction | Azure, Supabase, Microsoft 365, Payfit | Non | **Aucune** : exclue de l'écran de conservation | Voir § 6 |
| T4 | Pilotage financier et variable | Calculer CA, marge, objectifs et variable des collaborateurs ; préparer la paie | Exécution du contrat de travail (6.1.b) ; obligation légale (paie) ; intérêt légitime (pilotage) | Collaborateurs, consultants, clients facturés | Jours travaillés, coûts, salaires, factures, objectifs, primes | Direction ; la personne et sa hiérarchie (variable) ; qui valide la paie | Azure, Supabase, Payfit, Qonto, Pennylane | Non | **Aucune** ; mois validés figés | Voir § 6 |
| T7 | Cartographie des comptes et parcours des candidats | Cartographier les comptes, connaître nos anciens chez eux, prioriser la chasse | Intérêt légitime (6.1.f) ; accord du candidat pour une référence | Candidats, consultants, tiers cités (anciens managers), contacts | Expériences (entreprise, direction, période, rôle), nom et fonction du tiers cité, rôle d'influence | Selon la fiche du candidat (vivier) et le périmètre | Azure, Supabase | Non | Celle du candidat (T2) ; tiers devenu contact : celle de T1 (36 mois) | Voir § 6 |
| T5 | Comptes utilisateurs et journal | Contrôler l'accès, tracer qui a fait quoi, prouver la conformité | Intérêt légitime (6.1.f) : sécurité ; obligation de sécurité (art. 32) | Collaborateurs utilisateurs du CRM | Identité Entra, habilitation, organigramme, préférences, journal des modifications et consultations | Administrateurs ; la personne | Azure, Supabase, Microsoft Entra ID | Non | Désactivation au départ, anonymisation à la demande ; journal **sans limite** | Voir § 6 |

---

## 1. T1 — Prospection B2B

- **Finalité** : constituer et qualifier une base de prospection, appeler,
  prendre et tenir des rendez-vous, suivre les besoins, ouvrir des comptes.
- **Base légale** : intérêt légitime de prospecter des professionnels sur des
  sujets liés à leur fonction, avec droit d'opposition à tout moment.
  **[À COMPLÉTER PAR LOUIS : mise en balance des intérêts rédigée ?]**
- **Personnes** : interlocuteurs en entreprise (prospects, clients,
  partenaires).
- **Données** (modèle `Contact`, `Activite`, `Compte`) : prénom, nom, email
  professionnel, **email personnel** s'il est fourni, téléphone, mobile, URL
  LinkedIn, poste, département, séniorité, localisation, manager, score ICP,
  notes libres, échanges (sujet, compte rendu, date, issue d'appel), tâches.
  Traçabilité RGPD sur chaque fiche : `source`, `dateCollecte`, `optOut`,
  `optOutLe`, `dernierContactLe`. Pour les emails Outlook remontés : sujet,
  date, sens et participants connus, **jamais le corps** (règle 25).
- **Sources** : saisie, imports de fichiers (Evaboot, FullEnrich, Sales
  Navigator, export manuel), boîte Outlook de l'utilisateur (sur demande).
- **Destinataires** : ingénieurs d'affaires selon le périmètre (pyramide et
  société, règles 17 et 32) ; direction.
- **Sous-traitants et fournisseurs** : Microsoft (Azure, Microsoft 365 pour
  Outlook) ; **Evaboot** et **FullEnrich**, utilisés en dehors du CRM pour
  produire les fichiers importés. **[À COMPLÉTER PAR LOUIS : qualification —
  sous-traitants de VECTIO ou fournisseurs de données responsables de leur
  propre collecte ? DPA signés ? Localisation de leurs données ?]**
- **Opposition** : une fiche en opposition n'est plus démarchée, ajoutée à une
  liste ni réactivée par un import (règle 4), et l'opposition est comptée sur
  tous les contacts, hors périmètre compris (règle 17). **Elle survit à
  l'effacement** (lot I6) : à l'anonymisation d'un contact opposé — ou que
  l'administrateur déclare opposé en l'anonymisant —, ses emails, téléphones,
  profil LinkedIn et son nom dans son entreprise sont gardés en **empreintes
  HMAC-SHA256** (table `oppositions_demarchage`), illisibles sans la clé
  secrète `CLE_EMPREINTES_OPPOSITION` du coffre de l'environnement. Les trois
  imports de contacts (fichiers, panels, signaux), la saisie, l'API et la
  création depuis un ancien manager cité refusent alors de recréer la
  personne. Seule exception : un **homonyme** (même nom dans la même
  entreprise, aucune coordonnée en commun), qu'un administrateur RGPD peut
  créer avec un motif écrit, gardé au journal ; un import ne le décide
  jamais. La clé de production ne vit que dans le coffre de production et
  le gestionnaire de mots de passe de Louis. Valeurs normalisées avant calcul : email en minuscules sans
  espaces, téléphone au format +33, profil LinkedIn sans paramètres.
- **Pas de double appel** (lot 14, interrupteur `ANTI_DOUBLE_APPEL`) : un
  contact avec qui un collaborateur a eu un vrai échange ne lui est
  « réservé » que par un calcul sur les échanges déjà consignés — aucune
  donnée nouvelle sur la personne. Seule une libération décidée à la main
  s'écrit (`liberations_reservations` : le contact, qui le suivait, qui a
  libéré, quand), au journal du contact, donc dans son export RGPD. Un
  contact client ou suivi par un collègue sort du mode appel des autres :
  c'est une limite de plus au démarchage, jamais une ouverture.
- **Conservation appliquée** (lot I6, décision de Louis du 25/11/2026) :
  **36 mois**, réglables entre 6 et 36 dans Administration › Conservation
  RGPD, à compter de la date la plus récente entre le **dernier échange VENU
  du contact** (appel décroché, échange entrant, rendez-vous tenu, réunion
  Teams), sa **date de collecte d'origine** — jamais réécrite par un
  ré-import — et la **fin d'une mission** dont il était l'interlocuteur (fin
  réelle ou annulation). Une relance restée sans réponse ne repousse rien.
  Pas d'échéance pendant une mission en cours ou à démarrer (relation
  contractuelle). Préavis de 60 jours. **Rien ne s'efface tout seul** (règles
  16 et 20) : l'écran montre les échéances, un administrateur (permission
  « Décider des anonymisations RGPD ») prolonge avec un motif ou anonymise.
  L'anonymisation efface l'identité, les coordonnées, le poste, les notes, le
  sujet et le compte rendu de ses échanges, tâches et réunions, son nom sur
  les expériences de candidats qui le citent et les anciennes valeurs du
  journal ; elle garde le compte, la société, le statut, la source, les dates
  et les étapes de l'entonnoir (`src/lib/services/rgpd-contacts.ts`).

## 2. T2 — Recrutement et vivier

- **Finalité** : sourcer, qualifier (EC1, EC2), proposer à un client (RT),
  recruter ; garder un vivier de profils pour de futurs besoins.
- **Base légale** : mesures précontractuelles à la demande de la personne
  pendant un process ; intérêt légitime pour un candidat sourcé (information
  de l'article 14 envoyée) ; consentement pour prolonger la conservation.
- **Personnes** : candidats, y compris sourcés sans candidature.
- **Données** (modèle `Candidat`, `Entretien`, `Document`, `Positionnement`) :
  identité, email, téléphone, LinkedIn, titre, compétences, séniorité,
  expérience, disponibilité, **autorisation de travail et fin de validité du
  titre de séjour**, nationalité (texte libre, depuis le 18/12/2026 —
  décision de Louis, règle 16), type de contrat,
  prétentions de salaire ou de TJM, mobilité, télétravail, leviers de
  motivation, notes, comptes rendus et avis d'entretien, CV et pièces.
  Traçabilité : `source`, `dateCollecte`, `optOut`, information RGPD (date,
  adresse), consentement (date, moyen), fin de conservation et motif.
- **Destinataires** : le vivier des disponibles est commun ; une personne en
  mission ne se voit que dans le périmètre de la mission (règle 17) ; ses
  documents suivent la même règle (audit B1). Les clients reçoivent le dossier
  de compétences d'un candidat positionné : généré depuis son CV par le CRM,
  sans IA, il ne porte que son TRIGRAMME — nom, email et téléphone font
  refuser la génération (règle 48) ; il se range parmi ses documents et
  disparaît avec eux à l'anonymisation.
  Depuis le lot 11a (règle 50), un document se range sous la RÉFÉRENCE du
  candidat (« C-0142 »), jamais sous son nom : l'arborescence de stockage ne
  désigne plus personne. Chaque type de document porte une **durée de
  conservation** saisie par Louis (Administration › Plan de classement) ;
  sans durée, l'écran dit « à fixer » — l'échéance est signalée, rien ne
  s'efface tout seul (règle 16).
- **Sous-traitants** : Microsoft (Azure ; Microsoft 365 pour l'email
  d'information et, à terme, SharePoint pour les documents).
- **IA** : un CV est lu sur le serveur du CRM. Depuis le lot 20, et seulement
  si le COSMIC FOUNDER active « Claude · Dossier de compétences »
  (Administration › IA, journalisé), le texte du CV part chez Anthropic
  **pseudonymisé** : nom remplacé par le trigramme, email, téléphone,
  profils en ligne et adresse retirés, sans le nom du client du besoin. La
  réponse est un brouillon à relire ; rien n'en est gardé sauf le .docx
  généré. « Claude · Détection des profils » n'envoie que des profils
  NUMÉROTÉS (titre, séniorité, compétences, disponibilité) — ni nom, ni
  rémunération ; depuis le lot « Recherche de profils par l'IA »
  (08/12/2026), pour un candidat en process ou un consultant en
  intercontrat, aussi un extrait de son CV pseudonymisé de la même façon
  et sans montant. **Les commentaires — notes, comptes rendus
  d'entretien, échanges — ne sont JAMAIS envoyés** : ils nomment des tiers
  (collègues, clients, managers) qu'aucun remplacement automatique ne
  retrouve à coup sûr. Ils restent lus sur le serveur du CRM, par des
  règles, pour présélectionner les profils. Le texte lu d'un CV est gardé
  en base pour cette recherche (`documents.texteCv`) et effacé avec le
  fichier à l'anonymisation. Chaque appel laisse une ligne sans contenu,
  avec son coût (règle 23).
- **Conservation appliquée** : **24 mois** après le dernier contact (ou la
  collecte), ou après le dernier consentement s'il est plus récent
  (`src/lib/conservation.ts`). L'échéance est signalée 60 jours avant ; un
  administrateur décide : consentement renouvelé, prolongation motivée, ou
  anonymisation (identité, coordonnées, textes libres, fichiers, anciennes
  valeurs du journal effacés ; étapes et avis gardés pour les statistiques).
  Rien n'est automatique (règle 16).

## 3. T3 — Consultants et missions

- **Finalité** : gérer les missions (démarrage, fin, renouvellement),
  l'occupation et l'intercontrat, les pièces du contrat.
- **Base légale** : exécution du contrat de travail ou de prestation ;
  obligation légale de vérifier l'autorisation de travail d'un salarié
  étranger. **[À COMPLÉTER PAR LOUIS : à valider]**
- **Personnes** : consultants salariés, freelances, portés ; contacts clients
  de la mission.
- **Données** (modèles `Candidat` devenu consultant, `Mission`,
  `Renouvellement`, `Document`) : contrat signé, ordre de mission, avenant,
  titre de séjour, PTC, ordres et suivis de mission générés depuis les
  modèles (identité du consultant, client, dates, comptes rendus « mission »
  des points de suivi ; la PTC ne cite que son trigramme), **salaire annuel** (visible seulement avec la permission
  « salaires » et dans le périmètre — règle 19), client, TJM vendu, coût
  journalier, dates, taux d'occupation.
  **Depuis le lot 11b** : données du contrat de travail (statut cadre, CDI ou
  CDD avec fin et motif, période d'essai, adresse postale, classification
  Syntec, société de portage), contrats générés et leurs versions signées ;
  pour un freelance ou un porté, pièces de vigilance (attestation URSSAF,
  Kbis, avis de situation SIRENE ou carte d'artisan, liste des salariés étrangers d'une société de
  portage, RC professionnelle) — obligation légale du donneur d'ordre,
  articles L8222-1 et D8222-5 du Code du travail. **Jamais** la date ni le
  lieu de naissance, ni le numéro de sécurité sociale (décision D3) : le
  document généré les laisse « [à compléter] ». Contrats clients (personnes
  morales) rattachés au compte. Documents d'un COLLABORATEUR (annexe de
  variable, prêt de matériel), lus comme son dossier RH ; ils sont GARDÉS à
  l'anonymisation du collaborateur, le temps de la durée de conservation de
  leur type (décision de Louis, 03/12/2026). Les coordonnées légales des
  sociétés du groupe nomment leur représentant légal (donnée
  professionnelle, imprimée sur les contrats). L'anonymisation
  d'un candidat vide les données du contrat ; l'export des données d'une
  personne les inclut.
- **Destinataires** : porteur de la mission et sa hiérarchie ; un accès
  partagé à un compte ouvre les fiches, jamais les chiffres (règle 32).
- **Sous-traitants** : Microsoft (Azure, SharePoint à terme) ; Payfit (jours
  travaillés, en lecture seule — règle 26).
- **Traçabilité** : chaque téléchargement d'un contrat ou d'un titre de séjour
  laisse une ligne au journal (audit B1).
- **Conservation appliquée** : **aucune**. Un consultant est exclu de l'écran
  de conservation (« ses données relèvent de son contrat de travail »).
  **[À COMPLÉTER PAR LOUIS : durée après la fin du contrat — documents RH,
  titre de séjour]**

### T3 bis — Registre qualité (lot « Qualité ISO 9001 », 19/11/2026)

- **Finalité** : tenir le registre des réclamations, non-conformités et
  actions correctives exigé par l'ISO 9001 (10.2), et en prouver le
  traitement à l'audit.
- **Base légale** : intérêt légitime (6.1.f) — maîtriser la qualité de la
  prestation et démontrer la conformité à la norme.
- **Personnes** : consultants, contacts clients, collaborateurs (déclarant,
  pilote, responsables d'actions).
- **Données** (modèles `Reclamation`, `ActionQualite`) : type, origine,
  gravité, date des faits, fiche rattachée (compte, mission ou consultant),
  titre, description, cause, actions (description, responsable, échéance,
  date de réalisation, vérification d'efficacité et son commentaire), qui a
  déclaré, piloté, clos. Le formulaire rappelle de ne saisir **aucune donnée
  de santé ni d'appréciation sur la vie privée**.
- **Destinataires** : qui voit la fiche rattachée (règle 17) ; les personnes
  désignées sur la réclamation ; qui porte `QUALITE_TRAITER` pour une
  réclamation sans fiche rattachée.
- **Conservation proposée** : **5 ans après la clôture** (un cycle de
  certification et l'audit de renouvellement) **[validées par Louis le 19/11/2026, sous réserve du conseil RH]** ;
  signalée, jamais appliquée par l'outil (règle 16). L'anonymisation d'un
  consultant vide les textes des réclamations qui le concernent.
- **Aucune suppression automatique** (décision de Louis du 19/11/2026, règle
  16) : ces durées sont signalées, jamais appliquées par l'outil. Garder,
  archiver ou anonymiser reste un geste de Louis, fiche par fiche.
- **IA** : aucune donnée du registre n'est envoyée à un service d'IA.
- **Q2 — points de suivi et enquêtes** (modèles `PointSuivi`,
  `EnqueteSatisfaction`) : date, auteur, signal, comptes rendus « mission »
  et « consultant » ; note sur 5, commentaire et moyen de recueil de la
  réponse d'un contact client. Le compte rendu « mission » et l'enquête ont
  la visibilité de la mission ; le compte rendu « consultant », celle de la
  personne. Conservation proposée : **5 ans après la fin de la mission** pour
  ce qui est côté mission ; **durée du contrat + 2 ans** pour le compte rendu
  « consultant » **[validées par Louis le 19/11/2026, sous réserve du conseil RH]**. L'anonymisation d'un consultant
  vide les comptes rendus de ses points et les commentaires des enquêtes de
  ses missions.
- **Q5 — dossier ISO 9001** : un EXPORT des preuves ci-dessus, réservé à
  `QUALITE_PILOTER`, tracé au journal avant de partir. Candidats et
  consultants y sont désignés par un identifiant court, sans nom ; les
  textes libres n'y figurent que sur demande explicite ; la section des
  bilans ne donne que des dates et des états, et seulement à
  `RH_ENTRETIENS`.
- **Q3a — évaluations des prestataires** (modèles `EvaluationPrestataire`,
  `NoteEvaluation`) : freelances et portés ; notes par critère, conclusion,
  commentaire, évaluateur, date. Visibilité du prestataire, le commentaire
  d'une fin de mission suivant la mission. Conservation proposée : **5 ans
  après la dernière mission du prestataire** **[validées par Louis le 19/11/2026, sous réserve du conseil RH]**.
  L'anonymisation vide le commentaire.

### T6 — Compétences : bilans, entretiens de parcours, formations (Q3b, 19/11/2026)

- **Finalité** : suivre les formations, tenir les entretiens de parcours
  professionnel (obligation légale, loi n° 2025-989) et les bilans annuels.
- **Base légale** : obligation légale (6.1.c) pour l'entretien de parcours ;
  intérêt légitime (6.1.f) pour le bilan annuel et les formations.
- **Personnes** : collaborateurs du CRM et consultants salariés.
- **Données** (modèles `BilanAnnuel`, `ReponseBilan`, `EntretienParcours`,
  `Formation`, et `entreeLe`, `managerId`, `rhNonConcerneMotif`) : date
  d'entrée, textes des rubriques du bilan, validations datées, dates et types
  d'entretien (aucun texte libre), comptes rendus et bilans signés déposés
  (consultants), formations. **Aucune donnée sensible au sens de l'article
  9** : rappel affiché à l'écran.
- **Destinataires** : la personne, sa ligne hiérarchique (ou celle de son
  manager), qui porte `RH_ENTRETIENS`. Chaque consultation du dossier d'un
  autre est tracée (`CONSULTATION_BILAN`, une ligne par lecteur, personne et
  jour). Aucune sortie par l'API ni vers une IA.
- **Conservation proposée** : bilans — durée du contrat + 2 ans ;
  entretiens de parcours, états des lieux, formations — durée du contrat +
  6 ans **[À VALIDER PAR LOUIS ET LE CONSEIL RH]**. L'anonymisation d'un
  consultant ou d'un collaborateur vide les textes des rubriques, au bilan
  comme au journal.
- **Information** : note d'information des salariés rédigée le 26/11/2026
  (`docs/NOTE-INFORMATION-BILANS.md`), envoyée avec l'email d'invitation ;
  société responsable et contact **[À COMPLÉTER PAR LOUIS]**.
- **Mise en service** : `BILANS_RH` allumé en production le 26/11/2026.

### T7 — Cartographie des comptes et parcours des candidats (lot « Intelligence de compte », 25/11/2026)

Fonction derrière l'interrupteur `INTELLIGENCE_COMPTE`, **allumée en
production** sur décision de Louis du 26/11/2026, avec la mise en production
qui suit. Ses préalables sont levés : l'écart E1 (conservation et effacement
des contacts) par le lot I6, la clé des empreintes au coffre de production
(`docs/EXPLOITATION.md`, § 4.3).

- **Finalité** : cartographier les comptes (entités, directions, personnes,
  chaîne d'influence), savoir quels candidats et consultants y sont passés,
  identifier des références, prioriser les comptes à travailler.
- **Base légale** : intérêt légitime (6.1.f) de l'ESN à prospecter et à
  connaître ses comptes ; pour le parcours du candidat, la même base que T2.
  La **prise de référence** repose sur l'**accord du candidat**, recueilli et
  daté sur l'expérience (sans « oui », le CRM la refuse).
- **Personnes** : candidats et consultants (leur parcours) ; **tiers cités**
  par eux — anciens managers et interlocuteurs ; contacts des comptes.
- **Données** :
  - expérience (`ExperienceCandidat`) : entreprise, entité, direction et sa
    famille, période au mois, rôle, accord pour une référence (date, moyen) ;
  - **tiers cité** : nom et fonction, **rien d'autre** (strict nécessaire
    professionnel). Il ne devient un contact que si une personne le décide,
    avec la source « cité par un candidat » et la date de la citation ;
  - contact : rôle d'influence, famille de direction, confiance déclarée ; le
    niveau de relation est **calculé** sur les échanges, jamais stocké ;
  - score de compte : calculé à l'affichage, jamais stocké, sans aucun nom.
- **Destinataires** : une expérience se lit comme la fiche du candidat (règle
  du vivier) ; la carte d'un compte ne montre une personne du vivier qu'à qui
  peut ouvrir sa fiche, et COMPTE les autres sans les décrire. Les contacts
  suivent le périmètre.
- **Conservation** :
  - expériences et tiers cités sur l'expérience : **celle du candidat** (T2,
    24 mois après le dernier contact) ; l'anonymisation du candidat vide le
    nom et la fonction du tiers, le rôle, la direction exacte, l'entité, les
    dates et les valeurs du journal ;
  - tiers devenu contact : **celle des contacts (T1)** — 36 mois à compter
    du dernier échange venu de lui, de la citation (sa date de collecte) ou de
    la fin d'une mission qu'il suivait ; anonymisation par un administrateur,
    opposition qui survit à l'effacement, y compris contre une nouvelle
    citation du même nom dans le même compte (lot I6, écart **E1** levé le
    26/11/2026).
- **IA** : l'assistant de compte (interrupteur `ASSISTANT_COMPTE`) est éteint
  partout et branché sur aucun service. Ce qui partirait ne contient **aucune
  donnée de candidat ni de consultant, aucun nom de personne** (vérifié par
  `tests/architecture.test.ts`).
- **Information** : les tiers cités devenus contacts sont informés comme les
  contacts (T1) : au **premier contact** (email ou appel), avec leur **droit
  d'opposition**. La source y est indiquée de façon **générique** — « vos
  coordonnées professionnelles ont été recueillies dans le cadre de nos
  échanges professionnels » — **sans jamais nommer le candidat** qui les a
  cités, pour protéger la confidentialité du candidat (décision de Louis du
  26/11/2026).

## 4. T4 — Pilotage financier et variable

- **Finalité** : chiffre d'affaires, marge, contrôles financiers, objectifs,
  calcul et validation mensuelle de la rémunération variable, fichier de paie.
- **Base légale** : exécution du contrat de travail (rémunération variable) ;
  obligation légale (paie) ; intérêt légitime (pilotage de l'activité).
- **Personnes** : collaborateurs commerciaux et managers (objectifs,
  variable) ; consultants (coûts, jours travaillés) ; clients (factures).
- **Données** : miroirs en **lecture seule** de Payfit (CRA, contrats),
  Qonto et Pennylane (factures) ; coûts saisis ; objectifs par personne ;
  poste et barème ; lignes de variable calculées puis **figées** à la
  validation ; reprises. La consultation du variable d'un autre écrit une
  ligne au journal (une par lecteur, personne et jour).
- **Destinataires** : la personne et sa hiérarchie (variable, règle 39) ;
  direction ; qui porte `VALIDER_VARIABLES` ; le prestataire de paie (fichier
  exporté, journalisé). **[À COMPLÉTER PAR LOUIS : qui reçoit le fichier de
  paie]**
- **Sous-traitants** : Payfit, Qonto, Pennylane (lecture seule par API ou
  export déposé), Microsoft Azure.
- **Conservation appliquée** : **aucune**. Les mois validés ne se rouvrent
  jamais ; les miroirs sont resynchronisés, pas purgés. **[À COMPLÉTER PAR
  LOUIS : durée — 5 ans pour les éléments de paie ?]**

## 5. T5 — Comptes utilisateurs et journal

- **Finalité** : donner accès sur invitation, appliquer les habilitations et
  le périmètre, tracer toute écriture et les consultations sensibles,
  permettre le contrôle (« voir comme », en lecture seule ; sans motif ni
  trace depuis le 07/12/2026, décision du responsable de traitement).
- **Base légale** : intérêt légitime (sécurité et traçabilité) ; obligation de
  sécurité (article 32).
- **Personnes** : collaborateurs du groupe disposant d'un accès.
- **Données** (modèles `Utilisateur`, `JournalModification`,
  `ConnexionMicrosoft`, `AppelIa`) : email, prénom, nom, identifiant Entra,
  habilitation, responsable, agence, sociétés, dernière connexion,
  téléphone professionnel (saisi par la personne dans « Mon profil », imprimé
  sur les ordres de mission qu'elle porte),
  préférences d'affichage, seuils personnels ; journal (qui, quand, quel
  champ, ancienne et nouvelle valeur) ; jetons Microsoft Graph **chiffrés** ;
  appels à l'IA (qui, quand, quoi — **jamais le contenu**).
- **Destinataires** : administrateurs ; la personne (« Mon profil »).
  **Depuis le lot 13 (interrupteur `JOURNAL_RESERVE`), l'historique des
  fiches et les traces d'accès ne se lisent que par le COSMIC FOUNDER**
  (et, depuis le 09/12/2026, Admin CRM ; permission `VOIR_JOURNAL`) : le journal dit qui a fait quoi, il ne sert
  pas à surveiller le travail de chacun. Le nom de qui a anonymisé une fiche
  suit la même règle ; la date reste visible. L'export des données d'une
  personne (droit d'accès, article 15) garde son journal.
- **Sous-traitants** : Microsoft (Entra ID pour l'authentification, Azure).
- **Conservation appliquée** : au départ, désactivation ; **anonymisation à
  la demande** d'un administrateur (« Ancien utilisateur n°X », règle 31). Le
  **journal n'a pas de durée** : il est vidé de ses valeurs seulement à
  l'anonymisation d'un candidat ou d'un utilisateur. Journaux techniques
  Azure : **30 jours** (Log Analytics). **[À COMPLÉTER PAR LOUIS : durée du
  journal applicatif]**

## 6. Mesures de sécurité (communes)

| Mesure | Où |
|---|---|
| Hébergement Azure France Central ; base PostgreSQL managée (Supabase, Paris, depuis le 25/11/2026) ; HTTPS seul, TLS 1.2 minimum, FTP désactivé | `infra/` |
| Base chez Supabase : connexion chiffrée imposée et certificat vérifié ; un projet par environnement ; API de données, Auth, Storage et Realtime de Supabase inutilisés et contrôlés par script ; rôles de l'API sans aucun droit sur les tables du CRM ; aucune clé d'API Supabase | `infra/scripts/verifier-la-base-supabase.sh`, `docs/EXPLOITATION.md` § 3 bis |
| Connexion Microsoft Entra ID avec MFA ; Easy Auth obligatoire ; l'application refuse de démarrer sans lui | `infra/main.bicep`, `src/lib/authentification.ts` |
| Accès sur invitation, vérifié à CHAQUE requête par le proxy (un compte du tenant sans fiche active et habilitée est refusé partout, sans création de fiche) ; habilitations composées de permissions ; périmètre par pyramide et par société, vérifié dans les services | règles 10, 15, 17, 32 ; `src/proxy.ts` |
| Salaires et coûts : double condition permission + périmètre | règle 19 |
| Journal de toute écriture, dans la même transaction, lisible du seul COSMIC FOUNDER depuis le lot 13, et d'Admin CRM depuis le 09/12/2026 (`VOIR_JOURNAL`, règles 53 et 61) ; consultations sensibles tracées (variable d'un autre, contrat et titre de séjour téléchargés, export de l'explorateur, et depuis le lot 12 tout export de liste ou d'analyse — réservé aux Founders, avec son nombre de lignes —, lectures financières et salariales par l'API ou MCP) | règles 9, 15, 22, 39, 52, 53 ; audit B1, I5 |
| Aucune suppression des données métier ; anonymisation seulement par deux fichiers contrôlés | règles 8, 16 |
| Secrets dans Azure Key Vault, lus par identité managée ; aucun secret dans le dépôt | règle 12 |
| Jetons Microsoft chiffrés en base ; Graph fermé en mode « voir comme » | règles 12, 15, 25 |
| Fichiers déposés contrôlés (taille, extension, signature) ; téléchargement sans cache, sans exécution | `services/documents.ts` |
| Politique de sécurité du contenu, HSTS, protection contre l'intégration | `src/proxy.ts`, `next.config.ts` |
| IA désactivée par défaut ; chaque appel tracé sans contenu, avec son coût ; un CV ne part que pseudonymisé et seulement après activation par le COSMIC FOUNDER ou Admin CRM ; plafond mensuel (100 $, alerte à 80 $) | règles 23, 24, 60 |
| Sauvegardes : Supabase Pro 7 jours (prod), plus une sauvegarde complète avant chaque mise en production, dans un stockage Azure privé, effacée au bout de 90 jours ; avant la mise en ligne, sauvegarde quotidienne chiffrée hors du poste, au plus 30 fichiers, restauration testée le 16/11/2026 | `docs/EXPLOITATION.md` § 6 |

## 7. Écarts connus entre ce registre et l'outil

Relevés par l'audit du 16/11/2026 (`docs/AUDIT-MISE-EN-LIGNE.md`) ; ils
n'invalident pas le registre, ils disent ce qui reste à faire.

- ~~**E1 — Contacts (T1)**~~ : **levé le 26/11/2026 par le lot I6** — durée
  calculée et signalée, anonymisation par un administrateur, opposition qui
  survit à l'effacement (§ 1). Il ne bloque plus l'allumage de
  `INTELLIGENCE_COMPTE` (T7), sous réserve de la clé des empreintes au coffre
  de production.
- ~~**E2 — Droit d'accès et portabilité**~~ : **levé le 03/12/2026** —
  « Exporter ses données » sur la fiche d'un candidat, d'un consultant, d'un
  contact ou d'un collaborateur (§ 9), derrière l'interrupteur
  `EXPORT_DONNEES_PERSONNE` jusqu'à sa recette.
- **E3 — Analyse de réunion par IA** : une réunion avec un candidat pourrait
  être analysée si l'IA était activée (audit I2). Le défaut actuel est
  « aucune IA ».
- **E4 — Documents en ligne** : tant que SharePoint n'est pas branché, ils
  vivent sur le disque d'App Service, hors des sauvegardes de la base (audit
  I8). Décision du 25/11/2026 : en production, la bibliothèque
  « ENREGISTREMENTS CRM » d'un site dédié, « CRM VECTIO »,
  ouvert au seul CRM ; la recette (démonstration) reste sur son disque.
- **E5 — Pièces hors du CRM** : des CV ou pièces conservés dans les
  archives du site SharePoint central « VECTIO » échappent aux durées et à
  l'anonymisation du CRM. Si ces archives existent, ce registre doit dire
  qui les tient et combien de temps **[À COMPLÉTER PAR LOUIS]**.

## 8. Sous-traitants et transferts hors UE

| Prestataire | Rôle | Données | Localisation / transfert | DPA |
|---|---|---|---|---|
| Microsoft Azure | Hébergement de l'application, coffre de secrets, journaux, sauvegardes d'avant mise en production | Toutes | France Central (UE) | **[À COMPLÉTER PAR LOUIS]** |
| Supabase (Supabase Inc.), depuis le 25/11/2026 | **Base de données** de la production (offre Pro) et de la recette (offre gratuite, données de démonstration seulement) ; sauvegarde quotidienne de la production, 7 jours. Ni API, ni Auth, ni stockage de fichiers de Supabase : seulement PostgreSQL | Toutes celles de la base | **Paris (AWS eu-west-3, UE)**. Société américaine : accès éventuel du support depuis hors UE — base du transfert (clauses types, DPF) à lire dans le DPA **[À VÉRIFIER PAR LOUIS]**. Sous-traitant ultérieur : Amazon Web Services | **À accepter** dans l'écran de Supabase : organisation de la production → *Organization Settings* → *Legal Documents* → *Data Processing Addendum* (aucun coût). Date d'acceptation : **[À COMPLÉTER PAR LOUIS]** |
| Microsoft 365 / Entra ID | Authentification, Outlook, Teams, SharePoint | Identité, emails (métadonnées), transcriptions lues puis jetées, documents | Région du tenant **[À COMPLÉTER PAR LOUIS]** ; EU Data Boundary **[à confirmer]** | **[À COMPLÉTER PAR LOUIS]** |
| Payfit | Paie (lecture seule) | Contrats, jours travaillés ; coût employeur par salarié tiré du journal comptable (`accounting-v2`, nom et identifiant de contrat, montants des comptes 64 — aucun NIR, aucun bulletin) | France **[à confirmer]** | **[À COMPLÉTER PAR LOUIS]** |
| Qonto | Banque, factures (lecture seule) | Factures, clients | France **[à confirmer]** | **[À COMPLÉTER PAR LOUIS]** |
| Pennylane | Comptabilité (lecture seule) | Factures, clients | France **[à confirmer]** | **[À COMPLÉTER PAR LOUIS]** |
| Evaboot | Extraction de listes depuis LinkedIn Sales Navigator, hors CRM | Contacts professionnels | **[À COMPLÉTER PAR LOUIS]** | **[À COMPLÉTER PAR LOUIS]** |
| FullEnrich | Enrichissement d'emails et de téléphones, hors CRM | Contacts professionnels | **[À COMPLÉTER PAR LOUIS]** | **[À COMPLÉTER PAR LOUIS]** |
| Anthropic (facultatif, **désactivé** ; chaque usage s'active à part dans Administration › IA, journalisé) | Rédaction d'un dossier de compétences et ordre des profils d'un besoin (l'analyse de réunion et la recherche d'actualités sont supprimées depuis le 08/12/2026) | CV pseudonymisé (trigramme, sans coordonnées) et texte du besoin sans client ; vingt profils numérotés sans nom ni rémunération, avec leur CV pseudonymisé sans montant — jamais les commentaires sur les candidats | États-Unis — transfert hors UE ; base (DPF, clauses types) **[À COMPLÉTER PAR LOUIS avant toute activation]** | **à signer avant activation** |

## 9. Exercice des droits

| Droit | Comment, aujourd'hui |
|---|---|
| Information | Candidats sourcés : email de l'article 14 après aperçu, preuve sur la fiche ; retard calculé à un mois. Contacts et candidats spontanés : **[À COMPLÉTER PAR LOUIS : mentions sur les emails de prospection et les annonces]** |
| Opposition | Case « opposition » sur la fiche, respectée par l'import et les listes ; gardée en empreintes après l'effacement d'un contact |
| Accès, portabilité | « Exporter ses données » sur la fiche (candidat, consultant, contact, collaborateur), permission `EXPORTER_DONNEES_PERSONNE`, réservée depuis le lot 12 au COSMIC FOUNDER et au Founder (et à Admin CRM, qui porte tout le catalogue, depuis le 09/12/2026) : une archive .zip avec une page lisible (`lisez-moi.html`), les mêmes données en JSON (portabilité) et les documents déposés. Chaque export laisse une ligne « Export » (Administration › Traces d'accès). Hors de l'archive : les données de tiers (l'interlocuteur cité dans une expérience), les chiffres de Vectio (TJM vendu, marge) et, pour qui ne voit pas les salaires, la rémunération — l'archive le dit. Délai légal : un mois |
| Rectification | Modification de la fiche, journalisée |
| Effacement | Candidats, contacts et utilisateurs : anonymisation par un administrateur — pour un contact, depuis sa fiche à tout moment ou depuis l'écran de conservation ; son opposition survit en empreintes |
| Contact pour exercer ses droits | **[À COMPLÉTER PAR LOUIS]** |

*Révision du registre : à chaque lot qui ajoute une donnée personnelle, une
source ou un destinataire.*
