# Plan « Simplification » — Business first

> Audit du 07/12/2026 (session « Simplification »), recopié de la page
> https://claude.ai/artifact/Hpn1DXnJpKRKWhAgxAqj2p, avec les réponses de Louis
> du même jour. Ce document fait autorité sur le chantier tant qu'il dure ;
> les règles qu'il change sont reportées dans `AGENTS.md` et `docs/VISION.md`
> au fil des lots.

## Le principe

**Le CRM ne bloque jamais une action business.** Une étape sautée
s'enregistre seule (date du jour, « non renseigné ») ; ce qui manque devient
un rappel discret dans Ma journée (« À compléter ») ; seules la loi et une
vraie sécurité bloquent. La qualité des données s'obtient par la structure
(listes de choix, valeurs par défaut, pré-remplissage), pas par la contrainte.

**Rien n'est supprimé** : tout passe par un interrupteur (règle 40), éteint en
production jusqu'à la recette de Louis, rallumable. Aucun code, aucune table,
aucune donnée supprimés sans son accord écrit. Les analyses existantes restent
justes. « Je préfère simple et utilisé que complet et ignoré. »

## Le constat

Le CRM n'est pas une usine à gaz dans son code ; il l'est sur le chemin du BM.
Les règles de fond sont saines et restent. Ce qui coûte du temps, c'est
l'empilement à l'écran :

- un menu de 9 à 10 entrées pour un BM → **7** ;
- une Ma journée qui peut montrer 22 blocs → **3 alertes et 4 files** ;
- 7 onglets de tableau de bord, plus Objectifs, point hebdo, Challenge et
  Explorateur ;
- une quarantaine de « manques », dont **une vingtaine arrêtent la boucle sans
  raison légale** ; **12 blocages sont gardés** (loi ou vraie sécurité).

Le mécanisme « Débloquer en un clic » (règle 41) nomme déjà chaque blocage
par un CODE, dans un seul catalogue : faire d'un blocage un rappel revient à
le marquer, derrière un interrupteur. Rien à arracher.

## La boucle du BM, et où elle s'arrête aujourd'hui

| Étape | Arrêts gardés (loi ou sécurité) | Arrêts qui deviennent un rappel ou un défaut |
|---|---|---|
| Ma journée | — | 22 blocs possibles, sans ordre de priorité |
| Appeler | Opposition au démarchage ; contact réservé par un collègue | — (mode appel : 2–3 clics) |
| Noter | — | — (résultat d'appel en un geste) |
| RDV | — | Conclure exige compte rendu + prochaine action + date |
| Besoin | Compte exigé ; doublon de compte / contact | — |
| Positionner | CV exigé (déposé sur place) | R+ : TJM vendu et date de démarrage exigés |
| Propal / RH+ / D+ | Contrat (D+), URSSAF, titre de séjour | EC1 : 8 champs ; Propal : « go » EC1, statut, montant ; D+ : SIRET, ordre de mission, EC1 freelance |

## 1 · Inventaire et classement

### Le menu (vu par un Business Manager)

| Entrée | Sert à | Décision aidée | Doublon | Classement |
|---|---|---|---|---|
| Tableau de bord (s'ouvre sur Ma journée) | Accueil + 6 onglets | Quoi faire / où j'en suis | Ma journée cachée dans un onglet | SCINDER : Ma journée devient l'accueil ; le tableau de bord, une page |
| Mode appel | Appeler la sélection | Qui appeler | — | GARDER, renommé « Appeler » |
| Base de prospection | Filtrer la base | — | Mode appel porte les mêmes critères | MASQUER (`MODE_APPEL_SEUL`) |
| Besoins & RT | Pipeline business | Quel besoin staffer, quel RT closer | Files de Ma journée | GARDER |
| Comptes & contacts | Cartographie | Qui manque sur le compte | — | GARDER |
| Candidats | Vivier, pipeline | Qui proposer | — | GARDER |
| Objectifs | Fixer et suivre | Suis-je dans les clous | Jauges de l'onglet Activité | FUSIONNER dans le tableau de bord (la saisie reste pour qui fixe) |
| Challenge | Animation | — | Bandeau challenge | FUSIONNER : bandeau dans Ma journée ; entrée retirée |
| Missions | Missions en cours | Fin qui approche, renouvellement | Consultants | FUSIONNER « Missions » avec un onglet Consultants |
| Consultants | Occupation, intercontrat | Qui est libre | Missions | FUSIONNER |
| Moulinette TJM | Calcul de TJM | Quel TJM proposer | Bulle d'actions et ⌘K | MASQUER du menu, reste dans la bulle |
| Finance, Explorateur | Founders | Pilotage financier | L'un dans l'autre | FUSIONNER : Explorateur en onglet de Finance |
| Administration | 27 tuiles, Founders | Réglages | — | GARDER, invisible d'un BM |

### Les onglets du tableau de bord

| Onglet | Contenu | Décision aidée | Classement |
|---|---|---|---|
| Ma journée | Jusqu'à 22 blocs | Quoi faire maintenant | GARDER : devient l'accueil, resserrée |
| Activité & objectifs | Grille semaines × indicateurs, jauge, export, challenge | Rythme du mois | FUSIONNER : base du tableau de bord unique ; la grille derrière « Détail » |
| Business | En cours, à démarrer, intercontrat, besoins actifs, relance RDV, tâches | Charge de l'équipe | FUSIONNER : 4 chiffres dans le tableau de bord manager |
| Recrutement | 4 indicateurs, relances, besoins sans candidat, dispos à 30 j, titres de séjour | Qui sourcer | FUSIONNER : titres de séjour → alerte ; le reste dans le tableau de bord |
| Finance | Prévisionnel | — | MASQUER (fait par `ESPACE_FINANCE`) |
| Mon variable | Primes, règles | Motivation, contrôle | GARDER |
| Qualité | Indicateurs ISO | Revue de direction | GARDER, COSMIC FOUNDER seul |

### Les blocs de Ma journée

| Bloc | Pour qui | Classement |
|---|---|---|
| Ma prospection du jour | BM | GARDER, file n° 1 |
| RT à closer · Besoins à staffer · RDV à préparer | BM | GARDER, files 2 à 4 |
| Relance du lendemain (RDV à conclure) | Auteur du RDV | GARDER, dans la file « RDV » |
| Info RGPD en retard · actions documents · titres de séjour | BM | ALERTE priorité 1 (la loi) |
| Accords de démarrage · point hebdo à valider | n+1 | ALERTE priorité 2 (décision attendue de moi) |
| Clients sans nouvelles 30 j · fin de mission · vente croisée | BM | ALERTE priorité 3 (argent en jeu) |
| Mon point hebdo à remplir | Tous | MASQUER : il se remplit seul (S5) |
| Objectifs du mois | Tous | FUSIONNER : une ligne sous la file d'appels |
| Charge (jauge) · Agenda à 3 semaines | Tous | MASQUER |
| Comptes à travailler | BM | FUSIONNER dans l'ordre de la file d'appels |
| D+ de la semaine · candidats démarrés par un autre | Tous | MASQUER (l'annonce plein écran le dit) |
| Suivi des missions · bilans RH · registre qualité · plafond IA | Founders / RH | ALERTE chez eux seuls, dans le même plafond de 3 |

### Hors menu

| Page | Constat | Classement |
|---|---|---|
| Mes échanges · Réunions | `Mail.Read` et les transcriptions ne sont pas demandés en production : pages vides en ligne | MASQUER tant que Graph est fermé (**décidé**) |
| À faire (`/taches`) | Ce que Ma journée devrait déjà dire | FUSIONNER : lien « toutes mes tâches » depuis Ma journée |
| Point hebdo, sourcing éclair, listes, Mes RT, pipeline, import, demandes d'accès, Mon profil, Signaler | Utiles, déjà hors menu | GARDER |

**SUPPRIMER : rien.** Candidats à une suppression après le bilan S7, avec
l'accord écrit de Louis : l'écran Base de prospection, l'ancien onglet
Finance, les blocs masqués de Ma journée.

## 2 · Les blocages, et la décision pour chacun

Codes du catalogue `CATALOGUE_MANQUES` (`src/lib/manques.ts`).
**Décisions de Louis du 07/12/2026 en gras.**

| Parcours | Exigé aujourd'hui | Décision |
|---|---|---|
| → EC1 | CV en pièce jointe | RAPPEL (exigé au positionnement) |
| → EC1 | Disponibilité · statut recherché · prétention · leviers · localisation | RAPPEL |
| → EC1 | Autorisation de travail (et fin du titre) | **RAPPEL avant ; BLOQUANT au RH+ et au D+** (C. trav. L5221-8) |
| → EC2, EC3 | « Go » de l'EC précédent | SAUT AUTO (S4) : EC sauté enregistré « non renseigné » |
| → Propal | « Go » du dernier EC (EC1 au moins) | SAUT AUTO (S4). Un « no go » saisi reste un refus |
| → Propal | Statut proposé · montant proposé | DÉFAUT (statut recherché) + RAPPEL (montant) |
| → RH+ | Contrat signé déposé | **RAPPEL au RH+ ; BLOQUANT au D+** |
| → RH+ | Copie du titre de séjour | **GARDÉ** |
| Positionner | CV ; besoin actif ; positionnement non archivé | GARDÉ |
| R+ | TJM vendu · démarrage prévu | DÉFAUT (tarif du besoin, disponibilité) + RAPPEL |
| RDV réalisé | Compte rendu · prochaine action · date | DÉFAUT (« Relancer », J+7 ouvré) ; compte rendu en RAPPEL |
| D+ | Candidat « en process » | AUTO : le D+ le remet en process ; un « no go » reste un refus |
| D+ | SIRET du client | **RAPPEL (Annuaire en un clic)** |
| D+ | Ordre de mission déposé | **RAPPEL, qui reste dans Ma journée jusqu'au dépôt** |
| D+ freelance | EC1 « go » (décision ISO du 26/11) | **RAPPEL** |
| D+ | Entretiens menés (avant EC1) | SAUT AUTO (S4) |
| D+ | Contrat signé · vigilance URSSAF · titre de séjour | **GARDÉ** (L8222-1, L5221-8) |
| D+ | Accord du n+1 si le consultant est engagé ailleurs | **GARDÉ, en un clic** |
| Point hebdo | Au moins une zone de texte pour envoyer | SUPPRIMÉ (S5) : envoi sans texte |
| Création | Nom du compte ; prénom et nom du contact ; compte d'un besoin | GARDÉ |
| Création | Doublons ; opposition | GARDÉ |
| Clôtures | Motif d'un besoin perdu, d'une fin de mission, d'un no go | GARDÉ, en un clic (règle 62) |
| Fiches | Archivée ou anonymisée = lecture seule | GARDÉ |
| Administration | Poste occupé, habilitation portée, dernier fondateur… | GARDÉ |

### Les exceptions qui restent bloquantes

1. Opposition au démarchage — RGPD art. 21, CPCE L34-5.
2. Doublons de compte (clé, SIREN), de contact (email, LinkedIn), de candidat.
3. Contact réservé par un collègue (anti-double appel) — il sort du mode
   appel, il ne bloque aucune fiche.
4. Vigilance URSSAF au D+ d'un freelance ou porté — C. trav. L8222-1.
5. Contrat signé avant le D+.
6. Autorisation de travail et copie du titre de séjour au RH+ et au D+ —
   L5221-8.
7. Motif de recours d'un CDD — L1242-12.
8. Motifs RGPD : prolonger une conservation, créer un homonyme d'une personne
   opposée.
9. Fiche archivée ou anonymisée en lecture seule.
10. CV pour positionner — le geste est d'envoyer un CV.
11. Un « no go » saisi reste un refus.
12. Les droits et le périmètre (règles 15, 17, 32).
13. L'accord du n+1 quand le consultant est déjà engagé ailleurs, en un clic.

## 3 · Les cibles

**Menu d'un BM (7 entrées)** : Ma journée (accueil), Appeler, Comptes,
Besoins, Candidats, Missions (+ consultants), Tableau de bord. Les Founders
ajoutent Finance (avec l'Explorateur) et Administration. Le reste : bulle
d'actions et ⌘K.

**Ma journée** : au plus 3 alertes, rangées par une fonction pure (la loi →
une décision attendue de moi → l'argent en jeu), puis « + N autres » ; 4 files
(Appeler, RDV à conclure ou préparer, RT à closer, Besoins à staffer) ; une
section repliée « À compléter » qui liste les rappels.

**Le tableau de bord, un par profil** (lu par les permissions, jamais le nom
d'une habilitation) :
- BM : 7 chiffres du mois face à l'objectif — P+, RDV, besoins, CV envoyés,
  RT, R+, D+ — et « reste à faire » ; la grille par semaine derrière « Détail » ;
- Manager : les mêmes pour l'équipe, une ligne par personne, plus en cours /
  à démarrer / intercontrat / besoins actifs ;
- Founders : celui du manager + l'espace Finance.

**Le point hebdo** se remplit seul (chiffres de la grille et faits marquants,
déjà calculés) ; le BM relit et commente s'il veut ; l'envoi ne demande plus
de texte ; plus de rappel « à remplir » ; le n+1 garde sa validation.

## 4 · Parcours, avant et après (estimés à la lecture ; S0 chronomètre)

| Parcours | Avant | Après | Ce qui change |
|---|---|---|---|
| Créer un prospect (compte + contact) | 2 formulaires, ≈ 10 clics | 1, ≈ 5 | « Nouveau contact » crée le compte dans le même geste |
| Noter un appel | 1, 2–3 | 1, 2–3 | Rien |
| Conclure un RDV | 1 fenêtre, 3 champs exigés | 1–2 clics | « Réalisé » ; action et date par défaut |
| Créer un besoin | ≈ 5 + texte | ≈ 4 | Compte pré-rempli |
| Positionner un candidat | 2–5 | 2–5 | R+ ensuite sans saisie obligatoire |
| Candidat d'EC1 à RH+ | 4 fenêtres, ≈ 20–25 | 1 fenêtre, ≈ 4 | Étapes sautées enregistrées seules |
| Faire un D+ | jusqu'à 7 pièces ou champs, ≈ 8–15 | ≈ 3–5 | SIRET et ordre de mission en rappel |

## 5 · Ce que l'analyse perdrait, et la compensation

| Simplification | Perte possible | Compensation |
|---|---|---|
| Étapes sautées enregistrées seules | Entonnoir gonflé ; délais faux | Origine « sauté » : l'entonnoir dit « dont N sautés », délais et taux de go ne comptent que les étapes réelles |
| Champs de l'EC1 en rappel | Vivier moins complet | Pré-remplissage par le CV ; rappel dans « À compléter » |
| Compte rendu de RDV facultatif | Mémoire qualitative | Prochaine action et date par défaut ; compte rendu en rappel |
| TJM vendu pré-rempli au R+ | CA prévisionnel faux si personne ne corrige | Pré-rempli à l'écran, donc vu et confirmé par qui clique ; vide = rappel, et le prévisionnel le compte à part |
| SIRET après le D+ | Rapprochement par SIREN retardé | L'Annuaire le propose ; rappel jusqu'à la saisie |
| Ordre de mission, EC1 freelance en rappel | Preuves ISO 9001 manquantes | Rappel dans Ma journée jusqu'au dépôt ; le dossier ISO compte les manquants |
| Point hebdo sans texte | Moins de commentaires | Chiffres et faits identiques ; le n+1 commente à la validation |
| 3 alertes maximum | Risque d'oubli | Ordre calculé (fonction pure, testée) ; « + N autres » toujours affiché |
| Menu court, onglets masqués | Aucune | Pages toujours là par ⌘K ; rallumables |

## 6 · Le plan, en lots courts

Chaque lot : une branche, un interrupteur éteint en production (règle 40), la
suite complète et `test:ecrans` au vert, un contrôle à l'écran dans le
navigateur, `AGENTS.md` / `VISION.md` mis à jour là où une règle change, puis
fusion et push. Ordre décidé par Louis : les blocages d'abord, puis menu et
Ma journée, puis la suite.

| Lot | Interrupteur | Contenu | État |
|---|---|---|---|
| S3 | `RAPPELS_PLUTOT_QUE_BLOCAGES` | Un manque non bloquant laisse passer l'action et devient une ligne de « À compléter », calculée à l'affichage (règle 20, aucune table). Valeurs par défaut du RDV, de la Propal et du R+. Autorisation de travail bloquante au RH+ et au D+ | livré (07/12/2026), règle 63 d'`AGENTS.md` |
| S1 | `MENU_COURT` | Ma journée en entrée et accueil ; Missions + Consultants ; Objectifs et Challenge dans le tableau de bord ; Explorateur dans Finance ; Moulinette hors menu ; Mes échanges et Réunions masqués tant que Graph est fermé | livré (07/12/2026) ; **le menu est remplacé le 08/12/2026** par celui que Louis a fixé (règle 34 d'`AGENTS.md`) — le reste de S1 demeure |
| S2 | `JOURNEE_ESSENTIELLE` | Ordre des alertes en fonction pure, 3 visibles et « + N », 4 files ; blocs du tableau masqués | livré (07/12/2026), règle 63 d'`AGENTS.md` |
| S4 | `PARCOURS_EXPRESS` | « Passer en Propal / RH+ » depuis toute étape ; étapes sautées enregistrées avec l'origine « sauté » ; entonnoir et délais qui les distinguent | livré (07/12/2026), règle 63 d'`AGENTS.md` : le saut se journalise (`etapesSautees`), aucun entretien fictif n'est écrit |
| S5 | `POINT_HEBDO_AUTO` | Envoi sans texte, « Envoyer » en un clic depuis Ma journée, validation du n+1 inchangée ; envoi AUTOMATIQUE à l'échéance, « envoyé automatiquement, non relu » pour le n+1, commentaire possible jusqu'à la validation (décision de Louis du 07/12/2026) | livré (07/12/2026), règle 63 d'`AGENTS.md` |
| S6 | `TABLEAU_DE_BORD_UNIQUE` | BM, manager, Founders, lus par les permissions ; anciens onglets masqués, rallumables | livré (07/12/2026), règle 63 d'`AGENTS.md`. sept jauges : P+, RDV, Besoins → CV envoyés (Shooté) → RT → R+ → D+ ; « CV envoyés » redevient un indicateur d'objectif (décision de Louis du 07/12/2026) ; l'onglet s'appelle « Tableau de bord » |
| S0 | — | Chronométrer les parcours en recette avec Louis (à la fin) | à faire |
| S7 | — | Bilan après deux semaines : taux de complétude, rappels jamais traités, pages rouvertes par ⌘K ; suppressions proposées pour accord écrit | à faire |

## 7 · Audit « moins de clics, tout implicite » (10/12/2026)

Demande de Louis du 10/12/2026 : pour chaque action COURANTE qui demande trop
de clics, l'écran, le nombre de clics aujourd'hui, la version simplifiée et le
nombre visé, le risque. **Document seul : rien de ce tableau n'est codé**, sauf
la ligne 0, livrée le même jour.

Méthode. Les clics sont comptés À LA LECTURE DU CODE, sur le chemin le plus
court qui existe aujourd'hui, saisie au clavier non comptée (« Entrée » non
plus) ; un aller-retour de page compte un clic. La fréquence est une
estimation par Business Manager et par semaine, à corriger par le
chronométrage S0. **Gain = fréquence × clics économisés**, et le tableau est
rangé par gain décroissant.

Trois règles valent pour toute ligne retenue, et ne se rediscutent pas ligne
par ligne :
- **l'écriture passe par le service ordinaire**, qui revérifie le droit sur la
  fiche, le périmètre et « voir comme » (règle 15), et journalise (règle 9) ;
  l'écran n'ouvre une case que si le service l'accepterait ;
- **le nom de la ligne reste un lien vers la fiche** : on n'édite que la case
  cliquée ;
- **un champ réservé reste réservé** : prétention, salaire, TJM d'achat, coût
  (règles 19 et 55) ne s'ouvrent sur place que pour qui les voit déjà.

### Ligne 0 — livrée le 10/12/2026

| Écran · action | Aujourd'hui | Livré | Clics |
|---|---|---|---|
| Comptes & contacts et une liste de prospection : renseigner téléphone, mobile, email, poste, information | ouvrir la fiche → Modifier → champ → Enregistrer → revenir : 5 clics, deux pages, la place perdue dans la liste | la case s'ouvre sur place (`CelluleSurPlace`, `modifierChampContact`) ; Entrée enregistre, Échap annule | 5 → 1 |

### Lignes 1 à 10 — livrées le 10/12/2026 (lot « Moins de clics »)

Décision de Louis du 10/12/2026 : coder tout le classement, dans l'ordre du
gain. Chaque geste repasse par un service qui revérifie tout (règle 15) ;
`fichesModifiables` (`services/perimetre.ts`) donne à l'écran la MÊME
décision que le service — contacts libres compris, rien en « voir comme ».

| # | Livré | Où |
|---|---|---|
| 1 | Cases à cocher + « Ajouter à une liste » ; le compte rendu NOMME chaque écarté (opposé, client, suivi par un collègue) | `ajouterContactsAListe`, `selection-contacts.tsx` |
| 2 | Carte d'appel : poste, mobile, fixe, email sur place | `modifierChampContact`, `prospection/appel/page.tsx` |
| 3 | « Relancer » : J+7 ouvrés, 9 h, sur la ligne et en tête de fiche ; une relance ouverte n'est pas doublée (« Déjà prévue le … ») | `relancerContact` (`taches.ts`), `BoutonRelancer` |
| 4 | Fiche contact : LinkedIn (`verifierLinkedinLibre`), département, séniorité | `CHAMPS_CONTACT_SUR_PLACE` |
| 5 | Fiche candidat : poste, disponibilité, localisation, prétention (euros → centimes ; refusée à qui ne la voit pas, règle 55) | `modifierChampCandidat` |
| 6 | Liste des candidats : « Noter » (appel ou SMS, Entrée) | `noterEchangeSourcing`, `noter-echange.tsx` |
| 7 | « Interlocuteur chez … » sur la carte d'appel (un 06/07 va en mobile) | `creerInterlocuteur` → `creerContact` |
| 8 | Liste des candidats : statut (sans « Consultant », posé au RH+) et disponibilité dans la case | `changerStatutCandidat`, `modifierChampCandidat` |
| 9 | Fiche besoin : TJM bas / haut, démarrage, durée, compétences ; un besoin clos reste en lecture seule ; jamais le statut | `modifierChampBesoin` |
| 10 | Liste des comptes : statut, type, secteur | `modifierChampCompte` |

**Non fait, à décider** : « nombre de postes » (ligne 9) n'existe pas dans
le CRM — aucun champ ne le porte ; le créer est une migration (additive) à
décider. Mobilité et télétravail du candidat restent au formulaire.

### Lignes 11 à 15 — livrées le 10/12/2026 (lot « Moins de clics 2 »)

| # | Livré | Où |
|---|---|---|
| 11 | « Reconduire le mois précédent » (vue Mois, mois à venir) : chaque objectif mensuel de la personne que l'on peut fixer est recopié ; un mois déjà fixé — même vidé — n'est pas remplacé ; jamais un mois passé | `reconduireObjectifsMoisPrecedent` (`objectifs.ts`), API `reconduire_objectifs_mois_precedent` |
| 12 | Fiche mission : démarrage prévu (avant le D+), démarrage réel (après), fin prévue, lieu, TÉLÉTRAVAIL (nouvelle colonne, migration additive `mission_teletravail`) ; repasse par `modifierMission` (alertes de fin resynchronisées) ; mission terminée ou annulée en lecture seule | `modifierChampMission`, `CHAMPS_MISSION_SUR_PLACE` |
| 13 | Liste de prospection : cocher, « Retirer de la liste », « Déplacer vers… » ; un contact qui ne peut pas entrer dans la liste visée RESTE et est nommé ; journal « Listes » avant / après | `sortirContactsDeListe` (`listes.ts`), `BarreSelectionDansListe` |
| 14 | « Inviter comme… » sur la ligne d'un collègue actif : prénom, nom, adresse, habilitation (la sienne par défaut) ; responsable, agence, sociétés recopiés ; `inviterUtilisateur` décide de tout (attribution, Admin CRM, permissions réservées) | `inviterCommeCollegue` (`utilisateurs.ts`), `inviter-comme.tsx` |
| 15 | Consultants : « Pièce » sur la ligne, type puis fichier, envoyé dès le choix par le dépôt ordinaire (pièces RH exclues) | `deposerDocument`, `consultants/deposer-piece.tsx` |

**Écarts voulus** : le STATUT et le CONSULTANT d'une mission ne s'ouvrent
pas sur place — le statut change par ses gestes (D+, annulation, fin, avec
leurs motifs), et une mission naît d'un positionnement (règle 18) : changer
de consultant fausserait l'entonnoir. Occupation, TJM, coût et HNO restent
au formulaire (Founders pour les deux derniers). La case « Pièce » ne
s'offre que sur un consultant que l'on peut MODIFIER (`fichesModifiables`),
plus strict que la fiche, où tout lecteur peut joindre une pièce.

### Le classement

| # | Écran · action | Aujourd'hui (clics) | Proposé | Visé | Fréq./sem. | Gain | Risque, droit à respecter |
|---|---|---|---|---|---|---|---|
| 1 | **Comptes & contacts · mettre des contacts dans une liste** | 4 par contact — ouvrir la fiche, cocher la liste dans « Listes », revenir, retrouver sa place ; 20 contacts ≈ 80 | cases à cocher sur la liste des contacts (comme les comptes, `selection.tsx`) + « Ajouter à une liste » ; ou « Créer une liste avec ces N contacts » depuis les filtres | 3 pour toute la sélection | 2 listes × 20 | **≈ 150** (soit ≈ 75 par liste) | `basculerContactDansListe` refuse déjà un opposé (règle 4) : le compte rendu doit NOMMER les écartés, jamais en silence (règle 26). Rien de plus que le périmètre |
| 2 | **Mode appel · corriger le contact appelé** (le standard donne le bon email, le poste a changé, nouveau mobile) | 5 — ouvrir la fiche, Modifier, champ, Enregistrer, revenir au mode appel (la session reprend, la carte non) | les mêmes cases sur place sur la carte d'appel, par `modifierChampContact` ; le numéro corrigé devient aussitôt le numéro appelé | 1 | 30 | **120** | aucun nouveau : même service que la ligne 0. La réservation (règle 54) se calcule par numéro : un numéro changé peut libérer ou bloquer la fiche — le dire sur la carte |
| 3 | **Comptes & contacts / fiche contact · poser une relance** | 5–6 — fiche, « Nouvelle tâche », type, date, Enregistrer | bouton « Relancer » sur la ligne et en tête de fiche : J+7 ouvrés à 9 h par défaut (`echeanceParDefaut`, déjà écrit pour le RDV), date modifiable sur place | 1 | 15 | **≈ 70** | une relance est une TÂCHE (règle 20 : écrite par un geste humain, donc permise). Ne pas en poser une seconde si une relance ouverte existe : la proposer en modification |
| 4 | **Fiche contact · modifier un champ** (poste, téléphone, email, LinkedIn, département, séniorité, manager) | 4 — Modifier, page du formulaire, champ, Enregistrer (+ retour) | `ChampSurPlace` sur la fiche, comme la vue d'ensemble d'un compte (lot E) ; un service à champ unique (celui de la ligne 0, élargi à LinkedIn, département, séniorité) | 1 | 15 | **45** | LinkedIn : `verifierLinkedinLibre` (même profil = refus nommé) ; le manager : pas de cycle (`verifierReferencesActives`). L'opposition (optOut) RESTE au formulaire : geste RGPD, pas une case |
| 5 | **Fiche candidat · modifier poste, disponibilité, localisation, mobilité, télétravail, prétention** | 4 — Modifier, formulaire long, champ, Enregistrer | `ChampSurPlace` dans les cartes de la fiche ; la prétention seulement pour qui la voit (`remunerationRecrutementVisible`), par `ChampSalaire` (règle 27) | 1 | 15 | **45** | la disponibilité change « X profils correspondent » (règle 59) : le recalcul est à l'affichage, rien à faire. Un champ masqué n'est jamais effacé (`modifierCandidat` garde une prétention masquée, règle 55) |
| 6 | **Candidats (liste) · noter un échange** (InMail, appel, relance) | 5 — ouvrir la fiche, « Noter », type, compte rendu, Enregistrer | bouton « Noter » sur la ligne : type par défaut « Appel », résultat en un clic, note facultative (comme la carte d'appel, règle 63) | 2 | 15 | **45** | l'échange met à jour « dernier contact » (conservation RGPD, règle 16) : c'est le service ordinaire qui le fait |
| 7 | **Mode appel · « On me passe quelqu'un d'autre »** (nouvel interlocuteur dans la même société) | 7–8 — quitter le mode appel, Nouveau contact, compte à chercher, prénom, nom, téléphone, Enregistrer, revenir | « + Interlocuteur » sur la carte : compte pré-rempli, prénom / nom / poste / numéro, l'appel en cours consigné sur lui | 2 | 8 | **≈ 45** | même porte que « Nouveau contact » (`preparerCreationContact`) : opposition par empreinte (règle 4), email et numéro dédoublonnés ; le porteur n'est pas changé sur un compte libre (règle 17) |
| 8 | **Candidats (liste) · changer le statut ou la disponibilité** | 4 — ouvrir la fiche, sélecteur, choix, revenir | `SelecteurRapide` dans la colonne Statut ; disponibilité en `CelluleSurPlace` (date) | 1–2 | 10 | **25** | statut « en mission » ne se pose pas à la main (calculé, règle 45) : la liste ne propose que les statuts saisissables |
| 9 | **Fiche besoin · corriger TJM haut/bas, démarrage, nombre de postes, compétences** | 4 — Modifier, formulaire, champ, Enregistrer | `ChampSurPlace` sur la fiche ; compétences en étiquettes ajoutées / retirées sur place | 1 | 5 | **15** | le statut d'un besoin se CALCULE (règle 33) : il ne s'ouvre jamais sur place. Une fiche close reste en lecture seule ; l'empreinte du besoin change → « Chercher avec Claude » se rouvre (règle 59), c'est voulu |
| 10 | **Comptes (liste) · statut, type, secteur d'un compte** | 3 — ouvrir la fiche, crayon de la vue d'ensemble, choix | les mêmes `ChampSurPlace` (déjà écrits, `modifierChampCompte`) dans les colonnes de la liste | 1 | 5 | **10** | « client » se décide par l'ouverture (règle 29) : statut « Client » manuel reste permis tel qu'aujourd'hui ; le type ESN concurrente sort la fiche du mode appel (règle 21) — l'écran le dit |
| 11 | **Objectifs · fixer le mois de chaque N-1** | 7 cases par personne et par mois (une par étape), × N personnes | « Recopier le mois précédent pour toute l'équipe » (1 clic, puis ajuster) ; les étapes du milieu restent PROPOSÉES par les taux (règle 33) | 1 + retouches | ≈ 2 (mensuel, managers) × 20 | **≈ 10** | jamais un mois passé (règle 38) ; seulement ses N-1 directs (`refusFixation`) ; journal par case comme aujourd'hui |
| 12 | **Fiche mission · corriger fin prévue, occupation, lieu** | 4 — formulaire de modification, champ, Enregistrer | `ChampSurPlace` (porteur et sa ligne, `modifierMission`) | 1 | 2 | **6** | une fin qui bouge resynchronise les alertes 90/60/30 (`synchroniserAlertesDeFin`, règle 20) : passer par le service, jamais une écriture à côté. TJM vendu : droit à part (règle 45) |
| 13 | **Liste de prospection · retirer plusieurs contacts / les déplacer vers une autre liste** | 2 par contact | cases à cocher + « Retirer » / « Déplacer vers… » | 3 pour la sélection | 1 × 10 | **≈ 15** | même réserve qu'en 2 : un opposé ne se déplace pas ; retirer d'une liste envoyée à Flunter le retire de la campagne au prochain envoi (comportement actuel) |
| 14 | **Administration › Utilisateurs · inviter quelqu'un** | 8–10 — adresse, nom, habilitation, responsable, agence, sociétés, Enregistrer | « Inviter comme… » un collègue : habilitation, responsable, agence et sociétés recopiés, seuls l'adresse et le nom à taper | 3 | 0,25 | **≈ 2** | `refusDAttribution` et les permissions réservées (règle 61) s'appliquent à la copie comme à une saisie ; Admin CRM : compte créateur seul |
| 15 | **Consultants (liste) · ouvrir un dossier de compétences / déposer une pièce** | 3 — fiche, carte, dépôt | dépôt par glisser sur la ligne (`ZoneDepot`, règle 37) | 1 | 2 | **4** | le dépôt suit la fiche (`voitLeDocument`, règle 51) ; en production, SharePoint d'abord (règle 13) |

### Ce que l'audit ne propose PAS, et pourquoi

- **L'opposition au démarchage sur place** : c'est un geste RGPD daté
  (`optOutLe`), qui doit rester un choix conscient sur la fiche.
- **Le porteur d'un compte ou d'un contact dans une case** : attribuer est
  réservé aux Founders (règle 29), et une case qui ne s'ouvre que pour eux
  trompe tous les autres. « Attribuer » en masse existe déjà sur Comptes.
- **Le statut d'un besoin, la situation d'un consultant, « client »** : ils
  se calculent (règles 29, 33, 45). Une case les ferait croire modifiables.
- **Les montants des missions dans les listes** : aucun chiffre financier dans
  l'onglet Missions (règle 55).
