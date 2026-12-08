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
