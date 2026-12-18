/**
 * =============================================================================
 *  « Avant d'appeler » — ce que le mode appel dit d'un contact (fonctions pures)
 * =============================================================================
 *  Décision de Louis du 08/12/2026 : sur la carte du contact appelé, AVANT le
 *  numéro, les tentatives, les trois derniers échanges et le dernier échange
 *  avec son compte. Tout se CALCULE depuis les échanges déjà consignés : rien
 *  à saisir en plus, rien de stocké (règle 20). Le service
 *  (`services/avant-appel.ts`) lit ; ces fonctions rangent et résument.
 * =============================================================================
 */

import { ETATS_RENDEZ_VOUS, ISSUES_APPEL, TYPES_ACTIVITE, type TonBadge } from "@/lib/referentiels";

/** Un échange tel que la base le rend, réduit à ce qu'il faut ici. */
export type EchangeBrut = {
  id: string;
  type: string;
  dateActivite: Date;
  issueAppel: string | null;
  etapeBusiness: string | null;
  etatRendezVous: string | null;
  compteRendu: string | null;
  auteur: { prenom: string; nom: string } | null;
};

export type ResultatEchange = { libelle: string; ton: TonBadge };

export type EchangeResume = {
  id: string;
  le: Date;
  /** Le prénom de qui a mené l'échange (« Louis ») ; `null` si inconnu. */
  qui: string | null;
  resultat: ResultatEchange;
  /** La première ligne non vide du compte rendu, coupée à 120 signes. */
  note: string | null;
  /** Vrai pour un rendez-vous (P+ pris ou réalisé). */
  rendezVous: boolean;
};

export const LONGUEUR_NOTE_MAX = 120;

/** La première ligne non vide d'un texte, coupée proprement. */
export function premiereLigne(texte: string | null | undefined, max = LONGUEUR_NOTE_MAX): string | null {
  if (!texte) return null;
  const ligne = texte
    .split(/\r?\n/)
    .map((morceau) => morceau.trim())
    .find((morceau) => morceau.length > 0);
  if (!ligne) return null;
  return ligne.length > max ? `${ligne.slice(0, max - 1).trimEnd()}…` : ligne;
}

/** Un rendez-vous business : l'étape P+ (le RDV se lit sur son état, règle 33). */
export function estRendezVous(echange: Pick<EchangeBrut, "type" | "etapeBusiness">): boolean {
  return echange.etapeBusiness === "P_PLUS" || echange.type === "RDV" || echange.type === "VISIO";
}

/** Ce qu'a donné l'échange, pour le badge : issue d'appel, état du RDV, sinon le type. */
export function resultatDe(echange: Pick<EchangeBrut, "type" | "issueAppel" | "etapeBusiness" | "etatRendezVous">): ResultatEchange {
  const issue = ISSUES_APPEL.find((entree) => entree.valeur === echange.issueAppel);
  if (issue) return { libelle: issue.libelle, ton: issue.ton };
  if (estRendezVous(echange)) {
    const etat = ETATS_RENDEZ_VOUS.find((entree) => entree.valeur === echange.etatRendezVous);
    // 18/12/2026 : le libellé dit déjà « RDV planifié », « RDV effectué »…
    return etat ? { libelle: etat.libelle, ton: etat.ton } : { libelle: "RDV", ton: "succes" };
  }
  const type = TYPES_ACTIVITE.find((entree) => entree.valeur === echange.type);
  return { libelle: type?.libelle ?? echange.type, ton: type?.ton ?? "neutre" };
}

export function resumerEchange(echange: EchangeBrut): EchangeResume {
  return {
    id: echange.id,
    le: echange.dateActivite,
    qui: echange.auteur?.prenom ?? null,
    resultat: resultatDe(echange),
    note: premiereLigne(echange.compteRendu),
    rendezVous: estRendezVous(echange),
  };
}

/**
 * Les tentatives d'appel : chaque APPEL consigné sur le contact compte une
 * tentative, décroché ou non. La dernière est la plus récente — les échanges
 * arrivent dans n'importe quel ordre.
 */
export function compterTentatives(echanges: readonly Pick<EchangeBrut, "type" | "dateActivite">[]): {
  nombre: number;
  derniereLe: Date | null;
} {
  const appels = echanges.filter((echange) => echange.type === "APPEL");
  const derniereLe = appels.reduce<Date | null>(
    (plusRecente, echange) => (!plusRecente || echange.dateActivite > plusRecente ? echange.dateActivite : plusRecente),
    null,
  );
  return { nombre: appels.length, derniereLe };
}

/** « 4 tentatives, dernière le 03/12 » — `formater` rend la date courte. */
export function phraseTentatives(tentatives: { nombre: number; derniereLe: Date | null }, formater: (date: Date) => string): string {
  if (tentatives.nombre === 0 || !tentatives.derniereLe) return "Aucune tentative d'appel";
  const pluriel = tentatives.nombre > 1 ? "s" : "";
  return `${tentatives.nombre} tentative${pluriel}, dernière le ${formater(tentatives.derniereLe)}`;
}
