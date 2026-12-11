/**
 * =============================================================================
 *  Une lecture, une fois par rendu (11/12/2026, temps de rendu)
 * =============================================================================
 *  Une page assemble des blocs qui, chacun, relisent les mêmes données : les
 *  réglages du pilotage, le calendrier, les objectifs d'une équipe, les taux
 *  de l'entonnoir. Chaque aller-retour traverse deux nuages (Supabase, Azure).
 *
 *  `unParRendu(cle, lire)` ne lance `lire` qu'une fois par RENDU SERVEUR pour
 *  une même clé, et rend la même promesse aux suivants. La clé doit porter
 *  TOUT ce qui fait la requête (paramètres, période, sociétés) : deux lectures
 *  ne se partagent que si elles sont strictement identiques.
 *
 *  - LA PORTÉE EST CELLE DE `cache` DE REACT : une requête de page. Hors d'un
 *    rendu — tests, scripts, actions serveur — rien n'est mémorisé, chaque
 *    appel relit la base : le comportement d'avant, à l'identique.
 *  - RÉSERVÉ AUX LECTURES QU'UN RENDU N'ÉCRIT PAS (réglages, calendrier,
 *    objectifs, décomptes passés). Une donnée qu'un rendu peut modifier
 *    (point hebdo envoyé tout seul, challenge figé) ne passe pas par ici.
 *  - LE RÉSULTAT EST PARTAGÉ : on mémorise les LIGNES de la base, et chaque
 *    appelant construit ses propres structures dessus, sans les modifier.
 * =============================================================================
 */

import { cache } from "react";

const lecturesDuRendu = cache(() => new Map<string, Promise<unknown>>());

export function unParRendu<T>(cle: string, lire: () => Promise<T>): Promise<T> {
  const lectures = lecturesDuRendu();
  const deja = lectures.get(cle);
  if (deja) return deja as Promise<T>;
  const lecture = lire();
  lectures.set(cle, lecture);
  // Un échec ne reste pas en mémoire : l'appelant suivant retentera.
  lecture.catch(() => lectures.delete(cle));
  return lecture;
}

/** Une clé stable : dates en ISO, ensembles et listes triés au besoin par l'appelant. */
export function cleDeLecture(nom: string, ...parties: unknown[]): string {
  return `${nom}:${JSON.stringify(parties, (_cle, valeur) => (valeur instanceof Date ? valeur.toISOString() : valeur))}`;
}
