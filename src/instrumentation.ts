/**
 * =============================================================================
 *  Démarrage du serveur
 * =============================================================================
 *  Next appelle `register` une fois, avant de servir la première requête.
 *  C'est le seul contrôle fait ici : le fuseau horaire (`src/lib/fuseau.ts`).
 *  Un mauvais fuseau ARRÊTE le processus plutôt que de laisser l'application
 *  calculer des semaines décalées en silence.
 * =============================================================================
 */

export async function register() {
  // Le moteur « edge » n'a ni processus à arrêter ni fuseau à lui : seul le
  // serveur Node calcule les semaines.
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { exigerLeBonFuseau } = await import("@/lib/fuseau");
  exigerLeBonFuseau();
}
