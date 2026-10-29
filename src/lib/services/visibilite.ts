/**
 * =============================================================================
 *  Ce que chacun a le droit de VOIR
 * =============================================================================
 *  DEUX QUESTIONS, DEUX FONCTIONS, ET PAS UNE DE PLUS. Le lot 8 répond ici, et
 *  seulement ici, à deux questions que cinq services se posaient chacun dans
 *  son coin :
 *
 *    1. « cette personne est-elle visible ? » — le vivier des disponibles est
 *       commun ; quelqu'un EN MISSION ne se voit que dans le périmètre de sa
 *       mission ;
 *    2. « cette donnée financière est-elle visible ? » — salaire, TJM d'achat,
 *       prétention : la permission ne suffit pas, il faut AUSSI que la fiche
 *       soit dans le périmètre de qui regarde.
 *
 *  POURQUOI UN SEUL ENDROIT. La règle recopiée dans `candidats.ts`,
 *  `consultants.ts`, `pilotage.ts`, `explorateur.ts` et `journal.ts` finirait
 *  par diverger, et un écart de visibilité ne se voit pas : personne ne
 *  s'étonne de ne PAS voir un montant. On ne découvrirait le trou qu'en
 *  découvrant que quelqu'un a vu ce qu'il ne devait pas.
 *
 *  LE JOURNAL EST LE PIÈGE LE PLUS DISCRET. Masquer un salaire sur la fiche ne
 *  sert à rien si l'historique affiche « Rémunération : 48 → 52 » : c'est la
 *  même donnée, racontée autrement. `lireJournal` passe donc par ces mêmes
 *  fonctions, et les exports comme l'API aussi — tout ce qui sort du CRM sort
 *  par un service, et aucun service ne décide seul.
 * =============================================================================
 */

import type { Perimetre } from "@/lib/perimetre";
import type { Contexte } from "@/lib/services/contexte";
import {
  estDansSonPerimetre,
  estSienne,
  peutVoirCouts,
  type FicheProtegee,
} from "@/lib/services/droits";
import { perimetreDe } from "@/lib/services/perimetre";

/**
 * Le verdict sur les données financières, préparé une fois pour une requête.
 *
 * ON LE FABRIQUE, PUIS ON L'INTERROGE : le périmètre coûte une requête, et une
 * liste de deux cents consultants ne doit pas en déclencher deux cents.
 */
export type VisibiliteFinanciere = {
  /** Vrai si la permission est accordée, périmètre non compris. */
  readonly permise: boolean;
  /** Vrai si CETTE fiche-ci montre ses montants à qui regarde. */
  pour(fiche: FicheProtegee | undefined): boolean;
  /** La valeur, ou `null` si elle doit rester masquée. */
  masquer<T>(valeur: T, fiche?: FicheProtegee): T | null;
};

export function visibiliteFinanciere(
  contexte: Contexte,
  perimetre: Perimetre,
): VisibiliteFinanciere {
  const permise = peutVoirCouts(contexte);

  function pour(fiche: FicheProtegee | undefined): boolean {
    if (!permise) return false;
    // Portée « tout le groupe » : aucun périmètre à calculer, et c'est la
    // seule façon de voir les coûts d'une équipe qu'on n'encadre pas.
    if (contexte.habilitation.portee === "GROUPE") return true;
    // Une fiche SANS PORTEUR ne montre rien à personne hors du groupe. Le cas
    // existe — un consultant dont l'ingénieur d'affaires est parti — et
    // l'ouvrir à tous serait exactement l'inverse de ce qu'on cherche.
    if (!fiche) return false;
    return estSienne(contexte, fiche) || estDansSonPerimetre(perimetre, fiche);
  }

  return {
    permise,
    pour,
    masquer<T>(valeur: T, fiche?: FicheProtegee): T | null {
      return pour(fiche) ? valeur : null;
    },
  };
}

/** Même chose, en calculant le périmètre : à appeler UNE fois par requête. */
export async function visibiliteFinanciereDe(
  contexte: Contexte,
): Promise<VisibiliteFinanciere> {
  return visibiliteFinanciere(contexte, await perimetreDe(contexte));
}

/**
 * Une personne du vivier est-elle visible ?
 *
 * LE VIVIER DES DISPONIBLES EST COMMUN, et c'est un choix de métier : savoir
 * qu'un développeur est libre n'est pas une information commerciale, c'est ce
 * qui évite de le proposer deux fois ou de le rater. Dès qu'il est EN MISSION,
 * en revanche, son dossier appartient à l'affaire — et l'affaire a un
 * périmètre.
 *
 * `missions` est la liste des porteurs de ses missions en cours, déjà lue par
 * l'appelant : cette fonction ne fait aucune requête, comme `droits.ts`.
 */
export function personneVisible(
  contexte: Contexte,
  perimetre: Perimetre,
  personne: { statut?: string | null; proprietaireId?: string | null },
  porteursDesMissions: readonly (string | null | undefined)[] = [],
): boolean {
  if (contexte.habilitation.portee === "GROUPE") return true;

  // Disponible : vivier commun. C'est le statut qui tranche, pas la présence
  // d'une mission passée — quelqu'un dont la mission s'est terminée est de
  // nouveau disponible, et doit redevenir visible de tous.
  const enMission = porteursDesMissions.length > 0;
  if (!enMission) return true;

  const fiche: FicheProtegee = { proprietaireId: personne.proprietaireId ?? null };
  if (estSienne(contexte, fiche) || estDansSonPerimetre(perimetre, fiche)) return true;

  return porteursDesMissions.some((porteurId) =>
    estDansSonPerimetre(perimetre, { proprietaireId: porteurId ?? null }),
  );
}
