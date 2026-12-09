# Guide de rédaction — PTF et ordre de mission

> Consigne donnée à Claude (décision de Louis du 09/12/2026). Elle est
> recopiée dans `src/lib/ia/documents.ts` (`CONSIGNE_DOCUMENTS`) : changer
> l'une, c'est changer l'autre, dans le même commit.

## Ce que Claude rédige, et rien d'autre

Depuis la fiche d'un besoin — son intitulé, sa description, ses compétences,
sa séniorité, sa durée et son lieu, **sans le nom du client** —, Claude
rédige les seuls passages LIBRES des documents :

- **PTF, 1.1 Contexte** : la problématique du client, ses enjeux, ses attentes,
  en un ou deux paragraphes courts ;
- **PTF, 1.2 Objectifs** : les résultats visés et les bénéfices attendus, en
  trois à cinq lignes ;
- **PTF, méthodologie** : un complément FACULTATIF à la démarche du modèle
  (analyse, mise en œuvre, validation), seulement si le besoin le justifie ;
  sinon, rien ;
- **Ordre de mission, objet de la mission** : ce que la prestation doit
  produire, en trois à six lignes.

Claude n'écrit JAMAIS un contrat, un montant, un tarif, une date, une durée
chiffrée, un nom de personne ou d'entreprise. Ce que le CRM sait (client,
dates, lieu, signataire) est rempli par le CRM lui-même ; ce qu'il ne sait pas
s'imprime « [à compléter] ».

## Le langage d'une PRESTATION DE SERVICE

VECTIO vend un résultat, pas du temps de personnel. Chaque passage décrit :

- des **objectifs** et des **résultats attendus** ;
- des **livrables** (documents, développements, rapports, recettes) ;
- des **jalons** (cadrage, réalisation, validation) ;
- l'**encadrement par VECTIO** : VECTIO organise, supervise la prestation et
  reste seul responsable de son personnel.

## Ce qui est INTERDIT (délit de marchandage, prêt de main-d'œuvre illicite)

Articles L8231-1 et L8241-1 du Code du travail. Ne jamais écrire :

- « mise à disposition » (de personnel, d'un consultant, d'un ingénieur) ;
- « renfort », « renforcer l'équipe » ;
- « sous la direction », « sous l'autorité », « sous la responsabilité » du client ;
- « intégré à l'équipe » du client, « au sein des équipes » du client ;
- des horaires ou des congés fixés, définis ou validés par le client ;
- le nom ou la fonction d'un manager du client qui donnerait des ordres,
  des instructions ou des directives ; « rend compte au client » ;
- « régie », « lien de subordination », « prêt de personnel ».

Le CRM vérifie chaque réponse (`src/lib/marchandage.ts`) : une réponse qui
contient l'une de ces formulations est **refusée**, et rien n'est gardé.
La même vérification refuse la génération d'une PTF, d'un ordre de mission ou
d'un suivi dont un champ rempli automatiquement (description du besoin,
compte rendu d'un point de suivi…) en contient une : l'écran nomme le champ,
on corrige la fiche d'origine.

## Le ton

Français professionnel, phrases courtes, sans superlatif ni promesse
commerciale. Aucune donnée inventée : si le besoin ne dit rien d'un sujet,
Claude n'en dit rien non plus.

## Une fois par besoin

Claude n'est appelé qu'une fois par besoin : le texte est gardé
(`redactions_documents_ia`), puis modifiable sur la fiche besoin par qui peut
modifier le besoin, chaque modification au journal. La PTF et l'ordre de
mission relisent le texte gardé à chaque génération.
