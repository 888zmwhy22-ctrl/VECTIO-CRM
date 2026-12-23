/**
 * =============================================================================
 *  La division d'un objectif entre périodes — UN calcul pour la société et
 *  pour la personne (règle 21 ; décision de Louis du 18/12/2026)
 * =============================================================================
 *  Année → 4 trimestres → 3 mois → 4 ou 5 semaines (une semaine appartient au
 *  mois de son jeudi, `objectifs-hebdo.ts`). VERS LE BAS on DIVISE, arrondi
 *  au-dessus, à chaque cran ; VERS LE HAUT on ADDITIONNE.
 *
 *  - l'objectif d'une SOCIÉTÉ se résout à la lecture
 *    (`resoudreObjectifSociete`, `objectifs-societe-periodes.ts`) ;
 *  - l'objectif d'une PERSONNE tapé au trimestre ou à l'année s'ÉCRIT dans ses
 *    mois libres : le reste, exactement (`repartirLeReste`, 23/12/2026), pour
 *    que la période se relise comme on l'a tapée.
 *
 *  Les deux passent par `enfantsDe` et `partDeChaqueEnfant` : la même part
 *  tombe d'une année sur un mois, qu'on la lise ou qu'on l'écrive. Fonctions
 *  PURES, sans base.
 * =============================================================================
 */

import { moisDeLaSemaine, semainesDuMois } from "@/lib/objectifs-hebdo";
import type { Mois } from "@/lib/objectifs-mensuels";
import type { PeriodiciteObjectif } from "@/lib/referentiels";

export type PeriodeObjectif = { periodicite: PeriodiciteObjectif; debut: string };

const deux = (n: number) => String(n).padStart(2, "0");

/** « MOIS:2026-03-01 » : la clé d'une période. */
export const cleSaisie = ({ periodicite, debut }: PeriodeObjectif) => `${periodicite}:${debut}`;

/** L'année d'une période : celle du jeudi pour une semaine. */
export function anneeDeLaPeriode({ periodicite, debut }: PeriodeObjectif): number {
  return periodicite === "SEMAINE" ? moisDeLaSemaine(debut).annee : Number(debut.slice(0, 4));
}

/** Les périodes immédiatement plus fines, dans l'ordre. */
export function enfantsDe({ periodicite, debut }: PeriodeObjectif): PeriodeObjectif[] {
  const annee = Number(debut.slice(0, 4));
  const mois = Number(debut.slice(5, 7));
  switch (periodicite) {
    case "ANNEE":
      return [1, 4, 7, 10].map((m) => ({ periodicite: "TRIMESTRE", debut: `${annee}-${deux(m)}-01` }));
    case "TRIMESTRE":
      return [0, 1, 2].map((d) => ({ periodicite: "MOIS", debut: `${annee}-${deux(mois + d)}-01` }));
    case "MOIS":
      return semainesDuMois({ annee, mois }).map((lundi) => ({ periodicite: "SEMAINE", debut: lundi }));
    case "SEMAINE":
      return [];
  }
}

/** La période immédiatement plus large, `null` pour une année. */
export function parentDe({ periodicite, debut }: PeriodeObjectif): PeriodeObjectif | null {
  switch (periodicite) {
    case "SEMAINE": {
      const { annee, mois } = moisDeLaSemaine(debut);
      return { periodicite: "MOIS", debut: `${annee}-${deux(mois)}-01` };
    }
    case "MOIS": {
      const mois = Number(debut.slice(5, 7));
      return { periodicite: "TRIMESTRE", debut: `${debut.slice(0, 4)}-${deux(mois - ((mois - 1) % 3))}-01` };
    }
    case "TRIMESTRE":
      return { periodicite: "ANNEE", debut: `${debut.slice(0, 4)}-01-01` };
    case "ANNEE":
      return null;
  }
}

/** Une part pour chaque enfant : divisée, arrondie au-dessus. */
export function partDeChaqueEnfant(valeur: bigint, enfants: number): bigint {
  if (enfants <= 0) return valeur;
  const n = BigInt(enfants);
  return (valeur + n - BigInt(1)) / n;
}

/**
 * LE RESTE D'UNE PÉRIODE, DANS SES MOIS LIBRES (23/12/2026) : un objectif
 * PERSONNEL tapé au trimestre ou à l'année doit se RELIRE tel quel — la
 * période vaut la somme de ses mois (règle 38). Ce que comptent déjà les mois
 * figés (passés, ou tapés pour eux-mêmes) est retiré ; le reste se partage
 * EXACTEMENT entre les mois libres, l'unité de plus aux premiers. Ainsi, le
 * 23 décembre, « 24 » sur l'année met dans décembre ce qui manque aux onze
 * mois passés, et l'année se relit 24.
 *
 * `null` : aucun mois libre. `depasse` : les mois figés comptent déjà plus
 * que la valeur tapée — la période ne peut pas valoir moins.
 */
export function repartirLeReste(
  valeur: bigint,
  dejaCompte: bigint,
  libres: readonly number[],
): { mois: number; valeur: bigint }[] | { depasse: bigint } | null {
  const reste = valeur - dejaCompte;
  if (reste < BigInt(0)) return { depasse: dejaCompte };
  if (libres.length === 0) return null;
  const n = BigInt(libres.length);
  const base = reste / n;
  const enPlus = Number(reste % n);
  return libres.map((mois, rang) => ({ mois, valeur: base + (rang < enPlus ? BigInt(1) : BigInt(0)) }));
}

/**
 * LA PART DE CHAQUE MOIS d'une valeur tapée sur un trimestre ou une année :
 * divisée cran par cran (année → trimestres → mois), arrondie au-dessus à
 * chaque cran — la part qu'un mois reçoit dans `resoudreObjectifSociete`. Un
 * mois rend sa propre valeur ; une semaine, rien (le mois ne se recalcule
 * jamais depuis ses semaines, règle 38).
 */
export function partsDesMois(periode: PeriodeObjectif, valeur: bigint): { mois: Mois; valeur: bigint }[] {
  if (periode.periodicite === "SEMAINE") return [];
  if (periode.periodicite === "MOIS") {
    return [{ mois: { annee: Number(periode.debut.slice(0, 4)), mois: Number(periode.debut.slice(5, 7)) }, valeur }];
  }
  const enfants = enfantsDe(periode);
  const part = partDeChaqueEnfant(valeur, enfants.length);
  return enfants.flatMap((enfant) => partsDesMois(enfant, part));
}
