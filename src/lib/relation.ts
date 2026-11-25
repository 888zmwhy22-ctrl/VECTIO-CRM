/**
 * =============================================================================
 *  La chaîne d'influence d'un compte : niveau de relation (lot « Intelligence
 *  de compte »)
 * =============================================================================
 *  LE NIVEAU DE RELATION SE CALCULE, un seul se DÉCLARE (décision de Louis
 *  du 25/11/2026). « Identifié », « contacté », « rencontré » se lisent dans
 *  les échanges consignés : une valeur saisie à la main finirait fausse le
 *  jour où personne ne la met à jour. Seul « en confiance » est un jugement,
 *  et c'est le seul qu'on écrit (`Contact.relationDeclaree`). On retient le
 *  PLUS ÉLEVÉ des deux : déclarer la confiance ne fait pas oublier un
 *  rendez-vous, et un rendez-vous ne vaut pas confiance.
 *
 *  Fonctions PURES, sans base : la cartographie, le score et « la prochaine
 *  personne à approcher » lisent le même niveau, calculé ici et nulle part
 *  ailleurs (règle 21).
 * =============================================================================
 */

import { ISSUES_APPEL, NIVEAUX_RELATION, type NiveauRelation } from "@/lib/referentiels";

/** Ce qu'il faut d'un échange pour juger la relation. */
export type EchangeRelation = {
  type: string;
  dateActivite: Date;
  etatRendezVous: string | null;
  issueAppel: string | null;
};

const RANG: Record<NiveauRelation, number> = Object.fromEntries(
  NIVEAUX_RELATION.map((niveau, index) => [niveau.valeur, index]),
) as Record<NiveauRelation, number>;

/** Le rang d'un niveau, du plus faible (0) au plus fort. */
export function rangRelation(niveau: NiveauRelation): number {
  return RANG[niveau];
}

/** Le plus élevé de deux niveaux. */
export function niveauLePlusEleve(a: NiveauRelation, b: NiveauRelation): NiveauRelation {
  return RANG[a] >= RANG[b] ? a : b;
}

/** Un appel où personne n'a décroché n'est pas un contact établi. */
const APPEL_DECROCHE = new Set<string>(ISSUES_APPEL.filter((issue) => issue.decroche).map((issue) => issue.valeur));

/**
 * Un rendez-vous a-t-il EU LIEU ? Réalisé, ou — pour un rendez-vous saisi
 * avant le lot 10a, sans état — passé. Un rendez-vous pris, annulé ou non
 * honoré n'est pas une rencontre.
 */
function rencontre(echange: EchangeRelation, maintenant: Date): boolean {
  if (echange.type !== "RDV" && echange.type !== "VISIO") return false;
  if (echange.etatRendezVous) return echange.etatRendezVous === "REALISE";
  return echange.dateActivite <= maintenant;
}

/** Un échange où l'on s'est parlé ou écrit. */
function contacte(echange: EchangeRelation): boolean {
  if (echange.type === "APPEL") return echange.issueAppel === null || APPEL_DECROCHE.has(echange.issueAppel);
  return echange.type === "EMAIL" || echange.type === "LINKEDIN" || echange.type === "SMS"
    || echange.type === "RDV" || echange.type === "VISIO";
}

/**
 * Le niveau de relation d'un contact : calculé sur ses échanges, puis relevé
 * par la confiance déclarée.
 *
 * Un contact qui EXISTE est au moins « identifié » : on sait qui il est. Le
 * niveau « inconnu » ne s'applique qu'à une personne que l'on n'a pas encore
 * nommée — un trou de la carte.
 */
export function niveauRelation(
  echanges: readonly EchangeRelation[],
  relationDeclaree: string | null,
  maintenant: Date,
): NiveauRelation {
  let calcule: NiveauRelation = "IDENTIFIE";
  for (const echange of echanges) {
    if (echange.dateActivite > maintenant && echange.etatRendezVous !== "REALISE") continue;
    if (rencontre(echange, maintenant)) {
      calcule = niveauLePlusEleve(calcule, "RENCONTRE");
    } else if (contacte(echange)) {
      calcule = niveauLePlusEleve(calcule, "CONTACTE");
    }
  }
  return relationDeclaree === "EN_CONFIANCE" ? niveauLePlusEleve(calcule, "EN_CONFIANCE") : calcule;
}

/** La dernière interaction : le dernier échange qui a déjà eu lieu. */
export function derniereInteraction(echanges: readonly EchangeRelation[], maintenant: Date): Date | null {
  let derniere: Date | null = null;
  for (const echange of echanges) {
    if (echange.dateActivite > maintenant) continue;
    if (echange.type === "NOTE") continue;
    if (!derniere || echange.dateActivite > derniere) derniere = echange.dateActivite;
  }
  return derniere;
}
