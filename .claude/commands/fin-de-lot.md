---
description: Clôture d'un lot ou d'une modification — contrôles, docs à jour sur ce qui a changé, résumé pour Louis
---

Clôture du travail en cours. Objectif : que le projet reste propre SANS
audit complet. On ne vérifie que ce qui a changé depuis le dernier
commit poussé sur GitHub (`git diff origin/main...HEAD` et les fichiers
non commités).

**Règle 40 d'AGENTS.md** : le travail se fait sur une BRANCHE, jamais sur
`main`. Si tu es sur `main` avec des modifications, crée d'abord une
branche (`lot-…` ou `correctif-…`) et continue dessus. Tu ne touches
JAMAIS à la production : ni workflow « Mise en production », ni base, ni
coffre, ni site — c'est le bouton de Louis.

0. **Ce qui n'est pas terminé est éteint.** Si une fonction de ce lot est
   livrée mais pas finie, elle doit être derrière un interrupteur
   (`src/lib/interrupteurs.ts`, vérifié dans le service) avec
   `production: false` avant toute fusion dans `main` : `main` doit
   rester livrable à tout moment.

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
     nommant.
   - **JUSQU'AU JOUR J — exception du 19/11/2026** (`docs/DECISIONS.md`,
     section « Ce qui est tranché ») : tant que `vectio_reelle` ne contient
     AUCUNE donnée métier, applique les migrations en attente à la fin du
     lot, sans sauvegarde préalable (`npm run db:mettre-a-jour`). Vérifie
     les deux conditions AVANT, à chaque fois, et dis le résultat :
     1. les tables métier sont VIDES — comptes, contacts, besoins,
        positionnements, candidats, missions, activités, tâches, documents,
        factures (un `count` par table) ; seule la configuration est
        remplie (utilisateurs, habilitations, postes, sociétés, agences,
        réglages, objectifs, journal) ;
     2. chaque migration en attente est ADDITIVE (aucun
        `-- destructif-assume`).
     Si l'une manque, l'exception ne s'applique pas : règle stricte
     ci-dessous. Dans tous les cas : relevé du nombre de lignes de chaque
     table avant et après, puis `migrate status`.
   - **RÈGLE STRICTE** (hors exception, et TOUJOURS dès que la production
     Azure existe — elle s'applique alors à la PRODUCTION, la base locale
     n'étant plus la référence) : n'applique JAMAIS une migration sans
     l'accord de Louis et sans une sauvegarde présente dans l'index
     (`npm run sauvegarde:etat`) et PLUS RÉCENTE que la dernière migration
     appliquée. Alors : relevé avant et après, puis `migrate status`. En
     production, ce n'est jamais toi qui migres (règle 40) : c'est le
     workflow, après son étape de sauvegarde.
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

4. **Commit et envoi.** Commits clairs en français, puis `git push` de la
   BRANCHE. La fusion dans `main` attend l'accord de Louis. Avec son
   accord : suite complète verte sur la branche, fusion dans `main`,
   `git push` de `main`, et vérification que `main` et `origin/main` sont
   identiques.
   - **Rappelle-lui que la fusion DÉCLENCHE LA RECETTE** : *Intégration*,
     puis *Déploiement recette*, tout seuls. Tant que la base PostgreSQL
     d'Azure n'existe pas, la livraison de recette est en échec : c'est
     attendu, dis-le.
   - La production ne part pas : elle attend son bouton, après la recette.

5. **Résumé pour Louis**, en 10 lignes maximum, sans jargon :
   - ce qui a été livré ;
   - les écarts ou limites connus ;
   - les décisions qu'il doit prendre, s'il y en a.

6. **À vérifier en recette pour ce lot** (après le résumé, hors des 10
   lignes) — c'est la liste que Louis suit avant de cliquer « Mise en
   production » (`docs/EXPLOITATION.md`, section 4.2) :
   - **les écrans touchés** : déduis-les du diff (pages de `src/app`
     modifiées, et pages qui appellent un service ou un composant modifié),
     nomme-les par leur libellé et leur chemin dans le menu — `ROUTES` de
     `src/lib/plan-du-site.ts` les donne —, avec l'adresse de recette
     (`https://vectio-crm-recette.azurewebsites.net/…`), l'habilitation à
     utiliser (« Voir comme » ou un compte de démonstration) et, pour
     chacun, LE geste à faire et ce qu'on doit voir. 5 écrans au plus,
     les plus risqués d'abord ;
   - **les migrations** : leur nom, et la confirmation qu'elles sont
     additives (ou « aucune ») ;
   - **les interrupteurs** : ceux que ce lot pose ou change, et l'état
     attendu dans « Contrôles de mise en ligne » de la recette ;
   - **les nouveautés** : trois lignes, rédigées pour l'équipe (ce qui
     change pour EUX, pas pour le code), prêtes à coller dans
     Administration › Nouveautés — ou « aucune nouveauté visible » ;
   - **le rappel de la liste** : recette testée sur ces écrans, migrations
     additives, nouveautés prêtes, et après le clic, l'étape de
     sauvegarde verte dans le journal du workflow. Une mise en production
     par semaine, hors heures de bureau, sauf correction urgente.
