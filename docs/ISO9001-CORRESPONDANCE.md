# ISO 9001:2015 — ce que le CRM prouve, ce qui manque, ce qui reste dehors

> Rédigé le 18/11/2026, en préparation du lot « Qualité ISO 9001 », à partir
> de ce que le code fait **réellement** (schéma, services, écrans) — même
> méthode que `docs/RGPD-REGISTRE.md`. **Rien n'est codé tant que Louis n'a
> pas validé ce document et le plan de la partie C.**
>
> Objectif du lot : arriver à l'audit de certification avec presque toutes les
> preuves dans le CRM. « Presque », parce qu'une partie de la norme est faite
> de décisions de direction et de documents rédigés, que le CRM n'a pas à
> imiter : il doit en fournir la **matière** (chiffres, registres, traces),
> pas la politique.

## Comment lire ce document

Chaque exigence reçoit un des quatre états suivants :

| État | Sens |
|---|---|
| **Couvert** | La preuve existe déjà dans le CRM, et on sait où la montrer à l'auditeur. |
| **Partiel** | Une partie existe ; ce qui manque est nommé, avec le numéro de l'item du lot qui le comble (§ C). |
| **À construire** | Rien n'existe : c'est un item du lot. |
| **Hors CRM** | Une décision, un document ou une réunion de la direction. Le CRM peut au mieux en fournir les données d'entrée. |
| **Non applicable** | Exclusion à justifier dans le domaine d'application (4.3). |

Le périmètre retenu est celui d'une ESN en **assistance technique / régie** :
on vend la prestation d'un consultant, on recrute, on place, on suit, on
facture. Si VECTIO réalise aussi des **projets au forfait**, l'exigence 8.3
(conception) ne peut plus être exclue — voir la question Q3.

---

## A. Correspondance, exigence par exigence

### 4 · Contexte de l'organisme

| Exigence | État | Ce que le CRM montre | Ce qui manque / reste dehors |
|---|---|---|---|
| 4.1 Enjeux internes et externes | Hors CRM | — | Analyse de contexte (forces, faiblesses, marché) : document de direction. |
| 4.2 Parties intéressées | Partiel / Hors CRM | Les parties existent comme données : comptes clients et partenaires, contacts, consultants salariés, freelances, portés, collaborateurs (`Compte`, `Contact`, `Candidat`, `Utilisateur`). | La liste des parties intéressées et de leurs attentes reste un document. Le CRM en fournit les volumes (combien de clients actifs, de consultants, de freelances). |
| 4.3 Domaine d'application | Hors CRM | — | Rédigé par la direction, avec la justification des exclusions (8.3 si régie seule, 7.1.5). |
| 4.4 Système de management et processus | Partiel | Les trois processus opérationnels sont **codés, avec leurs règles de passage** : vente (cold call → P+ → RDV → besoin → RT → R+ → D+), recrutement (sourcing → EC1-3 → Propal → RH+), mission (à démarrer → en cours → terminée, avenants). Les conditions de passage sont refusées par les services, pas par l'écran (`docs/VISION.md` § 3 bis, règles 18, 33, 37, 41). Les indicateurs de chaque processus existent (§ 9.1). | La **cartographie des processus** (pilotes, entrées, sorties, interactions, processus support et de management) est un document. Le CRM n'a pas de notion de « pilote de processus ». |

### 5 · Leadership

| Exigence | État | Ce que le CRM montre | Ce qui manque / reste dehors |
|---|---|---|---|
| 5.1 Leadership et engagement | Hors CRM | Les points hebdo **validés** par la ligne hiérarchique prouvent un pilotage régulier (règle 36). | Implication de la direction : se prouve par la revue de direction (9.3). |
| 5.1.2 Orientation client | **Couvert** (Q2) | Satisfaction mesurée par mission et par compte, réclamations clients au registre, fins de mission et leurs motifs. | — |
| 5.2 Politique qualité | Hors CRM | — | Document signé, communiqué. Idée hors lot : la publier par l'écran « Nouveautés » pour en dater la diffusion. |
| 5.3 Rôles, responsabilités, autorités | **Couvert** | Organigramme (pyramide, agences, sociétés), habilitations composées de permissions, qui porte quoi (comptes, besoins, missions). Chaque changement d'habilitation ou de responsable est au journal. Écrans : *Administration › Habilitations*, *› Organigramme*, *› Utilisateurs*. | Le **responsable qualité** n'existe pas comme tel : il sera la ou les personnes qui portent la permission `QUALITE_PILOTER` (§ C). |

### 6 · Planification

| Exigence | État | Ce que le CRM montre | Ce qui manque / reste dehors |
|---|---|---|---|
| 6.1 Risques et opportunités | Partiel / Hors CRM | Les risques opérationnels récurrents sont déjà **calculés et signalés** : fins de mission à 90/60/30 jours, intercontrat, démarrage en retard, cinq contrôles financiers, titre de séjour qui expire, conservation RGPD (règle 20). | Le **registre des risques** (identification, cotation, actions) reste un document. Il pourra renvoyer aux actions du registre de l'item 2 (origine « risque »). |
| 6.2 Objectifs qualité | **Couvert** (Q4) | Objectifs qualité au trimestre ou à l'année (satisfaction, renouvellement, délai jusqu'au premier CV, réclamations ouvertes, actions en retard), fixés dans la grille des objectifs, historisés au journal, lus dans l'onglet « Qualité » face au réalisé. | Les objectifs non mesurables par le CRM (formation, chiffre d'affaires qualité…) restent dans la politique qualité. |
| 6.3 Planification des modifications | Partiel | Pour l'outil lui-même : circuit poste → recette → production, interrupteurs, journal (règle 40). Pour les règles métier : barèmes et objectifs versionnés à date d'effet, jamais rétroactifs. | Modifications du système qualité (organisation, processus) : hors CRM. |

### 7 · Support

| Exigence | État | Ce que le CRM montre | Ce qui manque / reste dehors |
|---|---|---|---|
| 7.1.2 Ressources humaines | Partiel | ETP en mission, intercontrat, occupation de chaque consultant, staffing (règle 19). | — |
| 7.1.3 Infrastructure | Hors CRM | `docs/EXPLOITATION.md` décrit l'hébergement, les sauvegardes, la restauration testée. | Parc informatique, postes : hors. |
| 7.1.4 Environnement de travail | Hors CRM | — | — |
| 7.1.5 Ressources de surveillance et de mesure | Non applicable | — | Aucun instrument de mesure : exclusion à écrire en 4.3. |
| 7.1.6 Connaissances organisationnelles | Partiel | Comptes rendus de RDV, d'entretiens et de missions, historique complet de chaque compte, référentiel de compétences des candidats. | Base de connaissances, retours d'expérience : hors CRM. |
| 7.2 Compétences | **Couvert** (Q3b) | À l'entrée : entretiens EC1-3 datés, compte rendu et avis, CV. En cours de contrat, pour les consultants salariés et les collaborateurs du CRM : bilans annuels à double validation sur un modèle versionné, entretiens de parcours professionnel (loi n° 2025-989, délais réglables, alertes au responsable direct), formations ; dossier *Bilans et entretiens*, lisible de la personne, de sa ligne et des RH. | Relecture des règles R1 à R12 par le conseil RH avant d'allumer `BILANS_RH` en production. |
| 7.3 Sensibilisation | Hors CRM | — | Accueil qualité, politique communiquée : hors. |
| 7.4 Communication | Partiel | Interne : point hebdo, annonces d'ouverture de compte, nouveautés. Externe : échanges consignés avec chaque client (appels, emails Outlook remontés, RDV). | Plan de communication : hors. |
| 7.5 Informations documentées | **Couvert** pour les enregistrements (Q5) | Journal de toute écriture, archivage sans suppression, documents contrôlés, téléchargements sensibles tracés ; *Dossier ISO 9001* : les preuves de la période exportées par exigence (Excel, CSV), et la liste des pièces tenues hors CRM avec leur emplacement et leur révision. Où sont stockés ces enregistrements, et comment ils sont protégés, conservés et sauvegardés : la phrase à reporter dans la procédure de maîtrise est dans `EXPLOITATION.md`, section 6 bis (base du CRM ; pièces jointes dans la bibliothèque « ENREGISTREMENTS CRM » du site SharePoint « CRM VECTIO », alimentée par le seul CRM). | Maîtrise des DOCUMENTS du système (procédures, modèles, approbation des versions) : SharePoint, site central « VECTIO », arborescence par processus — le CRM n'y a aucun droit. |

### 8 · Réalisation des activités opérationnelles

| Exigence | État | Ce que le CRM montre | Ce qui manque / reste dehors |
|---|---|---|---|
| 8.1 Planification et maîtrise opérationnelles | **Couvert** | Les critères de chaque étape sont appliqués par les services : pas d'EC1 sans prétention, pas de R+ sans TJM, pas de D+ sans pièces, accord hiérarchique en cas de conflit au démarrage, manques nommés (règles 33, 35, 37, 41). Les refus sont des preuves que le processus est tenu. | — |
| 8.2.1 Communication avec le client | **Couvert** | Échanges, RDV pris et réalisés avec compte rendu et prochaine action obligatoires, remontée Outlook. | Réclamations du client : **item 2**. |
| 8.2.2 Détermination des exigences | **Couvert** | Le **besoin** porte l'exigence du client : profil, séniorité, compétences, TJM, dates, société. Il naît avant toute proposition. | — |
| 8.2.3 Revue des exigences | Partiel | Le besoin a un statut calculé (ouvert, shooté, RT, R+, D+) et seuls « perdu » et « abandonné » se décident, avec un motif (règle 33). Le RT est la proposition, le R+ l'acceptation du client. | Pas de trace explicite « nous sommes capables de répondre » avant de s'engager. À discuter (Q6) : la plupart des auditeurs acceptent le RT comme revue, puisqu'il présente un profil nommé sur un besoin écrit. |
| 8.2.4 Modification des exigences | **Couvert** | Toute modification d'un besoin est au journal ; une mission prolongée l'est par avenant (`Renouvellement`), jamais en réécrivant sa fin (règle 18). | — |
| 8.3 Conception et développement | Non applicable ? | — | **Exclusion si VECTIO ne fait que de la régie** (Q3). Au forfait, il faudrait un suivi de projet que le CRM n'a pas. |
| 8.4 Prestataires externes | **Couvert** (Q3a) | Freelances et portés recrutés par le même processus d'entretiens, contrat déposé ; évaluation à la fin de chaque mission et réévaluation annuelle sur une grille de critères versionnée (*Administration › Qualité*), conclusion « à reconduire / sous réserve / à ne plus solliciter », relances dans Ma journée. | La société de portage n'a pas de fiche (évaluation du porté seulement). La liste des fournisseurs de moyens (logiciels, locaux) reste hors CRM. |
| 8.5.1 Maîtrise de la prestation | **Couvert** (Q2) | Cycle de vie de la mission, liste de contrôle du démarrage, alertes de fin à 90/60/30 jours, avenants ; points de suivi consultant et client à rythme réglé, enregistrés sur la mission et repris dans l'historique « Suivi » du consultant, échéances et retards sur la fiche et dans Ma journée. | — |
| 8.5.2 Identification et traçabilité | **Couvert** | Chaîne complète Compte → Besoin → Positionnement → Mission → CRA → Facture, avec les dates de chaque passage et leur auteur. | — |
| 8.5.3 Propriété du client | Partiel | Documents cloisonnés comme leur fiche parente, téléchargements sensibles tracés, données personnelles sous registre RGPD. | Clauses de confidentialité, matériel confié au consultant : hors CRM (contrats). |
| 8.5.4 Préservation | Partiel | Sauvegardes de la base ; documents (écart E4 du registre RGPD tant que SharePoint n'est pas branché). | — |
| 8.5.5 Activités après livraison | **Couvert** (Q2) | Motif de fin obligatoire, renouvellements, enquête de fin de mission. | — |
| 8.5.6 Maîtrise des modifications | **Couvert** | Avenants signés vs négociés, changement de taux d'occupation journalisé (règle 33), changement de porteur journalisé. | — |
| 8.6 Libération des produits et services | **Couvert** | Le **D+** est la libération : il exige ses pièces et, en cas de conflit, l'accord de la ligne (règle 37). Les CRA validés (lus dans Payfit) sont la réception mensuelle. | — |
| 8.7 Éléments de sortie non conformes | **Couvert** (Q1) | Le registre des réclamations, rattaché à la mission ou au compte ; motif de fin « insatisfaction du client », rupture de période d'essai, mission annulée avant démarrage. | — |

### 9 · Évaluation des performances

| Exigence | État | Ce que le CRM montre | Ce qui manque / reste dehors |
|---|---|---|---|
| 9.1.1 Surveillance et mesure | **Couvert** | Entonnoirs business et recrutement, CA, marge, intercontrat, pipeline pondéré, grille d'activité, contrôles financiers — et les indicateurs qualité (Q4). Un seul calcul par chiffre (règle 21). | — |
| 9.1.2 Satisfaction client | **Couvert** (Q2) | Enquête de fin de mission et périodique (réponse recueillie par l'ingénieur d'affaires, moyen consigné), note sur 5 et commentaire sur la fiche mission et la fiche compte ; une note basse propose une réclamation. | Indicateur au tableau de bord : Q4. |
| 9.1.3 Analyse et évaluation | **Couvert** (Q4) | Tableaux de bord, explorateur, point hebdo, onglet « Qualité » (indicateurs du périmètre, période au choix, objectifs tenus ou non). | — |
| 9.2 Audit interne | Hors CRM | — | Programme, rapports et auditeurs : hors CRM. **Mais** les écarts trouvés en audit entrent dans le registre de l'item 2 (origine « audit interne »), ce qui donne leur suivi et leur clôture. |
| 9.3 Revue de direction | **Données d'entrée couvertes** (Q5) | *Dossier ISO 9001 › Revue de direction* : les données d'entrée de 9.3.2 dans leur ordre, tirées du CRM pour la période, imprimables en PDF ; points hebdo validés. | La réunion, ses décisions et leur suivi : hors CRM (pièce « 9.3 » listée au dossier). |

### 10 · Amélioration

| Exigence | État | Ce que le CRM montre | Ce qui manque / reste dehors |
|---|---|---|---|
| 10.2 Non-conformité et action corrective | **Couvert** (Q1) | Registre des réclamations (*Qualité › Réclamations*, ⌘K, sections des fiches compte, mission et consultant) : origine, type, gravité, description, cause, actions curatives, correctives et préventives avec responsable et échéance, vérification de l'efficacité, clôture ; chaque décision au journal ; relances dans Ma journée. | — |
| 10.3 Amélioration continue | Partiel | « Signaler un problème » et « Nouveautés » pour l'outil lui-même. | Plan d'amélioration : hors CRM ; les actions d'amélioration peuvent entrer au registre (type « amélioration »). |

---

## B. Ce qui reste hors du CRM, et pourquoi

À rédiger ou tenir par la direction, sans attendre le lot :

1. **Politique qualité** (5.2) — signée, datée, diffusée.
2. **Domaine d'application et exclusions** (4.3) — dont 7.1.5, et 8.3 si régie seule.
3. **Analyse du contexte et des parties intéressées** (4.1, 4.2).
4. **Cartographie des processus** (4.4) — vente, recrutement, mission ; support (RH, finance, outil) ; management. Le CRM fournit, pour chaque processus, ses règles de passage écrites (`docs/VISION.md` § 3 bis) et ses indicateurs.
5. **Registre des risques et opportunités** (6.1).
6. **Programme et rapports d'audit interne** (9.2).
7. **Compte rendu de revue de direction** (9.3) — à partir de l'export de l'item 7.
8. **Maîtrise documentaire** (7.5) — procédures et modèles, sur SharePoint.

Pourquoi ne pas les mettre dans le CRM : ce sont des **textes rédigés et
approuvés**, pas des données saisies au fil de l'eau. Un éditeur de documents
versionnés dans le CRM coûterait cher et ferait moins bien que SharePoint.
L'écran « Dossier ISO 9001 » (item 7) peut en revanche **lister** ces pièces
avec leur emplacement et leur date de dernière révision, pour que l'auditeur
voie le dossier entier depuis un seul endroit.

---

## C. Plan du lot proposé

> Version 2 du 18/11/2026 : intègre les précisions de Louis sur les points de
> suivi, les bilans annuels, l'entretien professionnel et la visibilité des
> bilans. Les règles de l'entretien professionnel sont isolées au § C.5 pour
> être soumises au conseil RH.

### C.1 Principes appliqués à tout le lot

- **Tout est donnée en table**, sans enum, tableau ni JSON (règle 2) ; les
  listes (origines, gravités, types d'entretien) dans `src/lib/referentiels.ts`.
  Les **critères d'évaluation, le modèle de bilan et les rythmes** sont des
  réglages modifiables depuis l'administration, en **versions datées** comme
  les barèmes : une grille modifiée ne réécrit jamais une évaluation ou un
  bilan déjà ouvert.
- **Un service par objet** dans `src/lib/services/`, Zod en entrée, droits par
  `exigerDroitSurFiche` / `exigerPermission`, journal dans la même transaction,
  archivage sans suppression, `ACTIF` partout (règles 3, 7, 8, 9, 15).
- **Aucun minuteur** : « enquête à envoyer », « point de suivi en retard »,
  « action en retard », « bilan à faire », « entretien de parcours à
  prévoir » se **calculent à l'affichage** (règle 20).
- **Un chiffre, un endroit** : les indicateurs qualité se calculent dans
  `services/indicateurs-qualite.ts` (calculs purs dans `src/lib/qualite.ts`),
  lu par l'onglet, les objectifs et le dossier d'audit (règle 21).
- **Aucune IA** : aucun fichier du lot n'importe `@/lib/ia` ; un test le
  vérifie (règle 23).
- **RGPD** : les textes libres sont vidés par `rgpd-candidats.ts` et
  `rgpd-utilisateurs.ts` à l'anonymisation — aucun troisième fichier
  (règle 16). Un **sixième traitement** est ajouté au registre (§ C.7).
- **Interrupteur** `QUALITE_ISO` (règle 40), et un second, `BILANS_RH`, pour
  pouvoir livrer la partie qualité sans attendre l'avis du conseil RH.
- **Menu inchangé** (règle 34) : onglet « Qualité » du tableau de bord, tuiles
  d'administration, sections des fiches compte, mission, consultant et de
  « Mon profil », bulle d'actions, ⌘K. Tout déclaré dans `plan-du-site.ts`.

### C.2 Permissions proposées (domaine nouveau « Qualité et RH »)

| Permission | Ouvre | Habilitations livrées (proposition) |
|---|---|---|
| `QUALITE_DECLARER` | Déclarer une réclamation, une non-conformité, une suggestion, sur ce qu'on voit | Toutes |
| `QUALITE_TRAITER` | Qualifier, analyser la cause, poser et suivre les actions, vérifier l'efficacité, clôturer | Direction, responsables |
| `QUALITE_PILOTER` | Régler rythmes et critères, dossier ISO, revue de direction | Direction |
| `RH_ENTRETIENS` | Voir et tenir formations, bilans annuels et entretiens de parcours de **tout le monde** (hors de sa ligne) ; régler le modèle de bilan et les délais légaux | RH, direction |

Points de suivi, enquêtes et évaluations de prestataires **réutilisent**
`PLACEMENT_MODIFIER`, dans le périmètre de la mission : c'est le porteur de la
mission qui les fait. Les bilans n'ont pas besoin de permission pour la ligne
hiérarchique : elle se lit dans la pyramide (§ C.6).

### C.3 Les sous-lots, dans l'ordre

Chaque sous-lot se termine par la suite complète au vert, un contrôle
`test:ecrans` par invariant nouveau, et la mise à jour de `docs/VISION.md`,
`docs/RGPD-REGISTRE.md`, `docs/DECISIONS.md` et de ce document.

**Q1 · Registre des réclamations et actions (item 2 ; 10.2, 8.7)** — sans
changement par rapport à la version 1.
- Origines (client, consultant, interne, audit interne, risque), types
  (réclamation, non-conformité, amélioration), gravités, statuts (ouverte,
  analysée, action en cours, à vérifier, close, close sans suite avec motif).
- Tables `reclamations` (rattachée à au plus un compte, une mission ou un
  consultant) et `actions_qualite` (corrective ou préventive, responsable,
  échéance, faite le, efficacité vérifiée le, par qui, verdict). Une
  réclamation ne se clôt qu'avec toutes ses actions vérifiées.
- Visibilité par la fiche parente (règle 17, comme `refusSurDocument`).
- Ma journée : actions à échéance ou en retard, efficacités à vérifier,
  réclamations à qualifier.

**Q2 · Suivi de mission et satisfaction client (items 3 et 1 ; 8.5.1, 9.1.2)**
- Points de suivi : voir **§ C.4**, qui détaille la visibilité demandée.
- Enquêtes de satisfaction : table `enquetes_satisfaction` (mission, contact
  client, motif fin de mission ou périodique, envoyée le, répondue le, note
  sur 5, commentaire, moyen de recueil), saisies par l'ingénieur d'affaires
  (recommandation Q1 de la version 1, sans objection). Une enquête est
  toujours **côté client** : rattachée à la mission, résultat sur la fiche
  compte et la mission, jamais sur le profil du consultant.
- Une note sous le seuil réglé, ou un point de suivi « problème », **propose**
  d'ouvrir une réclamation pré-remplie ; l'utilisateur confirme.
- Réglages : rythme des points (consultant, client), rythme de l'enquête
  périodique, seuil de note.

**Q3a · Évaluation des prestataires (item 4 ; 8.4)** — sans changement.
- Critères réglables et versionnés ; évaluation d'un freelance ou d'un porté
  à la fin de chaque mission et une fois par an, notes par critère,
  conclusion (à reconduire / sous réserve / à ne plus solliciter).

**Q3b · Formations, bilans annuels et entretiens de parcours (item 6 ; 7.2)**
- Voir **§ C.5** (règles légales) et **§ C.6** (bilans, visibilité).

**Q4 · Indicateurs et objectifs qualité (item 5 ; 6.2, 9.1.3)**
- Satisfaction moyenne, taux de renouvellement, délai besoin → premier CV,
  réclamations ouvertes, actions en retard, points de suivi en retard,
  **entretiens de parcours en retard**, **bilans annuels non tenus**.
- Définitions à écrire dans `docs/VISION.md` § 4 bis (taux de renouvellement
  et délai jusqu'au premier CV : définitions de la version 1).
- Nature `NIVEAU` et **sens** (plus haut / plus bas = mieux) ajoutés aux
  indicateurs d'objectif (règle 38) : seule modification d'un mécanisme
  existant.
- Onglet « Qualité » du tableau de bord. L'indicateur des entretiens en
  retard n'y montre **que des nombres** pour qui n'a pas `RH_ENTRETIENS` ; la
  liste nominative suit la visibilité des bilans (§ C.6).

**Q5 · Dossier ISO 9001 et revue de direction (item 7 ; 9.3, 7.5)** — sans
changement : classeur Excel par exigence, CSV, page imprimable, personnes
désignées par un identifiant court. Pour 7.2, le dossier exporte des **dates
et des états** (entretien tenu, bilan validé, formation suivie), jamais le
contenu d'un bilan.

**Q6 · (optionnel) Réponse du client par un lien public** — sans changement,
décision à part.

### C.4 Points de suivi : côté mission, et historique de la personne

Ce que Louis a demandé : un point est enregistré **sur la mission**, pour que
ce qui touche au client reste côté client ; il apparaît aussi dans
l'historique « Suivi » du consultant, de mission en mission, **intercontrat
compris** ; qui voit le consultant mais pas le compte voit le point **sans les
informations client**.

**Données** (table `points_suivi`) :

| Champ | Côté | Note |
|---|---|---|
| `candidatId` | — | Obligatoire : un point suit toujours une personne. |
| `missionId` | client | Obligatoire pour un point avec le client ; **vide pendant un intercontrat**. |
| `avecQui` | — | `CONSULTANT` ou `CLIENT` (référentiel). |
| `contactId` | client | L'interlocuteur, pour un point avec le client. |
| `faitLe`, `meneParId` | — | Date et auteur. |
| `signal` | — | Tout va bien / à surveiller / problème. |
| `compteRenduMission` | client | Ce qui concerne la mission, le client, son organisation. |
| `compteRenduPersonne` | personne | Ce qui concerne le consultant lui-même : intégration, charge, souhaits. **Uniquement pour un point avec le consultant.** |

**Pourquoi deux textes et pas un** : un compte rendu unique écrit après un
point avec le consultant parlerait des deux, et il faudrait alors soit tout
masquer (l'historique de la personne serait vide), soit tout montrer (le
client fuiterait). Le formulaire pose deux zones distinctes, avec une aide
sous chacune. C'est la **question Q8** ci-dessous.

**Visibilité**, calculée au même endroit pour la fiche mission et pour le
profil du consultant (une fonction dans `services/visibilite.ts`, comme
`refusSurDocument`) :

| Qui regarde | Ce qu'il voit d'un point |
|---|---|
| Voit la **mission** (périmètre, ou accès partagé au compte — règle 32) | Tout. |
| Voit le **consultant** mais pas la mission | Date, auteur, avec qui, signal, `compteRenduPersonne`. À la place du client et de la mission : « Mission chez un client hors de votre périmètre ». Pour un point avec le client : seulement « Point avec le client », la date et le signal. |
| Ne voit pas le consultant | Rien (« introuvable », règle 10). |

**Intercontrat** : un point sans mission n'a pas de côté client ; il se voit
comme le consultant, qui est alors au vivier, donc visible de tous
(règle 17). Le droit d'écrire est celui de modifier le consultant.

**Écriture** : un point avec mission exige le droit de modifier la mission ;
le côté personne ne peut pas servir à écrire sur une mission qu'on ne voit
pas. Le rythme et le retard se calculent par mission en cours (consultant et
client séparément) ; aucun rythme n'est imposé pendant l'intercontrat.

### C.5 Entretien professionnel : les règles retenues, à faire valider par le conseil RH

> ⚠️ **La loi a changé.** La demande parle d'un entretien tous les 2 ans et
> d'un bilan récapitulatif tous les 6 ans : c'est l'ancienne règle de
> l'article L6315-1 du Code du travail. La loi n° 2025-989 du 24 octobre 2025
> (dite « seniors ») l'a remplacée par l'**entretien de parcours
> professionnel**, en vigueur depuis le 26 octobre 2025 ; les accords
> d'entreprise non conformes ne s'appliquent plus depuis le 1er octobre 2026.
> Les valeurs ci-dessous suivent la nouvelle loi telle que je la comprends,
> **à confirmer par le conseil RH** — c'est précisément pour cela qu'elles sont
> des **réglages**, pas des constantes du code.

**R1 — Pour qui.** Les consultants **salariés** et les collaborateurs du CRM
salariés. Jamais les freelances ni les portés (leur évaluation est celle de
l'item 4). Un collaborateur qui n'est pas salarié du groupe (mandataire,
dirigeant non salarié) est marqué « non concerné » par une personne qui a
`RH_ENTRETIENS`, avec un motif, au journal.

**R2 — Date de départ : la date d'entrée.** Elle n'existe aujourd'hui sur
**aucune** fiche : un champ `entreeLe` est ajouté à la fiche utilisateur et à
la fiche consultant, saisi par `RH_ENTRETIENS`, journalisé. Pour un
consultant, il est **proposé** au D+ de sa première mission (ou au RH+) mais
jamais posé sans confirmation, car la date d'embauche n'est pas forcément
celle du démarrage. Sans date d'entrée, la personne apparaît « date d'entrée
à renseigner » au lieu d'un calcul faux — et AUCUN bilan annuel ne lui est
réclamé (19/12/2026) : on ne sait pas si elle était là l'année du bilan. La
date d'entrée peut être FUTURE (une arrivée prévue) : aucune échéance n'est
alors ni en alerte ni en retard.

**R3 — Premier entretien de parcours** : dans les **12 mois** qui suivent
l'entrée (réglage `delaiPremierEntretienMois = 12`).

**R4 — Entretiens suivants** : **48 mois** après le dernier entretien tenu
(réglage `periodiciteEntretienMois = 48` — à remettre à 24 si le conseil RH
ou un accord d'entreprise le décide).

**R5 — État des lieux récapitulatif** : tous les **8 ans** d'ancienneté
(réglage `periodiciteEtatDesLieuxMois = 96`), le premier au plus tard avant
9 ans d'ancienneté ; il tient lieu d'entretien de parcours de l'année où il
est fait et repart le décompte de R4.

**R6 — Un entretien de « reprise »** (retour de congé maternité, parental,
d'adoption, de proche aidant, sabbatique, longue maladie…) est saisi comme un
entretien de parcours de type « reprise » et **repart le décompte** de R4.
**Le CRM ne connaît pas les congés et ne les connaîtra pas** : le motif d'une
absence est souvent une donnée de santé ou de vie privée. C'est le RH qui
pose l'entretien de reprise, le CRM ne le déclenche pas.

**R7 — Les entretiens de mi-carrière et de fin de carrière** prévus par la même
loi dépendent de l'**âge** : le CRM ne stocke aucune date de naissance et
**ne les calcule pas**. Ils peuvent être saisis comme entretiens de parcours.

**R8 — Transition** : pour une personne entrée avant la réforme, le dernier
entretien professionnel tenu sous l'ancien régime sert de point de départ de
R4. S'il n'y en a aucun de saisi, le calcul part de R3 — ce qui la montrera
« en retard », à juste titre, jusqu'à saisie de l'historique.

**R9 — Alerte** : dans **Ma journée du responsable direct** (n+1 dans la
pyramide ; s'il est désactivé, le suivant actif — même règle que le point
hebdo, `validateurAttendu`), **3 mois avant** l'échéance (réglage
`alerteAvantMois = 3`), puis « en retard » après l'échéance. Pour un
consultant salarié, le responsable est son **manager** (§ C.6, Q9).

**R10 — Ce qui est enregistré** : type (parcours, état des lieux, reprise),
date prévue, date tenue, mené par, et le compte rendu **signé** remis au
salarié, déposé en document (la loi exige un écrit). **Aucun champ de texte
libre** dans le CRM pour cet entretien : son contenu vit dans le document
signé, dont la lecture est tracée comme un contrat (`TELECHARGEMENT`).

**R11 — Indicateur** « entretiens de parcours en retard » dans l'onglet
Qualité (Q4), et pour l'état des lieux : « état des lieux dû sans formation
non obligatoire depuis 8 ans » **signalé** (c'est le cas qui entraîne
l'abondement du CPF de 3 000 €). Le CRM ne connaît les formations que si on
les y saisit : l'alerte le dit.

**R12 — Ce qui n'est pas automatique** (règles 16 et 20) : aucun rendez-vous
créé, aucun email envoyé, aucune convocation. Le CRM calcule et signale.

### C.6 Bilans annuels

**Pour qui** : consultants salariés et collaborateurs du CRM (pas les
freelances ni les portés).

**Modèle de bilan réglable** (*Administration › Modèle de bilan*,
`RH_ENTRETIENS`) : une liste de rubriques en **versions datées** (titre, aide,
obligatoire, **qui l'écrit** : le responsable ou le collaborateur). Version
initiale, celle de la demande :
1. Bilan de l'année — responsable ;
2. Objectifs de l'année suivante — responsable ;
3. Besoins de formation — responsable ;
4. Souhaits d'évolution — collaborateur ;
5. Commentaire du collaborateur — collaborateur.

Un bilan garde la version du modèle avec laquelle il a été ouvert. Tables
`modeles_bilan`, `rubriques_bilan`, `bilans_annuels` (personne, année,
responsable, version du modèle, état), `reponses_bilan` (bilan, rubrique,
texte, auteur).

**Validation par les deux parties** :
- le responsable rédige ses rubriques, puis **soumet** ;
- le collaborateur écrit les siennes, puis **valide** (date et auteur au
  journal) ;
- le responsable **valide** à son tour ; le bilan est alors **figé** ;
- toute modification après une validation l'**annule** (journalisé), pour
  qu'aucune validation ne porte sur un texte qu'elle n'a pas vu ;
- un bilan figé se **rouvre** avec un motif (comme le point hebdo,
  règle 36), ce qui efface les deux validations.

Un **consultant salarié n'a pas d'accès au CRM** : il ne peut ni écrire ses
rubriques ni valider. C'est la **question Q10**.

**Rappel affiché à l'écran**, en tête du formulaire et sous chaque zone de
texte : « Ne saisissez aucune information de santé, de vie privée, d'opinion,
d'appartenance syndicale ou de sanction disciplinaire. Ce bilan peut être lu
par le collaborateur et sa ligne hiérarchique. » Le texte vit dans
`referentiels.ts` (règle 14). Aucune détection automatique : elle ferait
croire à une protection qu'elle n'assure pas.

**Visibilité** (une fonction, `peutVoirLeBilan`, sur le modèle de
`peutVoirLeVariable`, règle 39) :
- **la personne elle-même** (Mon profil › Mes bilans) ;
- **sa ligne hiérarchique** : ses ascendants dans la pyramide (`ascendantsDe`),
  **jamais par la portée** — une portée « groupe » ouvrirait tout le monde, y
  compris un pair ;
- **qui porte `RH_ENTRETIENS`** ;
- **jamais un pair**, et ni « voir comme » ni un accès partagé n'y donnent
  accès au-delà de ce que voit l'observateur lui-même.

Consulter le bilan d'un autre écrit une ligne `CONSULTATION_BILAN` au journal,
**une par lecteur, personne et jour** (index unique partiel, comme
`CONSULTATION_VARIABLE`), visible dans *Traces d'accès*.

**Hors du catalogue d'API et de MCP** : formations, bilans et entretiens de
parcours ne sortent par aucune autre porte que l'écran.

**Formations** : table `formations` (intitulé, organisme, dates, durée, et
une case « obligatoire » — hygiène, sécurité, habilitation client — parce que
R11 ne compte que les formations **non** obligatoires), attestation par le
dépôt de documents. Visibilité : celle des bilans.

### C.7 RGPD : traitement T6 et durées de conservation

Nouveau traitement **T6 — Gestion des compétences et entretiens** au registre :

- **Finalité** : suivre les formations, les entretiens de parcours
  professionnel (obligation légale) et les bilans annuels.
- **Base légale** : obligation légale (6.1.c) pour l'entretien de parcours ;
  intérêt légitime (6.1.f) pour le bilan annuel et le suivi des formations.
- **Personnes** : consultants salariés, collaborateurs salariés.
- **Données** : dates, types, auteurs, textes des rubriques du bilan,
  documents signés. **Aucune donnée sensible au sens de l'article 9**, rappel
  affiché à l'écran.
- **Destinataires** : la personne, sa ligne hiérarchique, qui porte
  `RH_ENTRETIENS`.
- **Information** : à prévoir dans la note d'information des salariés
  **[À COMPLÉTER PAR LOUIS]**.

| Enregistrement | Durée proposée | Raison |
|---|---|---|
| Réclamations et actions | 5 ans après la clôture | Un cycle de certification (3 ans) et l'audit de renouvellement |
| Enquêtes de satisfaction | 5 ans après la réponse | Idem |
| Points de suivi — côté mission | 5 ans après la fin de la mission | Idem |
| Points de suivi — côté personne | Durée du contrat + 2 ans ; 2 ans après le dernier contact pour un freelance | Prescription des actions sur l'exécution du contrat (art. L1471-1) |
| Évaluations de prestataires | 5 ans après la dernière mission du prestataire | Preuve 8.4 sur un cycle |
| Bilans annuels | Durée du contrat + 2 ans | Prescription L1471-1 |
| Entretiens de parcours, états des lieux, formations | Durée du contrat + 6 ans | Preuve en cas de contestation de l'abondement CPF, dont le contrôle porte sur 8 ans d'historique |

À valider par le conseil RH ou le DPO. Comme partout, ces durées sont
**calculées et signalées**, l'anonymisation reste un geste humain
(`rgpd-candidats.ts` pour les consultants, `rgpd-utilisateurs.ts` pour les
collaborateurs), et elle vide les textes libres de ces tables.

---

## D. Questions à trancher avant de coder

Tranchées depuis la version 1 : Q2 (les deux populations, avec bilans
annuels — précision de Louis) et Q1 (saisie par l'ingénieur d'affaires,
lien public décidé à part).

- **Q3 — Projets au forfait ?** Si non, 8.3 s'exclut.
- **Q4 — Société de portage** : fiche à part pour l'évaluer, ou évaluation du
  consultant porté seulement ?
- **Q5 — Rythmes par défaut** : points de suivi (premier à un mois du D+, puis
  trimestriel), enquête périodique (semestrielle au-delà de six mois),
  réévaluation des prestataires (annuelle).
- **Q6 — Revue des exigences (8.2.3)** : le RT suffit-il ?
- **Q7 — Durées de conservation** du § C.7, avec le conseil RH.
- **Q8 — Deux comptes rendus pour un point avec le consultant** (côté mission
  et côté personne, § C.4) : d'accord ? C'est ce qui permet à l'historique
  « Suivi » de rester utile sans laisser fuir le client.
- **Q9 — Qui est le responsable d'un consultant salarié ?** Il n'est pas dans
  la pyramide, qui ne contient que des utilisateurs. Proposition : un champ
  **manager** sur la fiche consultant, proposé au D+ (le porteur de la
  mission), modifiable, journalisé ; sa ligne hiérarchique est celle de ce
  manager. C'est lui qui reçoit les alertes R9 et rédige le bilan.
- **Q10 — Comment un consultant salarié valide-t-il son bilan ?** Il n'a pas
  d'accès au CRM. (a) Le manager saisit les rubriques du consultant et
  enregistre « validé par le consultant le … » en **déposant le bilan signé**
  (obligatoire pour cette validation) ; (b) les consultants reçoivent un accès
  au CRM réduit à « Mon profil », s'ils ont un compte Microsoft VECTIO.
  *Ma recommandation* : (a) dans ce lot, (b) plus tard si les consultants ont
  des comptes Microsoft — un accès de plus est une habilitation à composer et
  une population de plus à protéger.
- **Q11 — Règles R1 à R12** (§ C.5) : à faire valider par le conseil RH,
  surtout la périodicité (48 mois selon la loi de 2025, ou 24 si un accord
  d'entreprise le prévoit).
