# Maquettes validées — CRM Vectio

Maquettes validées par Louis le 11/11/2026, référence visuelle et
fonctionnelle du lot 10. Chaque fichier `.dc.html` contient le HTML de
l'écran (styles en ligne) et, dans le bloc `<script type="text/x-dc">`,
la logique d'interaction et des données d'exemple. Les noms de personnes,
de clients et les chiffres sont fictifs.

Ces fichiers ne s'ouvrent pas tels quels dans un navigateur (ils
dépendent d'un moteur d'affichage externe) : lisez leur source.

| Fichier | Écran | Lot |
|---|---|---|
| Main.dc.html | Ma journée business (situations : normal, agenda vide, pic de besoins) | 10b |
| TableauDeBord.dc.html | Tableau de bord : jauges d'objectifs et grille d'activité | 10b |
| BaseProspection.dc.html | Base de prospection filtrable, regroupée par compte | 10c |
| ModeAppel.dc.html | Mode appel | 10c |
| FicheCompte.dc.html | Fiche compte avec résumé, onglets et bulle d'actions ouverte | 10c |
| RtBesoins.dc.html | RT & besoins en colonnes, glisser-déposer | 10d |
| Sourcing.dc.html | Sourcing éclair (cas : candidat connu, nouveau candidat) | 10e |
| PointHebdo.dc.html | Point hebdo | 10f |
| Challenge.dc.html | Challenge | 10g |

Les maquettes ci-dessus sont dessinées en SOMBRE, avec la charte d'avant le
lot 11a (fond #0A1020, accent #2F6BFF, police Plus Jakarta Sans). Elles
restent la référence de la MISE EN PAGE et du comportement ; pour les
COULEURS, c'est la charte ci-dessous qui fait foi.

## Charte (lot 11a, validée par Louis le 13/11/2026)

**La seule source des couleurs est `src/app/globals.css`.** Aucune couleur ne
s'écrit ailleurs dans `src/` (un test le refuse), sauf les couleurs choisies
par l'utilisateur pour une étiquette ou une liste. Un écran ne dit jamais
« bleu » : il dit `text-marque-texte`, `bg-surface`, `bg-danger-doux`.

Deux axes, posés par le serveur sur `<html>` :

- **le thème** (`data-theme`) — Clair (défaut), Sombre, ou « Comme mon
  ordinateur », réglé par chacun dans Mon profil. L'écran de connexion suit
  l'ordinateur ;
- **la société** (`data-societe`) — celle de rattachement de la personne ;
  pour qui est au Groupe, celle choisie en cliquant le logo (Mistral à
  défaut). Le nom sous le logo suit : MISTRAL ou CONSULTING.

### Thème clair « Blanc net »

| Rôle (jeton) | Valeur |
|---|---|
| fond | #F5F7FA |
| menu, surface | #FFFFFF |
| surface-basse (secondaire) | #F7F9FB |
| surface-haute (survol, contrôle) | #F0F3F7 |
| bordure / bordure-forte | #E4E8EE / #CDD5E0 |
| piste de jauge | #EEF1F5 |
| texte | #0F1A2E |
| texte-doux | #5B6B82 |
| texte-faible | #5F6E85 (et non #66758B, sous l'AA hors du blanc) |
| titre-menu | #66758B (sur le blanc du menu) |
| ombre des cartes | 0 1px 2px rgba(15,26,46,0.04) |

| Statut | Texte | Fond doux |
|---|---|---|
| succès (Mistral) | #15783C (et non #15803D : 4,42:1 sur son fond) | #E6F4EA |
| succès (Consulting) | #0E7C66, pour ne pas se confondre avec l'accent | #E3F4F0 |
| attention | #B45309 | #FDF1E1 |
| violet (RT « premium », focus besoins) | #6D3FD0 | #F2EDFC |
| danger | #C62828 | #FDECEC |

### Accent par société

| | Clair : bouton / fond doux / texte | Sombre : bouton / fond doux / texte |
|---|---|---|
| Vectio Mistral | #2457E6 / #EAF0FE / #1E47C2 | #1E5EFF / #13244D / #8EB2FF |
| Vectio Consulting | #127A47 / #E7F4EC / #0F6B3E | #127A47 / #0F3A26 / #6FE79E |

Le texte des boutons est blanc partout. En sombre, Consulting passe de
l'émeraude vive #14B85A à #127A47 : le blanc n'y tenait que 2,6:1, il en tient
5,4. La couleur des LOGOS, elle, ne change pas (jetons `logo-mistral`,
`logo-consulting`).

### Thème sombre

Les deux mondes d'avant le lot 11a sont conservés : noir bleuté pour Mistral,
noir verdi pour Consulting, fonds et textes compris. Seuls ont changé ce qui
manquait l'AA : le bouton Consulting (ci-dessus), le violet « premium »
(#7F83F5 en Mistral, #18C08F en Consulting) et la case « objectif atteint »
de la grille (#157A4B).

### Police

Inter, de 400 à 800, en clair comme en sombre.

### Contraste

Tout texte tient l'AA (4,5:1, 3:1 au-dessus de 24 px) dans les quatre
combinaisons. `tests/architecture.test.ts` le vérifie sur les couples de
jetons ; le 13/11/2026, 50 écrans ont aussi été mesurés dans le navigateur
(22 700 textes, zéro sous l'AA).

Captures avant / après (tableau de bord, fiche compte, grille d'activité,
dans les quatre combinaisons) : `docs/maquettes/captures/lot11a/`.
