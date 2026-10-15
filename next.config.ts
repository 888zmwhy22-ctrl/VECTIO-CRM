import type { NextConfig } from "next";

/**
 * =============================================================================
 *  Configuration Next.js
 * =============================================================================
 *  Trois sujets : le format du build déployé, les fichiers que Next doit
 *  embarquer avec lui, et les en-têtes de sécurité.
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

  // Prisma 7 embarque un compilateur de requêtes en WebAssembly dans le client
  // généré. Le traçage automatique de Next ne le voit pas (il n'est pas importé
  // par un `require` classique) et l'oublierait : l'application démarrerait,
  // puis échouerait à la première requête en base.
  outputFileTracingIncludes: {
    "/**": ["./src/generated/prisma/**"],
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
            // tout le domaine vectio.fr, pas seulement le CRM.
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
