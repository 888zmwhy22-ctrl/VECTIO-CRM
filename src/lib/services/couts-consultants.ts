/**
 * =============================================================================
 *  Service — La table unique des coûts d'un consultant (08/12/2026)
 * =============================================================================
 *  UN SEUL CALCUL DU COÛT JOURNALIER CALCULÉ D'UN CONSULTANT (décision de
 *  Louis, point 7 de la nuit du 08/12). Avant, quatre endroits le
 *  recalculaient chacun : la fiche mission, la fiche consultant, les tableaux
 *  de bord et l'espace Finance (via les coûts « visibles »), et la marge
 *  réelle des objectifs et du variable. Ils le lisent désormais tous ici.
 *
 *  LA TABLE : une personne × un moment → son coût journalier (`CoutJournalier`,
 *  en centimes, ou la raison pour laquelle il est inconnu). Rien n'est
 *  stocké (règle 20) : la table se calcule à la lecture, depuis les mêmes
 *  données qu'avant — contrat, salaire et son historique au journal, TJM
 *  d'achat, versions des paramètres financiers.
 *
 *  DEUX MOMENTS, ET CE N'EST PAS DEUX CALCULS : la question n'est pas la même.
 *    · `{ aujourdhui }` — « que coûte-t-il AUJOURD'HUI ? » : le salaire actuel
 *      et les paramètres EN VIGUEUR ce jour (`parametresEnVigueur`). C'est ce
 *      que lisent la fiche mission, la fiche consultant, les tableaux de bord
 *      et le prévu de l'espace Finance.
 *    · `{ mois }` — « que coûtait-il CE MOIS-LÀ ? » : le salaire relu au
 *      journal à la fin du mois (`salaireAuMois`) et les paramètres du premier
 *      jour (`parametresPourLeMois`), pour qu'aucun changement ultérieur ne
 *      refasse un mois passé (règle 18, décision du 02/12/2026). C'est ce que
 *      lisent la marge réelle des objectifs et le variable.
 *  Les deux passent par la même fonction pure, `coutJournalierDe`
 *  (`src/lib/cout-employeur.ts`), et ne diffèrent que par la date qu'on lui
 *  donne : aucun chiffre affiché n'a changé en les réunissant.
 *
 *  CE SERVICE NE DÉCIDE PAS QUI VOIT : il calcule. La règle 19 (un coût
 *  calculé dit presque le salaire) reste chez ses lecteurs, qui la tiennent
 *  de `visibiliteFinanciere` — sans contexte, il n'entre pas au catalogue
 *  d'API (règle 22).
 * =============================================================================
 */

import { db } from "@/lib/db";
import { coutJournalierDe, parametresEnVigueur, parametresPourLeMois, salaireAuMois, type CoutJournalier } from "@/lib/cout-employeur";
import { bornesDuMois } from "@/lib/finance";
import type { Mois } from "@/lib/finance/valeurs";
import { cleJour } from "@/lib/periodes";
import { lireVersionsParametresFinanciers } from "@/lib/services/parametres-financiers";

/** Le moment d'un coût : aujourd'hui, ou un mois donné. */
export type MomentDuCout = { aujourdhui: Date } | { mois: Mois };

/** Ce que le calcul lit d'une personne. */
export type PersonnePourCout = {
  id: string;
  propositionContrat: string | null;
  typeContrat: string | null;
  salaireAnnuelCentimes: number | null;
  propositionTjm: number | null;
};

export type TableDesCouts = {
  /** Le coût journalier d'une personne de la table, au moment demandé. */
  coutJournalier(candidatId: string, moment: MomentDuCout): CoutJournalier;
};

const SELECTION_PERSONNE = {
  id: true,
  propositionContrat: true,
  typeContrat: true,
  salaireAnnuelCentimes: true,
  propositionTjm: true,
} as const;

/**
 * LA TABLE DES COÛTS de ces personnes. `personnes` : celles qu'un lecteur a
 * déjà lues (avec au moins `SELECTION_PERSONNE`), pour ne pas les relire ;
 * sinon la table les lit elle-même. L'historique des salaires n'est lu que si
 * un moment `{ mois }` est demandé (`avecHistorique`).
 */
export async function lireTableDesCouts(
  candidatIds: readonly string[],
  options: { personnes?: readonly PersonnePourCout[]; avecHistorique?: boolean } = {},
): Promise<TableDesCouts> {
  const ids = [...new Set(candidatIds)];
  const [personnes, versions, historique] = await Promise.all([
    options.personnes ?? (ids.length === 0 ? [] : db.candidat.findMany({ where: { id: { in: ids } }, select: SELECTION_PERSONNE })),
    lireVersionsParametresFinanciers(),
    options.avecHistorique && ids.length > 0
      ? db.journalModification.findMany({
          where: { objet: "CANDIDAT", objetId: { in: ids }, champ: "salaireAnnuelCentimes" },
          select: { objetId: true, ancienneValeur: true, nouvelleValeur: true, creeLe: true },
        })
      : [],
  ]);

  const parId = new Map(personnes.map((personne) => [personne.id, personne]));
  // Une valeur du journal est un TEXTE : seul un entier de centimes compte.
  const centimes = (texte: string | null): number | null => {
    const valeur = texte === null ? null : Number(texte);
    return valeur !== null && Number.isInteger(valeur) ? valeur : null;
  };
  const salaires = new Map<string, { le: Date; centimes: number | null; avant: number | null }[]>();
  for (const ligne of historique) {
    salaires.set(ligne.objetId, [
      ...(salaires.get(ligne.objetId) ?? []),
      { le: ligne.creeLe, centimes: centimes(ligne.nouvelleValeur), avant: centimes(ligne.ancienneValeur) },
    ]);
  }

  return {
    coutJournalier(candidatId, moment) {
      const personne = parId.get(candidatId);
      if (!personne) return { connu: false, raison: "CONTRAT_INCONNU" };
      if ("aujourdhui" in moment) {
        return coutJournalierDe(personne, parametresEnVigueur(versions, cleJour(moment.aujourdhui)));
      }
      const { debut, fin } = bornesDuMois(moment.mois);
      return coutJournalierDe(
        { ...personne, salaireAnnuelCentimes: salaireAuMois(salaires.get(candidatId) ?? [], personne.salaireAnnuelCentimes, fin) },
        parametresPourLeMois(versions, cleJour(debut)),
      );
    },
  };
}
