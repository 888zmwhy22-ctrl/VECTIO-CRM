/**
 * =============================================================================
 *  Le signal « l'activité a bougé » (lot 10b)
 * =============================================================================
 *  Le tableau de bord se met à jour en direct, sans recharger la page. Il lui
 *  faut savoir QUAND : un cold call consigné, un RDV conclu, un RT, un D+, un
 *  objectif fixé. Ce fichier est ce « quand », et rien d'autre.
 *
 *  LE SIGNAL NE PORTE AUCUNE DONNÉE — ni qui, ni quoi, ni combien. L'écran qui
 *  le reçoit relance son propre rendu serveur, qui recalcule TOUT avec le
 *  périmètre de qui regarde. Deux conséquences voulues :
 *
 *   · rien ne peut fuir : un signal vide n'apprend rien à personne, pas même
 *     qu'une affaire existe dans une autre équipe ;
 *   · rien ne peut mentir : ce qui s'affiche vient de la base, jamais d'un
 *     objet fabriqué en mémoire (même principe que les annonces, règle 30).
 *
 *  Même mécanique que le bus des annonces (`annonces.ts`) — en mémoire, sur
 *  `globalThis`, une seule instance, aucun minuteur —, mais un bus À PART :
 *  les annonces se rejouent par `Last-Event-ID` à la reconnexion, un signal
 *  vide n'a rien à rejouer, et mélanger les deux aurait obligé chaque auditeur
 *  à trier ce qu'il reçoit.
 *
 *  À ÉMETTRE APRÈS LE COMMIT, jamais dedans : un écran rafraîchi avant la fin
 *  de la transaction relirait l'état d'avant, et ne se rafraîchirait plus.
 *
 *  Ce fichier ne dépend pas de Next.js : les services l'appellent (règle 7).
 * =============================================================================
 */

type Auditeur = () => void;

const CLE = Symbol.for("vectio.signaux-activite.auditeurs");

type PorteurGlobal = typeof globalThis & { [CLE]?: Set<Auditeur> };

function auditeurs(): Set<Auditeur> {
  const porteur = globalThis as PorteurGlobal;
  porteur[CLE] ??= new Set<Auditeur>();
  return porteur[CLE];
}

/** S'abonner ; rend la fonction de désabonnement, à appeler à la fermeture. */
export function ecouterActivite(auditeur: Auditeur): () => void {
  const ensemble = auditeurs();
  ensemble.add(auditeur);
  return () => {
    ensemble.delete(auditeur);
  };
}

/**
 * Prévenir les écrans à l'écoute. Un auditeur qui lève (connexion fermée
 * entre-temps) n'empêche pas les autres de recevoir.
 */
export function signalerActivite(): void {
  for (const auditeur of [...auditeurs()]) {
    try {
      auditeur();
    } catch {
      // La connexion est morte : sa fermeture la retirera.
    }
  }
}

/** Nombre d'écrans à l'écoute. Sert aux tests. */
export function nombreDAuditeursActivite(): number {
  return auditeurs().size;
}
