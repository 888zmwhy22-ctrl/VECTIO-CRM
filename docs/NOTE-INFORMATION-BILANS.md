# Note d'information des salariés — bilans annuels, entretiens de parcours professionnel et formations

> Registre RGPD, traitement **T6** (`docs/RGPD-REGISTRE.md`). Articles 13 et
> 14 du RGPD. Rédigée le 26/11/2026 d'après ce que le CRM fait réellement
> (`src/lib/services/competences.ts`, règle 42). À envoyer avec l'email
> d'invitation, **avant** le premier bilan.
>
> Les passages entre crochets **[À COMPLÉTER PAR LOUIS]** sont ceux que le
> code ne sait pas : identité juridique, contact. Les durées de conservation
> sont celles proposées au registre, **à valider par Louis et le conseil
> RH** avant l'envoi.

---

**Objet : vos bilans, vos entretiens de parcours professionnel et vos
formations dans VECTIO CRM**

Bonjour,

À partir de maintenant, VECTIO suit dans son outil interne, VECTIO CRM, les
bilans annuels, les entretiens de parcours professionnel et les formations
de ses salariés. Cette note vous explique ce qui est enregistré, pourquoi,
qui peut le lire, combien de temps on le garde, et comment exercer vos
droits.

## 1. Qui est responsable

**[À COMPLÉTER PAR LOUIS : la société employeur — VECTIO Mistral ou VECTIO
Consulting —, son adresse et son SIREN ; ou le Groupe VECTIO si les deux
sociétés sont responsables conjointes]**, représentée par Louis Dubarry.

## 2. Pourquoi ces données sont enregistrées

- **Entretien de parcours professionnel** : c'est une obligation légale de
  l'employeur (article L6315-1 du Code du travail, modifié par la loi
  n° 2025-989 du 24 octobre 2025). Base légale : **obligation légale**
  (article 6.1.c du RGPD).
- **Bilan annuel et suivi des formations** : faire le point sur l'année,
  fixer les objectifs de la suivante, repérer les besoins de formation et
  vos souhaits d'évolution. Base légale : **intérêt légitime** de
  l'employeur à accompagner et développer les compétences de ses équipes
  (article 6.1.f).

Ces données servent aussi de preuve dans le cadre de la certification
qualité ISO 9001 (exigence 7.2 « Compétences »), sous forme de dates et
d'états, jamais du contenu de vos bilans.

Aucune décision n'est prise automatiquement : le CRM calcule les échéances
et les signale à votre responsable, rien de plus. Il ne prend aucun
rendez-vous et n'envoie aucune convocation à votre place.

## 3. Ce qui est enregistré

- votre **date d'entrée**, qui sert à calculer les échéances ;
- pour chaque **entretien de parcours** : son type (parcours, état des lieux
  récapitulatif, reprise), sa date prévue, sa date réelle et qui l'a mené.
  Le contenu de l'entretien n'est **pas** saisi dans le CRM : il vit dans le
  compte rendu écrit qui vous est remis, dont une copie signée est déposée
  dans votre dossier ;
- pour chaque **bilan annuel** : les textes des rubriques (bilan de l'année,
  objectifs, besoins de formation, souhaits d'évolution, votre commentaire),
  qui les a écrits, et les validations datées de vous et de votre
  responsable. Pour un consultant, le bilan signé est déposé en document ;
- vos **formations** : intitulé, organisme, dates, durée, caractère
  obligatoire ou non, et l'attestation le cas échéant.

**Aucune donnée de santé, de vie privée, d'opinion, d'appartenance syndicale
ni de sanction disciplinaire** ne doit y figurer : le rappel est affiché à
l'écran, au-dessus et au-dessous de chaque zone de texte. Le CRM ne connaît
ni votre date de naissance ni le motif de vos absences.

## 4. Qui peut le lire

- **vous-même** ;
- **votre ligne hiérarchique** : votre responsable direct et ceux au-dessus
  de lui dans l'organigramme — pour un consultant, son manager et la ligne de
  celui-ci ;
- les personnes chargées des **ressources humaines**.

Un collègue de même niveau n'y a **jamais** accès. Chaque consultation du
dossier d'une autre personne est **enregistrée** (qui, quel dossier, quel
jour) et peut être contrôlée. Ces données ne sortent par aucune autre porte
que l'écran du CRM : ni par l'interface de programmation (API), ni vers un
service d'intelligence artificielle.

**Hébergement** : Microsoft Azure (région France Central) pour
l'application, Supabase (région Paris) pour la base de données, SharePoint
de VECTIO (Microsoft 365) pour les documents signés. Ces prestataires
agissent pour le compte de VECTIO, en tant que sous-traitants ; les données
restent dans l'Union européenne.

## 5. Combien de temps on les garde

| Données | Durée |
|---|---|
| Bilans annuels | Durée de votre contrat, puis **2 ans** |
| Entretiens de parcours, états des lieux, formations | Durée de votre contrat, puis **6 ans** |

Ces durées correspondent au délai de contestation de l'exécution du contrat
de travail (2 ans) et à la preuve du suivi de vos entretiens et formations,
que la loi apprécie sur 8 ans d'historique (6 ans). À leur terme, les textes
de vos bilans sont effacés par un administrateur ; ne restent que des dates,
sans contenu. **[À VALIDER PAR LOUIS ET LE CONSEIL RH]**

## 6. Vos droits

Vous pouvez à tout moment **accéder** à ces données, en demander la
**rectification**, la **limitation**, et vous **opposer** au traitement de
celles qui reposent sur l'intérêt légitime (bilan annuel, formations).
L'effacement ne s'applique pas à ce que la loi impose de conserver
(entretien de parcours) pendant la durée indiquée ci-dessus.

Pour exercer ces droits : **[À COMPLÉTER PAR LOUIS : adresse email ou
personne à contacter ; délégué à la protection des données s'il est
désigné]**. Une réponse vous est apportée dans un délai d'un mois.

Si vous estimez que vos droits ne sont pas respectés, vous pouvez adresser
une réclamation à la **CNIL** (www.cnil.fr).

---

*Correspondance avec le registre : T6, `docs/RGPD-REGISTRE.md` ; règles R1 à
R12 et visibilité, `docs/ISO9001-CORRESPONDANCE.md` § C.5 à C.7.*
