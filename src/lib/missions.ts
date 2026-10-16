/**
 * =============================================================================
 *  Missions — marge et échéances (calculs purs)
 * =============================================================================
 *  Comme `archivage.ts`, `entite.ts` et `perimetre.ts` : aucune requête, aucune
 *  dépendance à Next.js. Rien que des calculs, utilisables par les services
 *  comme par les pages, et testables sans base de données.
 *
 *  LA MARGE EST LE CHIFFRE LE PLUS REGARDÉ DU CRM. Elle est donc calculée ICI,
 *  à un seul endroit : l'écran, l'API et l'assistant IA du lot 6 doivent
 *  annoncer le même nombre. Une marge recalculée dans un composant finirait
 *  par diverger d'un arrondi, et personne ne saurait lequel croire.
 * =============================================================================
 */

import { STATUTS_MISSION, type StatutMission } from "@/lib/referentiels";

/**
 * Statuts qui pèsent dans le prévisionnel : une mission « À démarrer » compte
 * dans le CA à venir (section 3 bis de la vision), une mission en cours dans
 * le CA réalisé. Terminée ou annulée, elle ne compte plus pour l'avenir.
 */
export const STATUTS_MISSION_ACTIFS: readonly string[] = ["A_DEMARRER", "EN_COURS"];

/** Vrai si la mission produit encore, ou produira. */
export function estActive(statut: string): boolean {
  return STATUTS_MISSION_ACTIFS.includes(statut);
}

export type Marge = {
  /** Marge journalière en euros, ou `null` si le coût n'est pas connu. */
  parJour: number | null;
  /** Part du TJM vendu qui reste en marge, en %. */
  pourcent: number | null;
  /**
   * Vrai quand le coût n'est pas encore renseigné. À distinguer d'une marge de
   * zéro : « inconnue » appelle une saisie, « nulle » appelle une négociation.
   */
  coutInconnu: boolean;
};

/**
 * Marge d'une mission : TJM vendu − coût journalier complet (glossaire de
 * `docs/VISION.md`).
 *
 * UNE MARGE NÉGATIVE N'EST PAS UNE ERREUR et n'est donc pas ramenée à zéro :
 * elle arrive (un consultant coûteux placé pour garder un client), et c'est
 * exactement ce qu'un tableau de bord doit montrer.
 */
export function calculerMarge(mission: {
  tjmVendu: number | null;
  coutJournalier: number | null;
}): Marge {
  const { tjmVendu, coutJournalier } = mission;

  if (coutJournalier === null || coutJournalier === undefined || tjmVendu === null) {
    return { parJour: null, pourcent: null, coutInconnu: true };
  }

  const parJour = tjmVendu - coutJournalier;
  return {
    parJour,
    // Un TJM vendu à zéro ne permet aucun pourcentage : on ne divise pas.
    pourcent: tjmVendu === 0 ? null : Math.round((parJour / tjmVendu) * 100),
    coutInconnu: false,
  };
}

/**
 * Marge cumulée d'un ensemble de missions, par jour.
 *
 * LES MISSIONS AU COÛT INCONNU SONT COMPTÉES À PART, jamais à zéro : un total
 * qui les inclurait silencieusement afficherait une marge flatteuse et fausse.
 * L'écran peut alors dire « 1 240 €/j sur 8 missions, 2 au coût non renseigné ».
 */
export function cumulerMarges(
  missions: readonly { tjmVendu: number | null; coutJournalier: number | null }[],
): { tjmVendu: number; marge: number; sansCout: number } {
  let tjm = 0;
  let marge = 0;
  let sansCout = 0;

  for (const mission of missions) {
    tjm += mission.tjmVendu ?? 0;
    const calcul = calculerMarge(mission);
    if (calcul.coutInconnu) sansCout += 1;
    else marge += calcul.parJour ?? 0;
  }

  return { tjmVendu: tjm, marge, sansCout };
}

/**
 * La date de fin qui fait foi : celle du dernier renouvellement SIGNÉ, sinon
 * celle de la mission.
 *
 * POURQUOI « SIGNÉ » SEULEMENT : les alertes de fin de mission (90 / 60 / 30
 * jours) servent à déclencher la négociation du renouvellement. Les faire
 * taire sur un avenant en cours de discussion reviendrait à supprimer
 * l'alerte au moment précis où elle est utile.
 */
export function finQuiFaitFoi(mission: {
  finPrevueLe: Date | null;
  renouvellements?: readonly { finPrevueLe: Date; signeLe: Date | null }[];
}): Date | null {
  const signes = (mission.renouvellements ?? []).filter(
    (renouvellement) => renouvellement.signeLe !== null,
  );
  if (signes.length === 0) return mission.finPrevueLe;

  const plusLointaine = signes.reduce((tardive, renouvellement) =>
    renouvellement.finPrevueLe > tardive.finPrevueLe ? renouvellement : tardive,
  ).finPrevueLe;

  // Un avenant ne raccourcit pas une mission : on garde la date la plus
  // lointaine entre la mission et ses avenants signés.
  if (!mission.finPrevueLe) return plusLointaine;
  return plusLointaine > mission.finPrevueLe ? plusLointaine : mission.finPrevueLe;
}

/** Libellé court d'un statut, pour les messages de service. */
export function libelleStatutMission(statut: StatutMission | string): string {
  return STATUTS_MISSION.find((entree) => entree.valeur === statut)?.libelle ?? statut;
}
