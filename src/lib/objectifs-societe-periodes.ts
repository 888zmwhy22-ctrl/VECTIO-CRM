/**
 * =============================================================================
 *  L'objectif d'une SOCIÉTÉ, à toutes les échelles (décision de Louis du
 *  10/12/2026)
 * =============================================================================
 *  L'objectif d'une société se tape dans N'IMPORTE QUELLE VUE — semaine, mois,
 *  trimestre, année — et devient l'objectif de CETTE période. Le reste se
 *  déduit, dans les deux sens :
 *
 *  - VERS LE BAS, on DIVISE : une période sans saisie reçoit la part de la
 *    plus proche période saisie au-dessus d'elle, divisée par le nombre de
 *    ses enfants à chaque cran, arrondie au-dessus (année → 4 trimestres →
 *    3 mois → 4 ou 5 semaines ; une semaine appartient au mois de son jeudi,
 *    `objectifs-hebdo.ts`).
 *  - VERS LE HAUT, on ADDITIONNE : une période qui a des saisies plus fines
 *    sur une étape vaut, pour cette étape, la somme de ses enfants.
 *  - UNE VALEUR TAPÉE PRIME toujours sur une valeur déduite : elle seule est
 *    en noir. Une somme d'enfants tous tapés l'est aussi — elle n'est faite
 *    que de décisions.
 *
 *  Puis, à la période affichée, l'ENTONNOIR (`deduireEntonnoir`) propose les
 *  étapes encore vides depuis le R+ par les taux de la société : la cascade
 *  suit la vue courante.
 *
 *  Fonctions PURES, sans base : `services/objectifs-cascade.ts` charge les
 *  saisies et les taux, puis appelle `resoudreObjectifSociete`. La division
 *  elle-même (enfants, parent, part arrondie au-dessus) est dans
 *  `periodes-objectifs.ts`, que l'objectif PERSONNEL lit aussi.
 * =============================================================================
 */

import {
  COLONNES_CASCADE,
  deduireEntonnoir,
  type ColonneCascade,
  type TauxSociete,
  type ValeurCascade,
} from "@/lib/objectifs-cascade";
import {
  cleSaisie,
  enfantsDe,
  parentDe,
  partDeChaqueEnfant,
  type PeriodeObjectif,
} from "@/lib/periodes-objectifs";

// La division des périodes est COMMUNE à la société et à la personne
// (18/12/2026, règle 21) : elle vit dans `periodes-objectifs.ts`.
export { anneeDeLaPeriode, cleSaisie, enfantsDe, parentDe, partDeChaqueEnfant } from "@/lib/periodes-objectifs";
export type PeriodeSociete = PeriodeObjectif;

/** Les saisies d'une société, par période (`cleSaisie`) puis par étape. */
export type SaisiesSociete = ReadonlyMap<string, Partial<Record<ColonneCascade, bigint>>>;

type Valeurs = Partial<Record<ColonneCascade, bigint>>;

/**
 * L'OBJECTIF D'UNE SOCIÉTÉ SUR UNE PÉRIODE, étape par étape : `valeur` et
 * `proposee` (gris) — `proposee: false` seulement pour une valeur tapée à
 * cette période, ou la somme d'enfants tous tapés. Une étape absente n'a
 * aucun objectif.
 */
export function resoudreObjectifSociete(p: {
  saisies: SaisiesSociete;
  taux: TauxSociete;
  periode: PeriodeSociete;
}): Partial<Record<ColonneCascade, ValeurCascade>> {
  const tape = (periode: PeriodeSociete): Valeurs => p.saisies.get(cleSaisie(periode)) ?? {};

  // Une étape a-t-elle une saisie PLUS FINE que cette période ?
  const memo = new Map<string, Set<ColonneCascade>>();
  const saisiesDessous = (periode: PeriodeSociete): Set<ColonneCascade> => {
    const cle = cleSaisie(periode);
    const connu = memo.get(cle);
    if (connu) return connu;
    const colonnes = new Set<ColonneCascade>();
    for (const enfant of enfantsDe(periode)) {
      for (const colonne of Object.keys(tape(enfant)) as ColonneCascade[]) colonnes.add(colonne);
      for (const colonne of saisiesDessous(enfant)) colonnes.add(colonne);
    }
    memo.set(cle, colonnes);
    return colonnes;
  };

  // `haut` : la part que la période reçoit de la plus proche saisie au-dessus.
  const resoudre = (periode: PeriodeSociete, haut: Valeurs): Partial<Record<ColonneCascade, ValeurCascade>> => {
    const ici = tape(periode);
    const enfants = enfantsDe(periode);
    const dessous = saisiesDessous(periode);
    const aSommer = COLONNES_CASCADE.filter((c) => ici[c] === undefined && dessous.has(c));

    let resultatsEnfants: Partial<Record<ColonneCascade, ValeurCascade>>[] = [];
    if (aSommer.length > 0) {
      const part: Valeurs = {};
      for (const colonne of COLONNES_CASCADE) {
        const explicite = ici[colonne] ?? haut[colonne];
        if (explicite !== undefined) part[colonne] = partDeChaqueEnfant(explicite, enfants.length);
      }
      resultatsEnfants = enfants.map((enfant) => resoudre(enfant, part));
    }

    const base: Valeurs = {};
    const noires = new Set<ColonneCascade>();
    for (const colonne of COLONNES_CASCADE) {
      if (ici[colonne] !== undefined) {
        base[colonne] = ici[colonne];
        noires.add(colonne);
      } else if (aSommer.includes(colonne)) {
        const presents = resultatsEnfants.map((r) => r[colonne]).filter((v): v is ValeurCascade => v !== undefined);
        if (presents.length === 0) continue;
        base[colonne] = presents.reduce((somme, v) => somme + v.valeur, BigInt(0));
        if (presents.length === enfants.length && presents.every((v) => !v.proposee)) noires.add(colonne);
      } else if (haut[colonne] !== undefined) {
        base[colonne] = haut[colonne];
      }
    }
    const entonnoir = deduireEntonnoir(base, p.taux);
    const resultat: Partial<Record<ColonneCascade, ValeurCascade>> = {};
    for (const colonne of COLONNES_CASCADE) {
      const cellule = entonnoir[colonne];
      if (cellule) resultat[colonne] = { valeur: cellule.valeur, proposee: !noires.has(colonne) };
    }
    return resultat;
  };

  // Les parts tombent de l'année jusqu'à la période demandée.
  const chaine: PeriodeSociete[] = [];
  for (let courante: PeriodeSociete | null = parentDe(p.periode); courante; courante = parentDe(courante)) chaine.unshift(courante);
  let haut: Valeurs = {};
  for (const ancetre of chaine) {
    const ici = tape(ancetre);
    const n = enfantsDe(ancetre).length;
    const part: Valeurs = {};
    for (const colonne of COLONNES_CASCADE) {
      const explicite = ici[colonne] ?? haut[colonne];
      if (explicite !== undefined) part[colonne] = partDeChaqueEnfant(explicite, n);
    }
    haut = part;
  }
  return resoudre(p.periode, haut);
}
