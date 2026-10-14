<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# VECTIO CRM — conventions du projet

> **Avant tout travail, lire `docs/VISION.md`** : vision produit, glossaire
> métier, feuille de route et hébergement cible. Les prompts de chaque lot sont
> dans `docs/PROMPTS-LOTS.md`.

## Langue

Code, commentaires, noms de variables, messages d'interface et de commit :
**tout est en français**. Le propriétaire du projet a été développeur mais ne
code plus au quotidien : les commentaires doivent expliquer le *pourquoi* d'une
décision, pas paraphraser le *quoi* du code.

## Règles à ne pas enfreindre

1. **Aucune couleur en dur** dans un composant. La charte vit dans
   `src/app/globals.css` sous forme de jetons (`bg-surface`, `text-texte-doux`).
   Seule exception admise : les couleurs choisies par l'utilisateur pour une
   étiquette ou une liste, appliquées en style en ligne.

2. **Aucun `enum` Prisma, aucun tableau, aucun `Json` natif** dans le schéma.
   La base doit rester portable SQLite → PostgreSQL. Les listes de valeurs vont
   dans `src/lib/referentiels.ts`.

3. **Toute donnée entrante est revalidée côté serveur** via Zod
   (`src/lib/validations.ts`), qu'elle vienne d'un formulaire ou d'un fichier.

4. **RGPD** : ne jamais retirer `source`, `dateCollecte` ou `optOut` du modèle
   Contact. Un contact `optOut` ne doit jamais être démarché, ajouté à une liste
   ou réactivé par un import.

5. **Import non destructif** : une mise à jour par import ne remplit que les
   champs actuellement vides. Ne jamais écraser une saisie manuelle.

6. **Versions figées** : `prisma` et `@prisma/client` sont épinglés en 7.10.0.
   Ne pas passer à `latest` sans vérifier — au 15/09/2026, ce tag pointait sur
   une *release candidate* 8.0 avec une CLI entièrement différente.

7. **Toute la logique métier vit dans `src/lib/services/`** (un fichier par
   objet). Un service valide lui-même son entrée avec Zod, reçoit le contexte
   (qui agit, quelle entité, quel canal) en paramètre, et n'importe jamais
   `next/*` — ESLint le refuse. Une action serveur ne fait que lire le
   formulaire, appeler le service et rafraîchir les écrans (`revalidatePath`).
   L'API et le serveur MCP du lot 6 appelleront les mêmes services.

8. **Aucune suppression des données métier.** Comptes, contacts, besoins,
   activités et tâches s'archivent (`archiveLe`, `archiveParId`) et se
   restaurent ; aucun service n'appelle `delete` sur eux, et leurs relations
   sont en `onDelete: Restrict`. Toute nouvelle lecture filtre les archives par
   défaut avec `ACTIF` (`src/lib/archivage.ts`), compteurs `_count` compris.
   Une fiche archivée est en lecture seule, et rien de nouveau ne s'y
   rattache. Seul `npm run db:vider`, outil d'administration, supprime.

9. **Toute écriture d'une donnée métier est journalisée**, dans la MÊME
   transaction (`db.$transaction`) que l'écriture elle-même, via
   `journaliserCreation`, `journaliserModification` ou `journaliserArchivage`
   (`src/lib/services/journal.ts`). Pour une modification, relire la fiche
   COMPLÈTE avant d'écrire : c'est elle que le journal compare. Ajouter un
   champ au schéma d'un objet journalisé = l'ajouter à `CHAMPS_SUIVIS`
   (`src/lib/journal.ts`), sinon ses changements ne laissent aucune trace.

10. **« Qui agit » ne se décide qu'à un endroit** : `contexteCourant()` et
    `utilisateurCourant()` dans `src/lib/utilisateur-courant.ts`. Jusqu'au
    lot 3, c'est un simple choix mémorisé dans un cookie, PAS une
    authentification. Au lot 3, seul ce fichier changera (Entra ID). Toute
    création renseigne son propriétaire, son auteur ou son assigné avec
    `contexte.utilisateurId` quand la saisie le laisse vide.

11. **Multi-société** : un besoin (demain une mission, une facture) porte une
    `entite` (mistral | consulting, `ENTITES` dans `src/lib/entite.ts`) ;
    comptes et contacts sont partagés. Toute liste ou tout indicateur portant
    sur ces objets filtre par portée (`lirePortee`, `filtreBesoinsParPortee`,
    `filtreTachesParPortee`) : entité active par défaut, « groupe » sur
    demande via `?portee=groupe`.

## Avant de livrer

```bash
npm run typecheck && npm run lint && npm test && npm run test:import && npm run build
```

`npm test` lance Vitest sur une base SQLite jetable (`.test/`), jamais sur
`dev.db`. `tests/architecture.test.ts` vérifie mécaniquement les règles 7, 8
et 9 : s'il échoue, ce n'est pas le test qu'il faut corriger. Les entrées de test sont minimales, comme le seront les appels de
l'API : un champ facultatif ABSENT doit être accepté au même titre qu'un champ
vide.

## Pièges connus

- Un enfant direct du conteneur flex de `layout.tsx` a besoin de `shrink-0`,
  sinon il est écrasé quand le contenu dépasse la hauteur de l'écran.
- Prisma 7 résout `file:./dev.db` depuis la **racine** du projet, pas depuis
  `prisma/`. Le `.gitignore` doit rester large (`*.db`).
- Lucide v1 ne fournit plus les logos de marque : voir
  `src/components/ui/icone-linkedin.tsx`.
- SQLite compare les chaînes ASCII sans tenir compte de la casse, PostgreSQL
  non. Les endroits concernés portent un commentaire `NOTE SQLITE → POSTGRESQL`.
- Les sessions parallèles de Claude Code créent leurs copies de travail dans
  `.claude/worktrees/`, À L'INTÉRIEUR du dépôt. ESLint et `tsconfig.json`
  excluent `.claude/` : sans cela, le lint analyse le build des autres copies
  et remonte des milliers d'erreurs qui ne sont pas les nôtres.
- Les tons de badge suivent la palette du thème actif. Ne jamais colorer un
  badge d'entité : « MISTRAL » s'afficherait en vert dans le thème CONSULTING.
  Les entités ont le ton « neutre », le libellé porte l'information.
- Le clic sur le logo change d'entité ET rafraîchit les données
  (`router.refresh()`) : les listes filtrées par portée doivent suivre.
- Un menu déroulant de modification doit conserver la valeur actuelle même si
  elle est archivée (paramètre `conserver` de `src/lib/options-formulaire.ts`),
  sinon enregistrer la fiche la détache silencieusement.
