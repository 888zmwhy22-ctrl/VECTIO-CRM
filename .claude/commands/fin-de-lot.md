---
description: Clôture d'un lot ou d'une modification — contrôles, docs à jour sur ce qui a changé, résumé pour Louis
---

Clôture du travail en cours. Objectif : que le projet reste propre SANS
audit complet. On ne vérifie que ce qui a changé depuis le dernier
commit poussé sur GitHub (`git diff origin/main...HEAD` et les fichiers
non commités).

1. **Contrôles automatiques : la suite complète d'AGENTS.md** (« Avant de
   livrer ») — `npm run typecheck`, `npm run lint`, `npm test`,
   `npm run test:import`, `npm run build`, puis `npm run test:ecrans` sur la
   version construite. Si un contrôle échoue, arrête-toi, dis lequel et
   pourquoi, et ne dis pas que c'est terminé. Un test qui dépend de la date
   ou de l'heure du jour est un défaut à corriger, pas un hasard.
   - Si une migration a été ajoutée : applique-la à la base de démo.
   - **À CHAQUE clôture, qu'il y ait une migration ou non** : lance
     `prisma migrate status` sur `vectio_reelle` (lecture seule) et, si des
     migrations sont en attente, ALERTE Louis dans le résumé en les
     nommant. Ne les applique JAMAIS sans son accord et sans une sauvegarde
     présente dans l'index (`npm run sauvegarde:etat`) et PLUS RÉCENTE que
     la dernière migration appliquée à la base réelle. Alors : relevé du
     nombre de lignes de chaque table avant et après, puis `migrate status`.
   - Ce qui se voit dans le navigateur se vérifie dans le navigateur
     (serveur de développement), pas seulement par les tests.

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

4. **Commit et envoi.** Commits clairs en français, puis `git push`. Sur
   une branche autre que `main`, pousse la branche ; la fusion dans `main`
   attend l'accord de Louis. Avec son accord : suite complète verte sur la
   branche, fusion dans `main`, `git push` de `main`, et vérification que
   `main` et `origin/main` sont identiques.

5. **Résumé pour Louis**, en 10 lignes maximum, sans jargon :
   - ce qui a été livré ;
   - ce qu'il doit tester lui-même dans le navigateur (3 tests concrets
     maximum, avec l'habilitation à utiliser) ;
   - les écarts ou limites connus ;
   - les décisions qu'il doit prendre, s'il y en a.
