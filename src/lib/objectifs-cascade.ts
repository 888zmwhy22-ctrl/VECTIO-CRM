/**
 * =============================================================================
 *  Les objectifs EN CASCADE (décision de Louis du 09/12/2026)
 * =============================================================================
 *  À CHAQUE NIVEAU : objectif du PÉRIMÈTRE = MA PART PERSO + la somme des
 *  objectifs de périmètre de chaque N-1 — une SOMME AUTOMATIQUE depuis le
 *  23/12/2026 (décision de Louis) : il ne se tape plus, il remonte.
 *
 *  - Le PÉRIMÈTRE d'un N-1 SANS équipe est fixé par son N+1, et par lui seul ;
 *    celui d'un N-1 qui a une équipe est, lui aussi, sa somme.
 *  - La PART PERSO, la personne la choisit (0 permis).
 *  - Sans N-1, le périmètre EST la part perso.
 *  - Une cible venue d'en haut ne vit plus que dans l'objectif de la SOCIÉTÉ
 *    (bandeau) : « 3 non répartis » s'y dit, on enregistre quand même.
 *
 *  L'ENTONNOIR SE DÉDUIT DU R+ : on saisit les R+, le CRM PROPOSE les RT, CV
 *  envoyés, besoins, RDV réalisés, P+ et calls par les taux de la société.
 *  Une valeur SAISIE n'est plus recalculée, et ce qui est en dessous se
 *  propose à partir d'elle.
 *
 *    R+ ← RT ← CV envoyés ← Besoins ← RDV ← { P+, Calls }
 *
 *  Fonctions PURES, sans base : `services/objectifs.ts` et
 *  `services/objectifs-cascade.ts` les appellent.
 * =============================================================================
 */

/** Les colonnes du tableau « Mon périmètre », dans l'ordre. */
export const COLONNES_CASCADE = ["R_PLUS", "RT", "CV_ENVOYE", "BESOIN", "RDV", "P_PLUS", "COLD_CALL"] as const;
export type ColonneCascade = (typeof COLONNES_CASCADE)[number];

export function estColonneCascade(indicateur: string): indicateur is ColonneCascade {
  return (COLONNES_CASCADE as readonly string[]).includes(indicateur);
}

/**
 * Les étapes du bandeau de société, de gauche à droite (décision de Louis du
 * 10/12/2026) : le MÊME sens que « Mon périmètre » — R+ → RT → CV envoyés →
 * Besoins → RDV → P+ → Calls. On lit d'abord ce qu'on vise (le R+), puis ce
 * qu'il faut faire en amont pour l'obtenir.
 */
export const ETAPES_BANDEAU = COLONNES_CASCADE;

/**
 * La transition lue sur la flèche entre deux étapes VOISINES du bandeau. Entre
 * P+ et Calls, c'est « Calls → RDV » : les calls se déduisent du RDV
 * (`deduireEntonnoir`), pas du P+ — la flèche le dit au survol.
 */
export const TRANSITION_ENTRE: Partial<Record<ColonneCascade, TransitionEntonnoir>> = {
  RT: "RT_R_PLUS",
  CV_ENVOYE: "CV_RT",
  BESOIN: "BESOIN_CV",
  RDV: "RDV_BESOIN",
  P_PLUS: "P_PLUS_RDV",
  COLD_CALL: "CALL_RDV",
};

/**
 * Les TAUX de l'entonnoir : `vers` ÷ `de`, en POUR MILLE (règle 27). « 300 »
 * pour RT → R+ = 30 % des RT deviennent des R+. Un taux peut dépasser 1 000
 * (deux CV envoyés par besoin = 2 000) : l'entonnoir business n'est pas une
 * cohorte (règle 21).
 */
export const TRANSITIONS_ENTONNOIR = [
  { valeur: "CALL_RDV", de: "COLD_CALL", vers: "RDV", libelle: "Calls → RDV" },
  { valeur: "P_PLUS_RDV", de: "P_PLUS", vers: "RDV", libelle: "P+ → RDV" },
  { valeur: "RDV_BESOIN", de: "RDV", vers: "BESOIN", libelle: "RDV → Besoins" },
  { valeur: "BESOIN_CV", de: "BESOIN", vers: "CV_ENVOYE", libelle: "Besoins → CV envoyés" },
  { valeur: "CV_RT", de: "CV_ENVOYE", vers: "RT", libelle: "CV envoyés → RT" },
  { valeur: "RT_R_PLUS", de: "RT", vers: "R_PLUS", libelle: "RT → R+" },
] as const;
export type TransitionEntonnoir = (typeof TRANSITIONS_ENTONNOIR)[number]["valeur"];

/**
 * LES TAUX PAR DÉFAUT, quand une société n'a ni taux saisi ni assez
 * d'activité sur six mois pour en calculer un. Dits à Louis à la livraison.
 */
export const TAUX_PAR_DEFAUT: Record<TransitionEntonnoir, number> = {
  CALL_RDV: 50, // 5 % : 20 calls pour un RDV réalisé
  P_PLUS_RDV: 800, // 80 % des P+ sont tenus
  RDV_BESOIN: 300, // 30 % des RDV donnent un besoin
  BESOIN_CV: 2000, // 2 CV envoyés par besoin
  CV_RT: 400, // 40 % des CV envoyés vont en RT
  RT_R_PLUS: 300, // 30 % des RT deviennent des R+
};

/** Un taux réel ne se calcule pas sur moins de faits que cela à l'entrée. */
export const MINIMUM_POUR_UN_TAUX_REEL = 5;

export type SourceTaux = "SAISI" | "REEL" | "DEFAUT";
/**
 * `reelPourMille` : le taux MESURÉ sur la fenêtre, quel que soit le taux
 * retenu — montré sous la cible dans l'onglet Objectifs (23/12/2026). `null`
 * quand l'entrée a moins de `MINIMUM_POUR_UN_TAUX_REEL` faits : pas de mesure,
 * jamais un zéro trompeur. Avec assez d'entrées et aucune sortie, il vaut 0 :
 * c'est alors un vrai résultat.
 */
export type TauxSociete = Record<
  TransitionEntonnoir,
  { pourMille: number; source: SourceTaux; reelPourMille?: number | null }
>;

/**
 * Le taux retenu pour chaque transition : saisi, sinon réel (au moins
 * `MINIMUM_POUR_UN_TAUX_REEL` faits à l'entrée, et au moins un à la sortie),
 * sinon par défaut.
 */
export function retenirTaux(
  saisis: Partial<Record<string, number | null>>,
  comptes: Partial<Record<string, number>> | null,
): TauxSociete {
  const resultat = {} as TauxSociete;
  for (const transition of TRANSITIONS_ENTONNOIR) {
    const de = comptes?.[transition.de] ?? 0;
    const vers = comptes?.[transition.vers] ?? 0;
    const reelPourMille = comptes && de >= MINIMUM_POUR_UN_TAUX_REEL ? Math.round((vers * 1000) / de) : null;
    const saisi = saisis[transition.valeur];
    if (typeof saisi === "number" && saisi > 0) {
      resultat[transition.valeur] = { pourMille: saisi, source: "SAISI", reelPourMille };
      continue;
    }
    if (de >= MINIMUM_POUR_UN_TAUX_REEL && vers > 0) {
      resultat[transition.valeur] = { pourMille: Math.max(1, Math.round((vers * 1000) / de)), source: "REEL", reelPourMille };
      continue;
    }
    resultat[transition.valeur] = { pourMille: TAUX_PAR_DEFAUT[transition.valeur], source: "DEFAUT", reelPourMille };
  }
  return resultat;
}

/** Le taux d'une transition, lu dans un jeu de taux (pour mille). */
const tauxDe = (taux: TauxSociete, transition: TransitionEntonnoir) => taux[transition].pourMille;

/** Combien il en faut EN AMONT pour en avoir `aval` en aval : arrondi au-dessus. */
export function amontNecessaire(aval: bigint, pourMille: number): bigint {
  if (pourMille <= 0) return BigInt(0);
  const numerateur = aval * BigInt(1000);
  const d = BigInt(pourMille);
  return (numerateur + d - BigInt(1)) / d;
}

/**
 * LES TAUX À DOUBLE SENS (décision de Louis du 23/12/2026) : le seul endroit
 * qui passe d'une valeur à un taux et retour (règle 21).
 *
 * - On tape un TAUX : la valeur de l'étape aval (`de`) se déduit de l'étape
 *   amont (`vers`) — `amontNecessaire`, arrondi au-dessus, comme toujours.
 * - On tape une VALEUR : le taux qui y entre se recalcule, `vers ÷ de`, au
 *   pour mille (arrondi au plus proche, jamais sous 1).
 *
 * LE DERNIER TAPÉ FAIT FOI, et rien ne se rebat : une valeur tapée reste
 * telle quelle même si son taux dérivé, relu, en redonnerait une autre à une
 * unité près (3 ÷ 13 = 23,1 % ; 3 ÷ 23,1 % = 12,99, arrondi à 13 — mais même
 * s'il donnait 14, la valeur tapée resterait 13). Aucune boucle : un taux
 * dérivé n'écrit jamais une valeur, et une valeur ne s'écrit que tapée.
 */
export function transitionEntrante(colonne: ColonneCascade): (typeof TRANSITIONS_ENTONNOIR)[number] | null {
  return TRANSITIONS_ENTONNOIR.find((transition) => transition.de === colonne) ?? null;
}

/** Le taux `vers ÷ de` en pour mille ; `null` si l'une des deux est nulle (rien à déduire). */
export function tauxDepuisValeurs(vers: bigint, de: bigint): number | null {
  if (vers <= BigInt(0) || de <= BigInt(0)) return null;
  // Arrondi au plus proche, en entiers (règle 27).
  const pourMille = Number((vers * BigInt(2000) + de) / (de * BigInt(2)));
  return Math.max(1, pourMille);
}

export type ValeurCascade = { valeur: bigint; proposee: boolean };

/**
 * L'ENTONNOIR D'UNE LIGNE : les valeurs SAISIES restent telles quelles ;
 * chaque valeur manquante se propose à partir de l'étape juste en dessous
 * (vers le R+), saisie ou proposée. Sans R+ ni rien en dessous, une étape
 * vide reste vide.
 */
export function deduireEntonnoir(
  saisies: Partial<Record<ColonneCascade, bigint | null>>,
  taux: TauxSociete,
): Partial<Record<ColonneCascade, ValeurCascade>> {
  const resultat: Partial<Record<ColonneCascade, ValeurCascade>> = {};
  const poser = (colonne: ColonneCascade, depuis: ValeurCascade | undefined, transition: TransitionEntonnoir) => {
    const saisie = saisies[colonne];
    if (saisie !== null && saisie !== undefined) {
      resultat[colonne] = { valeur: saisie, proposee: false };
      return;
    }
    if (depuis) resultat[colonne] = { valeur: amontNecessaire(depuis.valeur, tauxDe(taux, transition)), proposee: true };
  };
  const rPlus = saisies.R_PLUS;
  if (rPlus !== null && rPlus !== undefined) resultat.R_PLUS = { valeur: rPlus, proposee: false };
  poser("RT", resultat.R_PLUS, "RT_R_PLUS");
  poser("CV_ENVOYE", resultat.RT, "CV_RT");
  poser("BESOIN", resultat.CV_ENVOYE, "BESOIN_CV");
  poser("RDV", resultat.BESOIN, "RDV_BESOIN");
  poser("P_PLUS", resultat.RDV, "P_PLUS_RDV");
  poser("COLD_CALL", resultat.RDV, "CALL_RDV");
  return resultat;
}

// -----------------------------------------------------------------------------
//  Une cellule : périmètre et part perso
// -----------------------------------------------------------------------------

export type CelluleCascade = {
  perimetre: ValeurCascade | null;
  perso: ValeurCascade | null;
};

/** Ce qui est stocké pour une personne et une colonne, sur un mois ou une semaine. */
export type SaisieCascade = { perimetre: bigint | null; perso: bigint | null };

/** La somme de plusieurs valeurs ; `null` si aucune. Proposée si TOUTES le sont. */
export function sommeCascade(valeurs: readonly (ValeurCascade | null | undefined)[]): ValeurCascade | null {
  const presentes = valeurs.filter((v): v is ValeurCascade => v !== null && v !== undefined);
  if (presentes.length === 0) return null;
  return {
    valeur: presentes.reduce((somme, v) => somme + v.valeur, BigInt(0)),
    proposee: presentes.every((v) => v.proposee),
  };
}

/**
 * LA CASCADE D'UNE PERSONNE, pour toutes les colonnes :
 *
 * - SANS N-1 : le PÉRIMÈTRE est saisi (par son N+1), sinon proposé depuis son
 *   R+ (et ce qui est saisi en dessous) ; la part perso EST le périmètre.
 * - AVEC DES N-1 (décision de Louis du 23/12/2026) : le PÉRIMÈTRE n'est plus
 *   tapé, c'est la SOMME de la part perso et des périmètres des N-1. La part
 *   perso est saisie, sinon proposée par l'entonnoir depuis la part perso de
 *   R+ ; sans l'une ni l'autre, elle est vide (elle compte zéro dans la
 *   somme). Un périmètre tapé avant cette décision reste en base, sans plus
 *   être lu : il ne peut plus diverger de la somme.
 *
 * `n1` : le PÉRIMÈTRE déjà calculé de chaque N-1 direct actif — lui-même une
 * somme s'il a une équipe.
 */
export function calculerCascadePersonne(p: {
  saisies: Partial<Record<ColonneCascade, SaisieCascade>>;
  n1: readonly Partial<Record<ColonneCascade, ValeurCascade | null>>[];
  taux: TauxSociete;
}): Record<ColonneCascade, CelluleCascade> {
  const resultat = {} as Record<ColonneCascade, CelluleCascade>;
  if (p.n1.length === 0) {
    const perimetres = deduireEntonnoir(
      Object.fromEntries(COLONNES_CASCADE.map((c) => [c, p.saisies[c]?.perimetre ?? null])),
      p.taux,
    );
    for (const colonne of COLONNES_CASCADE) {
      const perimetre = perimetres[colonne] ?? null;
      resultat[colonne] = { perimetre, perso: perimetre };
    }
    return resultat;
  }
  const persos = deduireEntonnoir(
    Object.fromEntries(COLONNES_CASCADE.map((c) => [c, p.saisies[c]?.perso ?? null])),
    p.taux,
  );
  for (const colonne of COLONNES_CASCADE) {
    const perso = persos[colonne] ?? null;
    resultat[colonne] = { perimetre: sommeCascade([perso, ...p.n1.map((n1) => n1[colonne])]), perso };
  }
  return resultat;
}

// -----------------------------------------------------------------------------
//  Le badge « Total réparti »
// -----------------------------------------------------------------------------

export type EtatRepartition =
  | { etat: "TOUT_REPARTI" }
  | { etat: "NON_REPARTI"; ecart: number }
  | { etat: "AU_DESSUS"; ecart: number }
  | { etat: "SANS_OBJECTIF" };

/**
 * Le total réparti (part perso + N-1) face à l'objectif du périmètre. Jamais
 * un refus : une phrase, et l'on enregistre quand même.
 */
export function etatRepartition(perimetre: number | null, total: number): EtatRepartition {
  if (perimetre === null) return { etat: "SANS_OBJECTIF" };
  if (total === perimetre) return { etat: "TOUT_REPARTI" };
  return total < perimetre ? { etat: "NON_REPARTI", ecart: perimetre - total } : { etat: "AU_DESSUS", ecart: total - perimetre };
}

/** « 3 R+ non répartis », « 2 R+ au-dessus de l'objectif », « Tout réparti ». */
export function phraseRepartition(etat: EtatRepartition, libelleColonne: string): string | null {
  switch (etat.etat) {
    case "TOUT_REPARTI":
      return "Tout réparti";
    case "NON_REPARTI":
      return `${etat.ecart} ${libelleColonne} non réparti${etat.ecart > 1 ? "s" : ""}`;
    case "AU_DESSUS":
      return `${etat.ecart} ${libelleColonne} au-dessus de l'objectif`;
    case "SANS_OBJECTIF":
      return null;
  }
}

/** La couleur d'une barre d'avancement : vert dès 100 %, orange dès 70 %, rouge en dessous. */
export function tonAvancement(fait: number, objectif: number | null): "succes" | "alerte" | "danger" | "neutre" {
  if (objectif === null || objectif <= 0) return "neutre";
  const ratio = fait / objectif;
  if (ratio >= 1) return "succes";
  if (ratio >= 0.7) return "alerte";
  return "danger";
}

/**
 * Les « têtes » d'une société : les personnes actives rattachées à elle dont
 * le responsable n'y est pas (ou qui n'en ont pas). Leurs périmètres réunis
 * se comparent à l'objectif de la société.
 */
export function tetesDeLaSociete(
  personnes: readonly { id: string; responsableId: string | null; actif: boolean; societes: readonly string[] }[],
  societe: string,
): string[] {
  const parId = new Map(personnes.map((personne) => [personne.id, personne]));
  return personnes
    .filter((personne) => personne.actif && personne.societes.includes(societe))
    .filter((personne) => {
      const responsable = personne.responsableId ? parId.get(personne.responsableId) : undefined;
      return !responsable || !responsable.societes.includes(societe);
    })
    .map((personne) => personne.id);
}
