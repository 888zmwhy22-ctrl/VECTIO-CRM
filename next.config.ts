import { execFileSync } from "node:child_process";
import type { NextConfig } from "next";
import paquet from "./package.json";
import { REDIRECTIONS } from "./src/lib/plan-du-site";

/**
 * LA VERSION DU BUILD, inscrite dans le code envoyé au navigateur (audit
 * I13) : une erreur remontée par un onglet ouvert depuis hier dit sur QUELLE
 * version elle s'est produite, qui n'est pas forcément celle du serveur.
 * Le commit vient de GitHub au déploiement, de git sur le poste.
 */
function versionDuBuild(): string {
  let commit = process.env.GITHUB_SHA?.slice(0, 7) ?? "";
  if (!commit) {
    try {
      commit = execFileSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim();
    } catch {
      commit = "local";
    }
  }
  return `${paquet.version}+${commit}`;
}

/**
 * LA DATE DE LA VERSION (lot 3b), affichée en bas du menu : celle du COMMIT,
 * pas celle du build. Le paquet de la recette est promu tel quel en
 * production ; une date de construction dirait la même chose aux deux, une
 * date de commit dit de quand date le code.
 */
function dateDuBuild(): string {
  try {
    return execFileSync("git", ["log", "-1", "--format=%cs"], { encoding: "utf8" }).trim();
  } catch {
    return "";
  }
}

/**
 * =============================================================================
 *  Configuration Next.js
 * =============================================================================
 *  Quatre sujets : le format du build déployé, les fichiers que Next doit
 *  embarquer avec lui, les redirections des anciennes adresses et les
 *  en-têtes de sécurité.
 *
 *  La politique de sécurité du contenu (CSP) n'est PAS ici : elle a besoin
 *  d'un jeton différent à chaque requête, donc elle est posée par
 *  `src/middleware.ts`.
 * =============================================================================
 */

const nextConfig: NextConfig = {
  // Produit un dossier autonome, qui se lance par `node server.js` sans
  // `node_modules` : c'est le format attendu par Azure App Service, et le seul
  // qui garantisse que la machine exécute exactement ce qui a été construit.
  output: "standalone",

  env: { NEXT_PUBLIC_VERSION_CRM: versionDuBuild(), NEXT_PUBLIC_DATE_VERSION_CRM: dateDuBuild() },

  // Prisma 7 embarque un compilateur de requêtes en WebAssembly dans le client
  // généré. Le traçage automatique de Next ne le voit pas (il n'est pas importé
  // par un `require` classique) et l'oublierait : l'application démarrerait,
  // puis échouerait à la première requête en base.
  outputFileTracingIncludes: {
    "/**": ["./src/generated/prisma/**"],
  },

  // Second verrou, après les `turbopackIgnore` du code : les dossiers de
  // travail local portent des données personnelles (CV, fichiers en attente
  // d'import) et ne doivent JAMAIS partir avec l'application déployée.
  outputFileTracingExcludes: {
    "/**": ["./.documents/**", "./.donnees-import/**", "./.env*"],
  },

  experimental: {
    serverActions: {
      // Next refuse par défaut toute action serveur de plus d'1 Mo. Or deux
      // écrans envoient des fichiers par ce chemin : l'import (jusqu'à 15 Mo,
      // un export FullEnrich de quelques milliers de lignes dépasse vite le
      // mégaoctet) et le dépôt de CV (jusqu'à 10 Mo). Sans ce réglage, ils
      // échouaient au-delà d'1 Mo alors que l'écran annonçait 15. Chaque
      // service revérifie de toute façon la taille de ce qu'il reçoit.
      bodySizeLimit: "16mb",
    },
  },

  /**
   * LOT 10h — les anciennes adresses des écrans fusionnés. Écrites UNE fois,
   * dans le plan du site, que le test des points d'accès lit aussi : une
   * adresse retirée sans redirection casserait les favoris et les liens déjà
   * partagés. Temporaires (307) : une 308 resterait dans le cache des
   * navigateurs pour toujours. Les paramètres d'origine suivent.
   */
  async redirects() {
    return REDIRECTIONS.map((redirection) => ({ ...redirection, permanent: false }));
  },

  async headers() {
    return [
      {
        source: "/:chemin*",
        headers: [
          {
            // Deux ans de HTTPS obligatoire, sous-domaines compris.
            // Volontairement SANS `preload` : l'inscription sur la liste des
            // navigateurs est irréversible à court terme, et elle engagerait
            // tout le domaine vectio-consulting.fr, pas seulement le CRM.
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains",
          },
          {
            // Empêche le navigateur de « deviner » le type d'un fichier
            // servi : un .txt déposé ne peut pas être exécuté comme du script.
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            // L'adresse d'une fiche contient un identifiant : on ne l'envoie
            // jamais à un site tiers dans l'en-tête `Referer`.
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            // Le CRM n'a besoin ni de la caméra, ni du micro, ni de la
            // position. On les refuse explicitement.
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), payment=()",
          },
          {
            // Complète `frame-ancestors` de la CSP pour les navigateurs plus
            // anciens : le CRM ne s'affiche dans aucun cadre.
            key: "X-Frame-Options",
            value: "DENY",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
