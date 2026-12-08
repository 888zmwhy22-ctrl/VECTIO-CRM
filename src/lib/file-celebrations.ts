/**
 * =============================================================================
 *  La file des célébrations (lot K, puis décision de Louis du 08/12/2026)
 * =============================================================================
 *  R+, ouverture de compte, RT, RH+, D+, palier : UNE file pour toutes, dans
 *  l'ordre d'arrivée, et une seule à l'écran.
 *
 *  - ELLE NE SE FERME JAMAIS TOUTE SEULE : seul un clic (croix ou n'importe
 *    où) ou Échap la retire. Un BM qui avait la tête tournée la voit en
 *    revenant. Il n'y a donc ni échéance ni minuteur : rien ici ne dépend de
 *    l'heure.
 *  - LA SUIVANTE PARAÎT AUSSITÔT qu'on ferme la première, avec ses effets.
 *  - « 1 / 3 » : le rang dans la SÉRIE en cours (ce qui a été fermé depuis
 *    que la file était vide, plus une) sur le total de la série — une
 *    arrivée pendant la série l'agrandit. La série recommence à la file vide.
 *  - UNE ANNONCE DÉJÀ VUE NE REVIENT PAS : l'auteur la reçoit de son geste
 *    ET du flux, et un rattrapage après une coupure peut la rejouer.
 *  - ONGLET CACHÉ : la tête attend que la page redevienne visible pour
 *    s'afficher, puis reste affichée (`teteAAfficher`).
 *
 *  Fonctions pures, sans navigateur : testées telles quelles.
 * =============================================================================
 */

export type ElementFile<T> = { id: string; contenu: T };

export type FileCelebrations<T> = {
  file: readonly ElementFile<T>[];
  /** Les identifiants déjà reçus, pour ne jamais montrer deux fois la même. */
  vues: readonly string[];
  /** Combien ont été fermées depuis que la file était vide. */
  fermeesDansLaSerie: number;
};

export function fileVide<T>(): FileCelebrations<T> {
  return { file: [], vues: [], fermeesDansLaSerie: 0 };
}

/** Combien d'identifiants on se souvient d'avoir reçus : assez pour une journée. */
const MEMOIRE = 300;

/** Une célébration arrive : elle prend sa place en bout de file, sauf si elle est déjà venue. */
export function recevoir<T>(etat: FileCelebrations<T>, id: string, contenu: T): FileCelebrations<T> {
  if (etat.vues.includes(id)) return etat;
  return { ...etat, file: [...etat.file, { id, contenu }], vues: [...etat.vues, id].slice(-MEMOIRE) };
}

/**
 * Un clic ou Échap : la tête s'en va, la suivante paraît. On nomme celle
 * qu'on ferme : un clic sur la croix remonte aussi jusqu'au voile, et ce
 * second « fermer » ne doit pas emporter la suivante avant qu'on l'ait vue.
 */
export function fermer<T>(etat: FileCelebrations<T>, id?: string): FileCelebrations<T> {
  if (etat.file.length === 0) return etat;
  if (id !== undefined && etat.file[0]?.id !== id) return etat;
  const file = etat.file.slice(1);
  return { ...etat, file, fermeesDansLaSerie: file.length === 0 ? 0 : etat.fermeesDansLaSerie + 1 };
}

/** « 1 / 3 » — rien quand la célébration est seule. */
export function position<T>(etat: FileCelebrations<T>): { rang: number; total: number } | null {
  if (etat.file.length === 0) return null;
  const total = etat.fermeesDansLaSerie + etat.file.length;
  return total > 1 ? { rang: etat.fermeesDansLaSerie + 1, total } : null;
}

/**
 * La tête s'affiche-t-elle ? Pas tant que l'onglet est caché : elle attend
 * le retour, pour que ses effets jouent sous les yeux de la personne. Une
 * fois montrée, elle reste — cacher l'onglet ne la retire pas.
 */
export function teteAAfficher<T>(
  etat: FileCelebrations<T>,
  pageVisible: boolean,
  dejaMontreeId: string | null,
): ElementFile<T> | null {
  const tete = etat.file[0];
  if (!tete) return null;
  return pageVisible || dejaMontreeId === tete.id ? tete : null;
}

// -----------------------------------------------------------------------------
//  Le curseur du flux : ce qui a été manqué pendant une coupure (veille)
// -----------------------------------------------------------------------------

/**
 * Le repère que le flux pose dans `Last-Event-ID` : « t:<millisecondes> ».
 * À la reconnexion (ordinateur sorti de veille), on rejoue ce qui est arrivé
 * depuis. La file écarte ce qui a déjà été reçu, d'où la marge.
 */
export const MARGE_RATTRAPAGE_MS = 15_000;

export function curseurDuFlux(instant: Date): string {
  return `t:${instant.getTime()}`;
}

/** L'instant d'un repère « t:… », marge déduite ; `null` pour tout autre repère. */
export function lireCurseurDuFlux(repere: string | null, maintenant: Date): Date | null {
  const lu = repere ? /^t:(\d{1,15})$/.exec(repere.trim()) : null;
  if (!lu) return null;
  const ms = Number(lu[1]);
  if (!Number.isSafeInteger(ms) || ms > maintenant.getTime()) return null;
  return new Date(ms - MARGE_RATTRAPAGE_MS);
}
