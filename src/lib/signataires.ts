/**
 * =============================================================================
 *  Qui signe un document généré — règles PURES (décision de Louis du 09/12/2026)
 * =============================================================================
 *  Le signataire n'est plus « la personne qui clique sur Générer ». Il se
 *  LIT dans des données réglées sans livraison, et se recalcule à chaque
 *  génération — un document déjà généré, lui, ne change pas :
 *
 *    · ce qui ENGAGE la société (contrat de sous-traitance, avenants, et la
 *      clause « représenté par … » de la PTF) : le REPRÉSENTANT LÉGAL de la
 *      société, réglé dans Administration › Organigramme (coordonnées légales
 *      de chaque société, règle 51) ;
 *    · la PTF et l'ordre de mission : le MANAGER du BM en charge — son n+1
 *      actif dans l'organigramme, ou le BM lui-même s'il est en haut de la
 *      pyramide —, SAUF si ce manager a délégué sa signature à l'un de ses
 *      N-1 directs (`delegationSignatureAId`, réglé par personne dans
 *      Administration › Utilisateurs). Un BM sans délégation ne signe pas ;
 *    · l'entretien annuel et l'entretien professionnel : le manager du
 *      consultant (`Candidat.managerId`), même règle de délégation.
 *
 *  UNE DÉLÉGATION NE VAUT QUE SI ELLE TIENT ENCORE : le délégataire doit être
 *  actif ET toujours un N-1 DIRECT de qui délègue. Un départ ou un
 *  changement de rattachement la fait tomber d'elle-même, sans écriture :
 *  la signature revient au manager (règle 20, rien ne se réveille).
 * =============================================================================
 */

import { ascendantsDe, type MaillonPyramide } from "@/lib/point-hebdo";

export type PersonneSignature = MaillonPyramide & {
  prenom: string;
  nom: string;
  delegationSignatureAId: string | null;
};

export type Signataire = {
  id: string;
  /** « Louis DUBARRY » : prénom, puis nom en capitales, comme les modèles l'écrivent. */
  nom: string;
  /** Quand quelqu'un signe par délégation : le manager qui la lui a donnée. */
  parDelegationDe: { id: string; nom: string } | null;
};

export function nomDeSignature(personne: { prenom: string; nom: string }): string {
  return [personne.prenom, personne.nom.toLocaleUpperCase("fr-FR")].filter(Boolean).join(" ");
}

/**
 * Le délégataire d'un manager, s'il tient encore : actif, et N-1 DIRECT du
 * manager. Sinon `null` — et c'est le manager qui signe.
 */
export function delegataireDe(manager: PersonneSignature, parId: ReadonlyMap<string, PersonneSignature>): PersonneSignature | null {
  if (!manager.delegationSignatureAId) return null;
  const delegataire = parId.get(manager.delegationSignatureAId);
  if (!delegataire || !delegataire.actif || delegataire.responsableId !== manager.id) return null;
  return delegataire;
}

/** Le manager lui-même, ou son délégataire. `null` si le manager n'est pas actif. */
export function signataireDeLaLigne(managerId: string | null, parId: ReadonlyMap<string, PersonneSignature>): Signataire | null {
  if (!managerId) return null;
  const manager = parId.get(managerId);
  if (!manager || !manager.actif) return null;
  const delegataire = delegataireDe(manager, parId);
  if (delegataire) {
    return { id: delegataire.id, nom: nomDeSignature(delegataire), parDelegationDe: { id: manager.id, nom: nomDeSignature(manager) } };
  }
  return { id: manager.id, nom: nomDeSignature(manager), parDelegationDe: null };
}

/**
 * Le manager d'un BM : son premier ascendant ACTIF (un n+1 désactivé cède au
 * suivant, comme pour le point hebdo) ; `null` s'il n'a personne au-dessus.
 */
export function managerDuBm(bmId: string, parId: ReadonlyMap<string, PersonneSignature>): string | null {
  const bm = parId.get(bmId);
  if (!bm) return null;
  // Décision de Louis du 09/12/2026 : un BM sans manager actif au-dessus de
  // lui ne signe pas lui-même — c'est le représentant légal de la société
  // (`signataireDuDocument`, services/signataires.ts).
  return ascendantsDe(bmId, parId).find((id) => parId.get(id)?.actif) ?? null;
}

/** PTF et ordre de mission : le manager du BM en charge, ou son délégataire. */
export function signataireDuBm(bmId: string | null, parId: ReadonlyMap<string, PersonneSignature>): Signataire | null {
  if (!bmId) return null;
  return signataireDeLaLigne(managerDuBm(bmId, parId), parId);
}

/**
 * Entretiens d'un consultant : son manager (ou, désactivé, le premier actif
 * au-dessus de lui), ou son délégataire.
 */
export function signataireDuConsultant(managerId: string | null, parId: ReadonlyMap<string, PersonneSignature>): Signataire | null {
  if (!managerId) return null;
  const manager = parId.get(managerId);
  if (!manager) return null;
  const actif = manager.actif ? manager.id : (ascendantsDe(managerId, parId).find((id) => parId.get(id)?.actif) ?? null);
  return signataireDeLaLigne(actif, parId);
}

/**
 * « présidente » dans une phrase (« représenté par …, en tant que
 * présidente ») : la qualité telle que saisie, première lettre en minuscule.
 */
export function qualiteDansUnePhrase(qualite: string | null): string | null {
  const propre = qualite?.trim();
  if (!propre) return null;
  return propre.charAt(0).toLocaleLowerCase("fr-FR") + propre.slice(1);
}
