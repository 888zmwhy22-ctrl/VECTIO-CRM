/**
 * =============================================================================
 *  Démarrage du serveur, et ses erreurs
 * =============================================================================
 *  Next appelle `register` une fois, avant de servir la première requête.
 *  Deux contrôles, et un mauvais réglage ARRÊTE le processus plutôt que de
 *  laisser l'application tourner faussement en silence :
 *    - le fuseau horaire (`src/lib/fuseau.ts`) — des semaines décalées ;
 *    - le mode d'authentification (`src/lib/authentification.ts`, audit du
 *      16/11/2026) — une production ouverte à qui écrit un cookie ou un
 *      en-tête à la main.
 *
 *  `onRequestError` est appelé pour toute erreur que le serveur n'a pas su
 *  traiter (audit I13) : une ligne dans `erreurs_serveur`, lisible dans
 *  Administration › Erreurs du serveur, sous l'identifiant que l'écran
 *  d'erreur montre à la personne (`src/app/error.tsx`).
 * =============================================================================
 */

import type { Instrumentation } from "next";

export async function register() {
  // Le moteur « edge » n'a ni processus à arrêter ni fuseau à lui : seul le
  // serveur Node calcule les semaines.
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { exigerLeBonFuseau } = await import("@/lib/fuseau");
  exigerLeBonFuseau();
  const { exigerUneAuthentificationSure } = await import("@/lib/authentification");
  exigerUneAuthentificationSure();
}

export const onRequestError: Instrumentation.onRequestError = async (erreur, requete, contexte) => {
  // Les journaux d'App Service gardent toujours la trace brute, même si la
  // base est justement ce qui est tombé.
  console.error(`Erreur serveur — ${requete.method} ${contexte.routePath ?? requete.path}`, erreur);
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  try {
    const [{ decrireErreur }, { consignerErreurServeur }, { identifiantDesEnTetes }] = await Promise.all([
      import("@/lib/erreurs-serveur"),
      import("@/lib/services/erreurs-serveur"),
      import("@/lib/utilisateur-courant"),
    ]);
    await consignerErreurServeur(
      decrireErreur(erreur, requete, contexte, undefined, process.env.NEXT_PUBLIC_VERSION_CRM ?? null),
      await identifiantDesEnTetes(requete.headers),
    );
  } catch (panne) {
    console.error("Le journal des erreurs n'a pas pu être écrit.", panne);
  }
};
