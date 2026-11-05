---
description: Clôture d'un lot ou d'une modification — contrôles, docs à jour sur ce qui a changé, résumé pour Louis
---

Clôture du travail en cours. Objectif : que le projet reste propre SANS
audit complet. On ne vérifie que ce qui a changé depuis le dernier
commit poussé sur GitHub (`git diff origin/main...HEAD` et les fichiers
non commités).

1. **Contrôles automatiques.** Lance `npm run typecheck`, `npm run lint`,
   `npm test` et `npm run build`. Si un contrôle échoue, corrige-le avant
   toute autre chose et ne dis pas que c'est terminé.

2. **Documentation, uniquement sur ce qui a changé.** Pour chaque fichier
   de code modifié, vérifie si un passage de README.md, AGENTS.md,
   docs/VISION.md, docs/EXPLOITATION.md ou docs/DECISIONS.md le décrit, et
   corrige ce passage s'il est devenu faux (commande, nom de fichier,
   règle, comportement). Ne réécris pas le reste des documents.
   - Une nouvelle règle de code durable → AGENTS.md.
   - Une règle métier, un processus, un droit → docs/VISION.md.
   - Un choix technique et sa raison → docs/DECISIONS.md.
   - Une procédure d'exploitation → docs/EXPLOITATION.md.
   - README.md ne contient que : démarrer, commandes, où trouver le reste.
   Mets à jour l'état du lot dans le tableau de la feuille de route de
   docs/VISION.md.

3. **Contrôle de sécurité ciblé** sur les fichiers modifiés seulement :
   - toute nouvelle lecture ou écriture passe par la couche de services et
     vérifie les permissions ;
   - aucune donnée financière (salaire, TJM d'achat, coût, charge de
     structure) n'apparaît dans un écran, un export, le journal ou l'API
     pour quelqu'un qui n'a pas la permission ;
   - aucun secret, aucune donnée réelle, aucun fichier .env ou .db suivi
     par git ;
   - un test couvre chaque nouvelle règle de droits.

4. **Commit et envoi.** Commits clairs en français, puis `git push`.

5. **Résumé pour Louis**, en 10 lignes maximum, sans jargon :
   - ce qui a été livré ;
   - ce qu'il doit tester lui-même dans le navigateur (3 tests concrets
     maximum, avec l'habilitation à utiliser) ;
   - les écarts ou limites connus ;
   - les décisions qu'il doit prendre, s'il y en a.
