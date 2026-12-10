/**
 * =============================================================================
 *  Service — Le cache des libellés Flunter (10/12/2026)
 * =============================================================================
 *  Décision de Louis : le CRM montre le résultat d'un appel Flunter par son
 *  LIBELLÉ EXACT (« Pas de réponse », « Numéro invalide »…), jamais « Issue
 *  n° 9 », et de même le statut du lead. Flunter les donne dans
 *  `GET /v1/organization/preferences` (`outcomes`, `contactStatuses`) ; on les
 *  garde dans `referentiels_flunter`.
 *
 *  RAFRAÎCHI À LA LECTURE, JAMAIS PAR UN MINUTEUR (règle 20) : à chaque import
 *  d'appels, et quand une lecture trouve le cache vieux d'un jour ou rencontre
 *  un résultat qu'il ne connaît pas. Une relecture au plus toutes les cinq
 *  minutes : une page qui s'ouvre vingt fois n'interroge pas vingt fois
 *  Flunter. Une panne se tait : on garde ce qu'on a, et un inconnu s'affiche
 *  « Résultat Flunter ».
 *
 *  Le cache ne sert qu'à AFFICHER. Ranger le contact dans le pipeline du CRM
 *  reste l'affaire des correspondances (Administration › Aide à l'appel).
 * =============================================================================
 */

import { db } from "@/lib/db";
import { secretDeLEnvironnement } from "@/lib/finance/source";
import type { LecteurFlunter } from "@/lib/flunter/appels";
import { lirePreferencesFlunter, type PreferencesFlunter } from "@/lib/flunter/preferences";

export const GENRE_ISSUE = "ISSUE";
export const GENRE_STATUT = "STATUT";

/** Au-delà, le cache se relit à la prochaine lecture. */
export const DUREE_CACHE_MS = 24 * 3600 * 1000;
/** Entre deux relectures, quoi qu'il arrive. */
export const INTERVALLE_RELECTURE_MS = 5 * 60 * 1000;

type Relecture = { lire?: LecteurFlunter; cle?: string | null; maintenant?: Date; forcer?: boolean };

const etat = globalThis as unknown as { derniereRelectureFlunter?: number };

/** Écrit les libellés lus : chaque résultat et chaque statut, actifs ou non. */
export async function enregistrerReferentielsFlunter(
  lus: Pick<PreferencesFlunter, "issues" | "statuts">,
  maintenant: Date,
): Promise<void> {
  const lignes = [
    ...lus.issues.map((i) => ({ genre: GENRE_ISSUE, cle: String(i.valeur), libelle: i.libelle, active: i.active })),
    ...lus.statuts.map((s) => ({ genre: GENRE_STATUT, cle: s.cle, libelle: s.libelle, active: s.active })),
  ];
  if (lignes.length === 0) return;
  await db.$transaction(
    lignes.map((ligne) =>
      db.referentielFlunter.upsert({
        where: { genre_cle: { genre: ligne.genre, cle: ligne.cle } },
        create: { ...ligne, luLe: maintenant },
        update: { libelle: ligne.libelle, active: ligne.active, luLe: maintenant },
      }),
    ),
  );
}

/** Relit les préférences chez Flunter et les garde. `false` : rien de relu (pas de clé, panne, trop tôt). */
export async function rafraichirReferentielsFlunter(options: Relecture = {}): Promise<boolean> {
  const maintenant = options.maintenant ?? new Date();
  const cle = options.cle === undefined ? secretDeLEnvironnement("FLUNTER_CLE_API") : options.cle;
  if (!cle) return false;
  const derniere = etat.derniereRelectureFlunter ?? 0;
  if (!options.forcer && maintenant.getTime() - derniere < INTERVALLE_RELECTURE_MS) return false;
  etat.derniereRelectureFlunter = maintenant.getTime();
  const lu = await lirePreferencesFlunter(options.lire ?? (fetch as unknown as LecteurFlunter), cle);
  if (!lu.succes) return false;
  await enregistrerReferentielsFlunter(lu.donnees, maintenant);
  return true;
}

export type LibellesFlunter = { issues: Map<number, string>; statuts: Map<string, string> };

/**
 * Les libellés à afficher. Si un résultat ou un statut demandé manque, ou si
 * le cache a plus d'un jour, Flunter est relu D'ABORD (au plus toutes les
 * cinq minutes) : un numéro ne s'affiche jamais faute d'avoir demandé.
 */
export async function lireLibellesFlunter(
  demandes: { issues?: readonly (number | null)[]; statuts?: readonly (string | null)[] },
  options: Relecture = {},
): Promise<LibellesFlunter> {
  const maintenant = options.maintenant ?? new Date();
  const lire = async (): Promise<LibellesFlunter> => {
    const lignes = await db.referentielFlunter.findMany();
    return {
      issues: new Map(lignes.filter((l) => l.genre === GENRE_ISSUE && /^\d+$/.test(l.cle)).map((l) => [Number(l.cle), l.libelle])),
      statuts: new Map(lignes.filter((l) => l.genre === GENRE_STATUT).map((l) => [l.cle, l.libelle])),
    };
  };
  const premier = await lire();
  const manque =
    (demandes.issues ?? []).some((v) => v !== null && !premier.issues.has(v)) ||
    (demandes.statuts ?? []).some((v) => v !== null && !premier.statuts.has(v));
  const plusRecent = await db.referentielFlunter.aggregate({ _max: { luLe: true } });
  const vieux = !plusRecent._max.luLe || maintenant.getTime() - plusRecent._max.luLe.getTime() > DUREE_CACHE_MS;
  if (!manque && !vieux) return premier;
  const relu = await rafraichirReferentielsFlunter({ ...options, maintenant });
  return relu ? lire() : premier;
}
