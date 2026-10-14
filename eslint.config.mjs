import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Un paramètre préfixé par « _ » est volontairement inutilisé : c'est le
      // cas de l'état précédent des actions de formulaire, imposé par React,
      // et du contexte reçu par un service qui n'en a pas encore l'usage.
      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
  {
    // La couche de services doit rester appelable hors de Next.js : par les
    // tests, puis par l'API et le serveur MCP (lot 6). Ces interdictions
    // transforment la règle d'architecture en erreur de compilation, plutôt
    // que de compter sur la mémoire de chacun.
    files: ["src/lib/services/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["next", "next/*"],
              message:
                "Un service ne dépend jamais de Next.js : le rafraîchissement des écrans se fait dans l'action serveur.",
            },
            {
              group: ["@/lib/utilisateur-courant"],
              message:
                "Un service reçoit le contexte en paramètre : c'est l'appelant qui sait qui agit.",
            },
            {
              group: ["@/app/*", "@/components/*"],
              message: "Un service ne dépend jamais de l'interface.",
            },
          ],
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Copies de travail (worktrees) que Claude Code crée DANS le dépôt pour
    // ses sessions parallèles : chacune a son propre code, ses propres
    // dépendances et son propre build, qui ne concernent pas ce dossier-ci.
    ".claude/**",
  ]),
]);

export default eslintConfig;
