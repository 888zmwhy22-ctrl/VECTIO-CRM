/**
 * =============================================================================
 *  La file des célébrations (lot K) — qui s'affiche, et QUAND ça se ferme
 * =============================================================================
 *  Correctif de la carte du R+ qui restait affichée en recette. La fermeture
 *  automatique tenait à un `setTimeout` posé dans un effet React relancé à
 *  CHAQUE nouvel objet « courante » : tout ce qui recréait cet objet (une
 *  célébration reçue de nouveau, un rendu qui la reconstruisait) reposait un
 *  délai PLEIN, et la carte pouvait ne jamais atteindre sa fin. Et un délai
 *  suspendu (onglet en veille, machine qui dort) ne se rattrapait jamais.
 *
 *  DÉSORMAIS, L'ÉCHÉANCE EST UNE HEURE, fixée UNE fois à l'arrivée (`finLe`).
 *  Recevoir de nouveau la même annonce ne la repousse pas ; le composant
 *  programme son délai sur le TEMPS RESTANT, et revérifie l'échéance au
 *  retour sur l'onglet. Ce fichier est pur : la règle se teste sans
 *  navigateur (`tests/file-celebrations.test.ts`).
 * =============================================================================
 */

/** `finLe` : l'heure de fermeture, posée quand l'annonce S'AFFICHE ; `null` tant qu'elle attend son tour. */
export type Affichage<T> = { id: string; contenu: T; dureeMs: number; finLe: number | null };

export type FileCelebrations<T> = { file: readonly Affichage<T>[]; vues: readonly string[] };

export function fileVide<T>(): FileCelebrations<T> {
  return { file: [], vues: [] };
}

/** Combien d'identifiants on se souvient d'avoir montrés : assez pour une journée. */
const MEMOIRE = 200;

/**
 * Une annonce arrive. Déjà vue (par le flux OU par la réponse de l'action) :
 * rien ne change, et SURTOUT pas son échéance. Sinon elle prend sa place dans
 * la file ; son échéance court à partir du moment où elle s'AFFICHE — la tête
 * de file tout de suite, les suivantes quand leur tour vient.
 */
export function recevoir<T>(
  etat: FileCelebrations<T>,
  id: string,
  contenu: T,
  dureeMs: number,
  maintenant: number,
): FileCelebrations<T> {
  if (etat.vues.includes(id)) return etat;
  return demarrerLaTete(
    { file: [...etat.file, { id, contenu, dureeMs, finLe: null }], vues: [...etat.vues, id].slice(-MEMOIRE) },
    maintenant,
  );
}

/** Ferme la tête de file (clic, Échap) ; la suivante démarre son propre temps. */
export function fermer<T>(etat: FileCelebrations<T>, maintenant: number): FileCelebrations<T> {
  return demarrerLaTete({ ...etat, file: etat.file.slice(1) }, maintenant);
}

/**
 * L'heure a avancé : la tête de file se ferme si son échéance est passée,
 * autant de fois que nécessaire. Appelé par le délai ET au retour sur
 * l'onglet — c'est ce second appel qui rattrape un délai suspendu.
 */
export function echeance<T>(etat: FileCelebrations<T>, maintenant: number): FileCelebrations<T> {
  let courant = etat;
  while (courant.file[0]?.finLe != null && courant.file[0].finLe <= maintenant) {
    courant = fermer(courant, maintenant);
  }
  return courant;
}

function demarrerLaTete<T>(etat: FileCelebrations<T>, maintenant: number): FileCelebrations<T> {
  const tete = etat.file[0];
  if (!tete || tete.finLe !== null) return etat;
  return { ...etat, file: [{ ...tete, finLe: maintenant + tete.dureeMs }, ...etat.file.slice(1)] };
}

/** Le temps qu'il reste à la tête de file, jamais négatif ; `null` si rien n'est affiché. */
export function tempsRestant<T>(etat: FileCelebrations<T>, maintenant: number): number | null {
  const fin = etat.file[0]?.finLe;
  return fin == null ? null : Math.max(0, fin - maintenant);
}
