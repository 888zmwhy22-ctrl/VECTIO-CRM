/**
 * =============================================================================
 *  Flunter — le compte rendu d'un envoi fait de plusieurs lots
 * =============================================================================
 *  Correctif du 14/12/2026 : une liste part à Flunter en lots, une requête
 *  chacun (`envoyerListeAFlunter`, `depuis`). L'écran les enchaîne et montre
 *  UN compte rendu : celui-ci, la somme des lots. Les écartés s'ajoutent —
 *  le service ne nomme ceux de la liste (opposés, sans numéro français)
 *  qu'au premier lot, donc personne n'est compté deux fois.
 *
 *  Fonctions PURES, sans base ni réseau.
 * =============================================================================
 */

export type BilanDeLot = {
  campagneCreee: boolean;
  ajoutes: number;
  dejaPresents: number;
  retires: number;
  ecartes: { repere: string; motif: string; code?: string }[];
  interrompu: boolean;
  arret: string | null;
  total: number;
  suivant: number | null;
  contextesEcrits: number;
  champsCrees: string[];
  messageContexte: string | null;
  /** Lot « Listes par BM » 2 : la campagne du BM de la liste, et la consigne si Flunter ne l'a pas prise. */
  campagneDuBm?: { bm: string; consigne: string | null };
};

/** Ajoute un lot au compte rendu des précédents (`null` au premier). */
export function cumulerLots(avant: BilanDeLot | null, lot: BilanDeLot): BilanDeLot {
  if (!avant) return lot;
  return {
    campagneCreee: avant.campagneCreee || lot.campagneCreee,
    ajoutes: avant.ajoutes + lot.ajoutes,
    dejaPresents: avant.dejaPresents + lot.dejaPresents,
    retires: avant.retires + lot.retires,
    ecartes: [...avant.ecartes, ...lot.ecartes],
    interrompu: lot.interrompu,
    arret: lot.arret,
    // La liste se relit à chaque lot : le total le plus récent fait foi.
    total: lot.total,
    suivant: lot.suivant,
    contextesEcrits: avant.contextesEcrits + lot.contextesEcrits,
    champsCrees: [...new Set([...avant.champsCrees, ...lot.champsCrees])],
    messageContexte: lot.messageContexte ?? avant.messageContexte,
    ...(lot.campagneDuBm || avant.campagneDuBm ? { campagneDuBm: lot.campagneDuBm ?? avant.campagneDuBm } : {}),
  };
}

/** Combien de contacts de la liste sont traités, pour « 300 sur 1 120 ». */
export function contactsTraites(bilan: BilanDeLot): number {
  return bilan.suivant === null ? bilan.total : Math.min(bilan.suivant, bilan.total);
}

/** Les groupes du bilan, dans l'ordre de l'écran : les deux garanties de Louis d'abord (21/12/2026). */
const GROUPES_ECARTES: readonly { code: string; titre: string }[] = [
  { code: "CAMPAGNE_AILLEURS", titre: "Déjà dans une autre campagne Flunter" },
  { code: "DEJA_RENCONTRE", titre: "Déjà rencontrés" },
  // 21/12/2026 (règle 96) : la zone d'un autre BM.
  { code: "TERRITOIRE", titre: "Dans la zone d'un autre Business Manager" },
  { code: "OPPOSE", titre: "Opposés au démarchage" },
  { code: "NUMERO", titre: "Sans numéro français" },
  { code: "REFUS_FLUNTER", titre: "Refusés par Flunter" },
];

export type GroupeEcartes = { code: string; titre: string; ecartes: BilanDeLot["ecartes"] };

/**
 * Les écartés GROUPÉS par raison : chaque groupe a son titre et son nombre,
 * chaque contact reste nommé avec son motif. Un écarté sans code (ancien
 * format) va dans « Autres ». Pure.
 */
export function grouperEcartes(ecartes: BilanDeLot["ecartes"]): GroupeEcartes[] {
  const connus = new Set(GROUPES_ECARTES.map((g) => g.code));
  const groupes = GROUPES_ECARTES.map((g) => ({ ...g, ecartes: ecartes.filter((e) => e.code === g.code) }));
  groupes.push({ code: "AUTRES", titre: "Autres", ecartes: ecartes.filter((e) => !e.code || !connus.has(e.code)) });
  return groupes.filter((g) => g.ecartes.length > 0);
}
