/**
 * =============================================================================
 *  Démarrage du serveur
 * =============================================================================
 *  Next appelle `register` une fois, avant de servir la première requête.
 *  Deux contrôles, et un mauvais réglage ARRÊTE le processus plutôt que de
 *  laisser l'application tourner faussement en silence :
 *    - le fuseau horaire (`src/lib/fuseau.ts`) — des semaines décalées ;
 *    - le mode d'authentification (`src/lib/authentification.ts`, audit du
 *      16/11/2026) — une production ouverte à qui écrit un cookie ou un
 *      en-tête à la main.
 * =============================================================================
 */

export async function register() {
  // Le moteur « edge » n'a ni processus à arrêter ni fuseau à lui : seul le
  // serveur Node calcule les semaines.
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { exigerLeBonFuseau } = await import("@/lib/fuseau");
  exigerLeBonFuseau();
  const { exigerUneAuthentificationSure } = await import("@/lib/authentification");
  exigerUneAuthentificationSure();
}
