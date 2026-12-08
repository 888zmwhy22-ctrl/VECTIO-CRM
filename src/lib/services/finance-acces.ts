/**
 * =============================================================================
 *  Service — Qui lit et qui écrit dans l'espace Finance
 * =============================================================================
 *  Lot 0 (08/12/2026, décision de Louis) : la saisie des CRA, des factures,
 *  des règlements et des créances a été SUPPRIMÉE du CRM. Ne restent que les
 *  deux portes dont les charges ont besoin, et la comparaison d'un numéro de
 *  facture qu'une future lecture de Qonto utilise (`finance-synchro.ts`).
 *  Les tables `cra_mensuels` et `factures_clients` restent : Payfit et Qonto,
 *  en sommeil, les rempliront en LECTURE seule (règle 26).
 * =============================================================================
 */

import { refusFonctionEteinte } from "@/lib/interrupteurs";
import type { Contexte } from "@/lib/services/contexte";
import { aLaPermission, refusSansDirection } from "@/lib/services/droits";

/**
 * LIRE N'EST PAS SAISIR (correction du 07/12/2026) : lire les charges demande
 * ce que demande l'espace Finance qui les affiche (`VOIR_FINANCE`) ; en « voir
 * comme » un Founder, la page reste lisible.
 */
export function refusLecture(contexte: Contexte) {
  // Lot C : les charges détaillées sont à la Direction.
  return refusFonctionEteinte("ESPACE_FINANCE") ?? refusSansDirection(contexte);
}

/**
 * La page peut-elle proposer d'écrire ? La permission ET hors « voir comme » —
 * le service refuserait de toute façon (règle 15), l'écran ne promet pas ce
 * qui serait refusé.
 */
export function peutSaisirFinance(contexte: Contexte): boolean {
  return !contexte.observateur && aLaPermission(contexte, "SAISIR_FINANCE");
}

/** Un numéro de facture comparé sans casse ni espaces : « fa-2026 12 » = « FA-202612 ». */
export function numeroNormalise(numero: string): string {
  return numero.replace(/\s+/g, "").toUpperCase();
}
