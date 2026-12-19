/**
 * =============================================================================
 *  Compétences (ISO 9001, 7.2) — les échéances, en fonctions pures
 * =============================================================================
 *  Lot « Qualité ISO 9001 », sous-lot Q3b. Les règles R1 à R12 sont écrites
 *  dans `docs/ISO9001-CORRESPONDANCE.md` (§ C.5) pour être relues par le
 *  conseil RH ; ce fichier en est la seule traduction en code. Les DÉLAIS
 *  sont des réglages (`ParametresQualite`), pas des constantes : la loi
 *  n° 2025-989 a déjà changé ceux d'avant, un accord d'entreprise peut en
 *  fixer d'autres.
 *
 *  RIEN N'EST STOCKÉ (règle 20) : une échéance se recalcule à chaque lecture.
 * =============================================================================
 */

import { addMonths, endOfDay, startOfDay, subMonths } from "date-fns";

export type DelaisEntretien = {
  delaiPremierEntretienMois: number;
  periodiciteEntretienMois: number;
  periodiciteEtatDesLieuxMois: number;
  alerteEntretienAvantMois: number;
};

/** Les valeurs de la loi n° 2025-989, telles que comprises — à confirmer par le conseil RH. */
export const DELAIS_ENTRETIEN_PAR_DEFAUT: DelaisEntretien = {
  delaiPremierEntretienMois: 12,
  periodiciteEntretienMois: 48,
  periodiciteEtatDesLieuxMois: 96,
  alerteEntretienAvantMois: 3,
};

export type EcheanceEntretien =
  | { manque: "DATE_ENTREE" }
  | {
      manque: null;
      type: "PARCOURS" | "ETAT_DES_LIEUX";
      dueLe: Date;
      /** Dans la fenêtre d'alerte (R9) : l'échéance approche, ou elle est passée. */
      alerte: boolean;
      enRetard: boolean;
      /**
       * R11 : un état des lieux dû sans aucune formation NON obligatoire sur
       * la période — le cas qui entraîne l'abondement du CPF. SIGNALÉ, et
       * seulement sur ce que le CRM connaît des formations.
       */
      sansFormation: boolean;
    };

function dernierTenu(entretiens: readonly { type: string; tenuLe: Date }[], types: readonly string[]): Date | null {
  return entretiens
    .filter((entretien) => types.includes(entretien.type))
    .reduce<Date | null>((plusRecent, entretien) => (!plusRecent || entretien.tenuLe > plusRecent ? entretien.tenuLe : plusRecent), null);
}

/**
 * Le prochain entretien dû (R2 à R9, R11).
 *
 *   · R2 : sans date d'entrée, aucun calcul — « date d'entrée à renseigner » ;
 *   · R3 : sans entretien tenu, le premier tombe N mois après l'entrée ;
 *   · R4 et R6 : sinon, une période après le DERNIER entretien tenu, quel
 *     qu'en soit le type (un entretien de reprise repart le décompte) ;
 *   · R5 : l'état des lieux tombe tous les N mois d'ancienneté, comptés après
 *     le dernier état des lieux tenu ; quand il tombe avant ou en même temps
 *     que l'entretien de parcours, c'est lui qui est dû ;
 *   · R8 : un entretien de l'ancien régime, saisi comme « parcours », sert de
 *     point de départ comme les autres.
 */
export function prochainEntretien(
  entreeLe: Date | null,
  entretiens: readonly { type: string; tenuLe: Date }[],
  formations: readonly { debutLe: Date; obligatoire: boolean }[],
  delais: DelaisEntretien,
  maintenant: Date,
): EcheanceEntretien {
  if (!entreeLe) return { manque: "DATE_ENTREE" };
  const entree = startOfDay(entreeLe);

  const dernier = dernierTenu(entretiens, ["PARCOURS", "ETAT_DES_LIEUX", "REPRISE"]);
  const parcoursDu = dernier
    ? addMonths(startOfDay(dernier), delais.periodiciteEntretienMois)
    : addMonths(entree, delais.delaiPremierEntretienMois);

  const dernierEtat = dernierTenu(entretiens, ["ETAT_DES_LIEUX"]);
  const etatDu = addMonths(dernierEtat ? startOfDay(dernierEtat) : entree, delais.periodiciteEtatDesLieuxMois);

  const etat = etatDu.getTime() <= parcoursDu.getTime();
  const dueLe = etat ? etatDu : parcoursDu;
  const aujourdhui = startOfDay(maintenant).getTime();
  const debutPeriode = subMonths(etatDu, delais.periodiciteEtatDesLieuxMois);
  return {
    manque: null,
    type: etat ? "ETAT_DES_LIEUX" : "PARCOURS",
    dueLe,
    alerte: subMonths(dueLe, delais.alerteEntretienAvantMois).getTime() <= aujourdhui,
    enRetard: dueLe.getTime() < aujourdhui,
    sansFormation:
      etat &&
      !formations.some((formation) => !formation.obligatoire && formation.debutLe.getTime() >= debutPeriode.getTime()),
  };
}

/**
 * LA CAMPAGNE DE BILANS (choix du lot, à valider par Louis) : le bilan de
 * l'année Y se fait entre le 1er décembre Y et le 31 janvier Y+1 ; il est en
 * retard ensuite, jusqu'à la campagne suivante. Une personne entrée après le
 * 1er octobre Y n'a pas de bilan pour Y — trois mois ne font pas une année.
 * Une personne SANS date d'entrée n'en a pas non plus : on ne la connaît pas.
 * Une date d'entrée FUTURE est permise (une arrivée prévue) : aucune échéance
 * n'est alors ni en alerte ni en retard.
 */
/**
 * La première campagne tenue dans le CRM : les bilans des années d'avant ont
 * été faits ailleurs, et les réclamer ferait apparaître toute l'entreprise
 * « en retard » le jour où l'on allume la fonction.
 */
export const PREMIERE_CAMPAGNE_BILANS = 2026;

export function bilanAttendu(
  entreeLe: Date | null,
  anneesAvecBilan: readonly number[],
  maintenant: Date,
): { annee: number; echeanceLe: Date; enRetard: boolean } | null {
  const annee = maintenant.getMonth() === 11 ? maintenant.getFullYear() : maintenant.getFullYear() - 1;
  if (annee < PREMIERE_CAMPAGNE_BILANS) return null;
  if (anneesAvecBilan.includes(annee)) return null;
  // Sans date d'entrée, on ne sait pas si la personne était là l'année du
  // bilan : rien n'est réclamé, seule la date est demandée (R2, 19/12/2026).
  if (!entreeLe) return null;
  if (entreeLe.getTime() > new Date(annee, 9, 1).getTime()) return null;
  const echeanceLe = endOfDay(new Date(annee + 1, 0, 31));
  return { annee, echeanceLe, enRetard: maintenant.getTime() > echeanceLe.getTime() };
}

/** L'adresse du dossier RH d'une personne. Ici, et non dans un composant client : une page serveur l'appelle. */
export function adresseDossierRh(personne: { genre: "UTILISATEUR" | "CANDIDAT"; id: string }): string {
  return `/rh/${personne.genre === "UTILISATEUR" ? "collaborateurs" : "consultants"}/${personne.id}`;
}
