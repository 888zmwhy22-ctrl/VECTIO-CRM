# Lot « Aide à l'appel » — inventaire, plan et maquette

> **Validé par Louis et livré le 02/12/2026** (règle 46 d'AGENTS). Ce
> document garde l'inventaire et la maquette d'origine ; les décisions sont
> en fin de document.

## 1. Inventaire : ce qui existe déjà

| Besoin du panneau | Ce que le CRM a aujourd'hui | Où |
|---|---|---|
| Une accroche | `suggererAccroche` : une phrase, par ordre de force (consultant chez eux › collègue rencontré depuis moins de 90 jours › note du contact › question générique). Sans IA, pure, testée | `src/lib/accroche.ts`, carte « Accroche suggérée » de `contexte-prospect.tsx`, alimentée par `lireProspect` (`services/prospection.ts`) |
| Le contexte du prospect | `lireProspect` rend déjà : compte (secteur, ville, client depuis, suivi par), missions en cours chez le compte, collègues du contact (avec leur état, « opposé au démarchage » compris), et le nombre de collègues hors périmètre | `services/prospection.ts` |
| Le mode appel | Une carte par contact, la session se lit dans l'adresse | `src/app/prospection/appel/page.tsx`, `carte-appel.tsx` |
| Le groupe d'un compte | `compteParentId` (filiale → maison-mère) | `schema.prisma` |
| Ceux qui ont travaillé chez le compte | La cartographie : expériences des candidats et missions, en respectant le vivier et les missions visibles, le reste COMPTÉ | `lireCartographie` (`services/intelligence-compte.ts`) |
| Les signaux datés | Tâches `sourceExterne: "RADAR"` (radar de prospection) rattachées au compte | `taches` |
| L'opposition au démarchage | Sur le contact (`optOut`) et par empreinte (`oppositions_demarchage`) ; affichée sur la fiche, PAS en tête du mode appel | règle 4 |

**Ce qui manque :**

1. **Aucun code NAF** : le secteur est un texte libre (`Compte.secteur`).
   Un « même secteur » ne peut se faire que par la clé normalisée de ce
   texte (`cleEntreprise`-like : accents, casse, pluriel).
2. **Aucune case « référence citable »** sur un compte.
3. **Aucune fonction « comptes du même secteur »**.
4. **Aucun modèle d'accroche réglable** : les trois phrases de
   `suggererAccroche` sont dans le code.
5. L'opposition n'est **pas en tête** du mode appel.

## 2. Plan

Interrupteur `AIDE_APPEL` (allumé en recette, éteint en production). Lecture
seule. Aucune IA, aucun appel réseau — le test « ni IA ni réseau » de la
règle 23 s'étend au nouveau service.

### Étape 1 — Données (migration additive)

- `Compte.referenceCitable` (booléen, défaut faux) + `referenceCitableLe`,
  `referenceCitableParId`. Se coche sur la fiche compte, permission dédiée
  `DECLARER_REFERENCE_CITABLE` (proposée aux Founders et Directeurs) ;
  journalisée (`CHAMPS_SUIVIS`). Un compte décoché cesse d'être cité
  immédiatement.
- Table `modeles_accroche` : rubrique (`REFERENCE`, `HISTORIQUE`,
  `PERSONNE`, `SIGNAL`, `GENERIQUE`), texte à trous (`{secteur}`,
  `{compte}`, `{prenom}`, `{date}`…), ordre, archivage. Journalisée. Écran
  Administration › Aide à l'appel (permission `GERER_MODELES_ACCROCHE`).
  La migration pose les phrases actuelles de `suggererAccroche` : rien ne
  change à l'écran tant qu'on n'y touche pas.

### Étape 2 — Le service `lireAideAppel(contactId, contexte)`

Un seul service, qui RAPPELLE ce qui existe (règle 21) :

1. **Opposition** — en premier, toujours : le contact (`optOut` ou
   empreinte) ET ses collègues opposés, comptés hors périmètre (règle 17,
   comme `contactsOpposes`).
2. **Référence du secteur** — comptes CLIENTS (`compteEstClient`) dont la
   clé de secteur est celle du prospect, hors du compte et de son groupe.
   Nommé seulement si `referenceCitable` ; sinon « un acteur de votre
   secteur ». Jamais un consultant, jamais un chiffre.
3. **Historique** — sur le compte ET son groupe (maison-mère, filiales) :
   ouverture, dernières missions visibles (poste, période — pas de TJM),
   derniers rendez-vous. Ce qui est hors périmètre est COMPTÉ.
4. **Personnes** — contacts rencontrés (RDV réalisés) ; candidats et
   consultants qui y ont travaillé, par `lireCartographie` : prénom seulement
   pour qui peut ouvrir la fiche, sinon un nombre.
5. **Signaux** — tâches RADAR du compte et du groupe, datées, les 90
   derniers jours.
6. **Accroches** — deux ou trois phrases composées des modèles, chacune
   avec son APPUI (« sur la référence du secteur », « sur la mission de
   Julien »), et seulement si l'appui existe.

Une rubrique vide n'est pas rendue. Fonctions pures pour le choix et la
composition (`src/lib/aide-appel.ts`), testées sans base.

### Étape 3 — L'écran

Panneau « Pour accrocher » à droite de la carte d'appel, remplaçant la
carte « Accroche suggérée ». Repliable par rubrique ; rien n'est cliquable
qui écrirait.

### Étape 4 — Tests

- Pures : choix des références (citable / anonyme), composition des
  modèles, rubrique vide absente.
- Service : périmètre (mission hors périmètre comptée, jamais nommée),
  vivier (candidat invisible → nombre), opposition en tête même hors
  périmètre, référence non citable anonyme, aucun TJM ni marge dans la
  réponse.
- `test:ecrans` : un contrôle « le mode appel ne nomme pas un compte non
  citable ».

### Étape 5 — Documentation

AGENTS (nouvelle règle : « L'aide à l'appel ne dit rien que l'écran
d'origine ne dirait »), VISION, DECISIONS § 6, plan du site (aucune entrée
de menu : panneau du mode appel + écran d'administration).

## 3. Maquette — mode appel, panneau de droite

```
┌──────────────────────────────────────────┐ ┌───────────────────────────────────────┐
│ Claire MARTIN — DSI adjointe             │ │ POUR ACCROCHER                        │
│ NOVALYS · Lyon · Banque                  │ │                                       │
│ ☎ 06 12 34 56 78                         │ │ ⛔ Ne pas appeler                      │
│                                          │ │  Claire est opposée au démarchage     │
│ [ Consigner l'appel ]                    │ │  (ou : 1 collègue opposé · Paul D.)   │
│                                          │ │ ───────────────────────────────────── │
│ Dernier échange : 12/10 — mail           │ │ ★ Dans votre secteur                  │
│ Relance prévue : 05/12                   │ │  Nous accompagnons CRÉDIT EST         │
│                                          │ │  (référence citable) — ou :           │
│                                          │ │  « un acteur de la banque »           │
│                                          │ │ ───────────────────────────────────── │
│                                          │ │ ◷ Votre histoire avec Novalys         │
│                                          │ │  Client depuis mars 2025 (groupe)     │
│                                          │ │  Mission Data Engineer, 2025–2026     │
│                                          │ │  + 1 mission hors de votre périmètre  │
│                                          │ │ ───────────────────────────────────── │
│                                          │ │ 👥 Personnes                           │
│                                          │ │  RDV avec Marc L. (DAF) le 14/11      │
│                                          │ │  Julien y travaille (mission en cours)│
│                                          │ │  2 candidats y ont travaillé          │
│                                          │ │ ───────────────────────────────────── │
│                                          │ │ ⚑ Signaux                             │
│                                          │ │  28/11 Recrute 3 data engineers       │
│                                          │ │ ───────────────────────────────────── │
│                                          │ │ 💬 Phrases                             │
│                                          │ │  « Julien est chez vous comme Data    │
│                                          │ │    Engineer : quels sont vos          │
│                                          │ │    prochains chantiers ? »            │
│                                          │ │      appui : mission en cours         │
│                                          │ │  « J'ai vu que vous recrutiez des     │
│                                          │ │    data engineers… »                  │
│                                          │ │      appui : signal du 28/11          │
└──────────────────────────────────────────┘ └───────────────────────────────────────┘
```

Si le contact est opposé, seul le premier bloc s'affiche : rien d'autre
n'aide à appeler quelqu'un qu'on ne doit pas appeler.

## 4. Décisions

**Tranché par Louis (02/12/2026) :**

1. **Code NAF sur le compte** (`Compte.codeNaf`, migration additive,
   journalisé) : rempli par l'Annuaire des entreprises (proposition
   confirmée, champs vides seulement, règle 5), saisissable à la main sinon.
   « Même secteur » = même code NAF ; à défaut de NAF, le texte de secteur
   normalisé, et l'écran dit sur quoi il s'appuie.
2. **« Référence citable »** : cochée par le BM PORTEUR du compte client, ou
   un Founder (`porteToutesLesPermissions` n'est pas le critère : la
   permission `DECLARER_REFERENCE_CITABLE`, donnée aux Founders, plus le
   porteur du compte vérifié dans le service). Journalisée. Seul un compte
   CLIENT peut l'être.

**Encore ouvert (recommandation entre parenthèses) :**

3. Un collègue opposé au démarchage : le NOMMER en tête du panneau
   (oui s'il est dans le périmètre ; sinon « 1 collègue opposé, hors de
   votre périmètre » — l'opposition se compte partout, le nom suit le
   périmètre).
4. Le prénom du consultant en mission chez le compte appelé : le garder
   dans l'historique de CE compte, pour qui voit la mission (oui — c'est
   déjà ce que dit l'accroche actuelle ; jamais dans la référence du
   secteur).
5. Les modèles de phrases : un jeu commun à tout le groupe (oui pour
   commencer ; un jeu par société s'ajoutera si Consulting et Mistral
   parlent différemment).
