/**
 * =============================================================================
 *  L'entonnoir business — quelle marche, pour quel échange
 * =============================================================================
 *  Cold call → P+ → RDV → RT → R+ → D+ (docs/VISION.md, section 3 bis).
 *
 *  Ce fichier ne décide que des TROIS PREMIÈRES marches, celles qui viennent
 *  d'un échange consigné. Les trois suivantes se déduisent des
 *  positionnements et des missions.
 *
 *  AUCUNE REQUÊTE ICI, comme dans `perimetre.ts` et `missions.ts` : la règle
 *  reçoit ce qu'elle doit savoir et renvoie une marche. Elle se teste donc
 *  sans base de données, et c'est le service qui va lire le statut du compte.
 * =============================================================================
 */

import type { EtapeBusiness } from "@/lib/referentiels";

/**
 * Statuts de compte qui font de lui un CLIENT pour l'entonnoir.
 *
 * « Client inactif » en fait partie, et c'est voulu : il a déjà travaillé
 * avec nous, le rendez-vous n'est pas une première rencontre. Compter un P+
 * là-dessus gonflerait la prospection d'un contact qui n'en est pas une.
 */
const STATUTS_CLIENT: readonly string[] = ["CLIENT", "CLIENT_INACTIF"];

export function estClient(statutCompte: string | null | undefined): boolean {
  return statutCompte ? STATUTS_CLIENT.includes(statutCompte) : false;
}

/**
 * La marche d'entonnoir d'un échange, ou `null` s'il n'en est pas une.
 *
 * TROIS RÈGLES, et rien d'autre :
 *
 *   1. Un échange avec un CANDIDAT n'est jamais une marche business. C'est du
 *      recrutement, qui a son propre entonnoir.
 *   2. Un RENDEZ-VOUS (sur place ou en visio) vaut P+ chez un prospect, RDV
 *      chez un client. Le BM saisit « rendez-vous », l'outil tranche.
 *   3. Un APPEL SORTANT chez un compte qui n'est pas client est un COLD CALL.
 *      Un appel sortant à un client n'en est pas un : il n'y a plus rien à
 *      ouvrir. Un appel ENTRANT non plus — ce n'est pas nous qui prospectons.
 *
 * Un compte inconnu (échange sur un contact sans entreprise) est traité comme
 * un prospect : c'est le cas le plus fréquent en prospection pure, et c'est
 * l'hypothèse qui ne fait pas disparaître la marche de l'entonnoir.
 */
export function etapeBusinessDe(echange: {
  type: string;
  sens: string | null | undefined;
  statutCompte: string | null | undefined;
  /** Vrai si l'échange porte sur un candidat. */
  surUnCandidat: boolean;
}): EtapeBusiness | null {
  if (echange.surUnCandidat) return null;

  if (echange.type === "RDV" || echange.type === "VISIO") {
    return estClient(echange.statutCompte) ? "RDV" : "P_PLUS";
  }

  if (echange.type === "APPEL" && echange.sens === "SORTANT" && !estClient(echange.statutCompte)) {
    return "COLD_CALL";
  }

  return null;
}

/**
 * Les marches qui exigent un compte rendu ET une prochaine action datée
 * (section 3 bis). Un cold call, lui, se saisit en deux clics : l'exiger
 * ferait renoncer à le consigner, et l'entonnoir perdrait sa première marche.
 */
const ETAPES_EXIGEANTES: readonly string[] = ["P_PLUS", "RDV"];

export function exigeCompteRenduEtAction(etape: string | null): boolean {
  return etape !== null && ETAPES_EXIGEANTES.includes(etape);
}
