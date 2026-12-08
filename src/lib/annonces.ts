/**
 * =============================================================================
 *  La diffusion des annonces (lot 9b)
 * =============================================================================
 *  UNE OUVERTURE DE COMPTE SE VOIT PAR TOUT LE MONDE, tout de suite. C'est le
 *  seul moment du CRM où une information doit atteindre des écrans que
 *  personne n'a rafraîchis.
 *
 *  POURQUOI UN BUS EN MÉMOIRE, ET PAS AUTRE CHOSE :
 *
 *   · PAS DE SERVICE PAYANT (principe 10 de la vision) : ni Redis, ni Azure
 *     SignalR, ni Web PubSub. Le plan App Service est à `capacity: 1`
 *     (`infra/main.bicep`), donc toutes les connexions
 *     ouvertes vivent dans LE MÊME processus Node, et un émetteur en mémoire
 *     les atteint toutes. ⚠️ CE N'EST VRAI QU'À UNE INSTANCE : passer à deux
 *     demanderait un relais partagé, et c'est écrit dans `EXPLOITATION.md`.
 *   · PAS DE MINUTEUR, NULLE PART (règles 16 et 20). Aucun `setInterval`, ni
 *     ici ni dans la route : rien ne se réveille tout seul. Quand Azure coupe
 *     un flux resté silencieux, c'est le NAVIGATEUR qui se reconnecte —
 *     `EventSource` le fait nativement — et le rattrapage se joue à la
 *     reconnexion, pas sur une horloge.
 *   · PAS DE SONDAGE : une page ouverte ne demande rien. Elle écoute.
 *
 *  LE BUS NE PORTE AUCUNE DONNÉE MÉTIER : il transporte un identifiant
 *  d'ouverture, rien de plus. C'est la route qui relit la base et décide de ce
 *  qu'elle envoie. Sans cela, une annonce fabriquée en mémoire pourrait dire
 *  autre chose que la base, et ce serait l'annonce qu'on croirait.
 *
 *  Ce fichier ne dépend pas de Next.js.
 * =============================================================================
 */

/**
 * Ce qui circule : l'identifiant d'une ouverture — ou, depuis le lot K, celui
 * du positionnement qui vient d'obtenir son R+ —, et rien d'autre.
 */
export type AnnonceDiffusee = { ouvertureId: string } | { positionnementId: string };

type Auditeur = (annonce: AnnonceDiffusee) => void;

/**
 * LE BUS VIT SUR `globalThis`, et ce n'est pas une coquetterie : en
 * développement, Next recharge les modules à chaud à chaque modification. Un
 * `Set` déclaré au niveau du module serait remplacé à chaque rechargement, et
 * les connexions déjà ouvertes écouteraient un bus que plus personne
 * n'alimente — une annonce perdue, sans aucun message d'erreur. C'est la même
 * raison qui fait épingler le client Prisma (`src/lib/client-prisma.ts`).
 */
const CLE = Symbol.for("vectio.annonces.auditeurs");

type PorteurGlobal = typeof globalThis & { [CLE]?: Set<Auditeur> };

function auditeurs(): Set<Auditeur> {
  const porteur = globalThis as PorteurGlobal;
  porteur[CLE] ??= new Set<Auditeur>();
  return porteur[CLE];
}

/**
 * S'abonner. Rend la fonction de désabonnement, qu'il faut appeler quand la
 * connexion se ferme : sans cela, chaque onglet fermé laisserait un auditeur
 * derrière lui, et le processus finirait par en porter des milliers.
 */
export function ecouterLesAnnonces(auditeur: Auditeur): () => void {
  const ensemble = auditeurs();
  ensemble.add(auditeur);
  return () => {
    ensemble.delete(auditeur);
  };
}

/**
 * Diffuser. À appeler APRÈS le commit, jamais dedans : une transaction qui
 * échouerait après l'émission aurait annoncé une ouverture qui n'a pas eu
 * lieu, et l'annonce ne se rattrape pas.
 *
 * UN AUDITEUR QUI LÈVE N'EMPÊCHE PAS LES AUTRES DE RECEVOIR. Une connexion
 * déjà fermée par le navigateur se signale souvent par une exception à
 * l'écriture : la laisser remonter ferait perdre l'annonce pour tous ceux qui
 * suivent dans l'ensemble.
 */
export function diffuserAnnonce(annonce: AnnonceDiffusee): void {
  // UNE LIGNE DANS LE JOURNAL DU SERVEUR (corrections terrain V1) : le jour
  // où une annonce n'arrive pas, le flux de journaux d'App Service dit si elle
  // est partie, et vers combien d'écrans. Un identifiant, jamais un nom.
  const quoi = "ouvertureId" in annonce ? `ouverture ${annonce.ouvertureId}` : `R+ ${annonce.positionnementId}`;
  console.info(`Annonces — ${quoi} diffusé(e) à ${auditeurs().size} écran(s) connecté(s)`);
  for (const auditeur of [...auditeurs()]) {
    try {
      auditeur(annonce);
    } catch {
      // La connexion est morte entre-temps : sa fermeture la retirera.
    }
  }
}

/** Nombre d'écrans actuellement à l'écoute. Sert aux tests et au diagnostic. */
export function nombreDAuditeurs(): number {
  return auditeurs().size;
}
