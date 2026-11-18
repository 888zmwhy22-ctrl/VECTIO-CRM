---
description: Début de session — récupérer la dernière version depuis GitHub et remettre la machine à jour
---

Je commence une session de travail sur cette machine (PC Windows ou Mac).
Remets-la à jour avec GitHub, sans rien perdre.

1. `git status` : s'il reste des modifications non envoyées sur cette
   machine, arrête-toi et montre-les-moi avant toute autre chose (elles
   viennent d'une session précédente qui n'a pas été poussée).
2. `git pull` sur la branche main. En cas de conflit, ne tranche rien
   seul : explique-moi le conflit en termes simples et propose une solution.
   Puis, **règle 40 d'AGENTS.md** : on ne travaille jamais sur `main`.
   S'il existe une branche de lot en cours (`git branch`, une branche
   `lot-…` ou `correctif-…` non fusionnée), propose de la reprendre et
   d'y intégrer `main` (`git merge main`) ; sinon, demande-moi le sujet et
   crée la branche avant toute modification.
3. Si package.json ou package-lock.json ont changé : `npm install`.
4. Vérifie que Docker tourne, puis `npm run db:local`.
5. Si de nouvelles migrations sont arrivées : `npm run db:mettre-a-jour`
   (démo et, sur le Mac de Louis, base réelle — sans rien effacer). Jamais
   `db:migrate` pour cela : il refuse la base réelle, et c'est voulu.
   Rappelle-moi aussi quelle base est active (`npm run base`), et sur le Mac
   l'état des sauvegardes (`npm run sauvegarde:etat`).
6. `npm test` pour vérifier que tout fonctionne sur cette machine.
7. Résume-moi en 5 lignes : ce qui a changé depuis ma dernière session
   (derniers commits), et si la machine est prête. Propose de lancer
   `npm run dev`.
