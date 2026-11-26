/**
 * =============================================================================
 *  Conservation des données d'un CONTACT (RGPD, lot I6)
 * =============================================================================
 *  Décision de Louis du 25/11/2026 : 36 MOIS (réglable) à compter du dernier contact
 *  ÉMANANT DE LA PERSONNE — un appel décroché, un email reçu, un rendez-vous
 *  tenu. Jamais d'une relance restée sans réponse : sinon il suffirait de
 *  rappeler quelqu'un qui ne répond jamais pour le garder indéfiniment.
 *
 *  Le point de départ est la date la plus récente de :
 *    - ce dernier échange venu de la personne ;
 *    - sa date de COLLECTE d'origine, pour qui n'a jamais répondu — un
 *      ré-import ne la réécrit jamais (règle 5) ;
 *    - la FIN d'une mission dont elle était l'interlocuteur client (fin
 *      réelle, ou annulation avant démarrage). PENDANT la mission, la
 *      question ne se pose pas : la relation est contractuelle.
 *  Une prolongation motivée l'emporte si elle va plus loin.
 *
 *  CE FICHIER NE FAIT QUE CALCULER (règles 16 et 20) : il ne décide de rien,
 *  n'efface rien, ne déclenche rien. L'écran « Conservation RGPD » montre les
 *  échéances ; un administrateur décide.
 *
 *  LA RÈGLE S'ÉCRIT DEUX FOIS, ET IL LE FAUT (comme `filtreVivier` et
 *  `personneVisible`) : en fonctions pures pour une fiche déjà lue, et en
 *  clauses Prisma pour filtrer en base sans charger tous les contacts.
 *  `tests/services/rgpd-contacts.test.ts` les confronte sur les mêmes données.
 * =============================================================================
 */

import { addDays, addMonths } from "date-fns";
import type { Prisma } from "@/generated/prisma/client";
import { ISSUES_DECROCHEES } from "@/lib/referentiels";
import { PREAVIS_CONSERVATION_JOURS } from "@/lib/conservation";

/**
 * Durée de conservation après le point de départ, en mois, PAR DÉFAUT : elle
 * se règle dans Administration › Conservation RGPD (`parametres_rgpd`), entre
 * les deux bornes ci-dessous. Toutes les fonctions la reçoivent en paramètre.
 */
export const DUREE_CONSERVATION_CONTACT_MOIS = 36;
export const DUREE_CONSERVATION_CONTACT_MIN_MOIS = 6;
/** Le repère CNIL de la prospection : au-delà, c'est une prolongation motivée. */
export const DUREE_CONSERVATION_CONTACT_MAX_MOIS = 36;

export { PREAVIS_CONSERVATION_JOURS };

/** Les rendez-vous : tenus, ils viennent de la personne autant que de nous. */
const TYPES_RENDEZ_VOUS = ["RDV", "VISIO", "ENTRETIEN"] as const;

/** Une mission en cours ou à venir : la relation est contractuelle. */
const STATUTS_MISSION_OUVERTE = ["A_DEMARRER", "EN_COURS"] as const;

// -----------------------------------------------------------------------------
//  Un échange est-il venu de la personne ?
// -----------------------------------------------------------------------------

export type EchangePourConservation = {
  type: string;
  sens: string | null;
  issueAppel: string | null;
  etatRendezVous: string | null;
  dateActivite: Date;
  archiveLe: Date | null;
};

/**
 * Vrai si l'échange ÉMANE de la personne :
 *   - un appel où elle a DÉCROCHÉ (issue du mode appel) ;
 *   - tout échange ENTRANT — elle a appelé, écrit, envoyé un message ;
 *   - un rendez-vous TENU : réalisé, ou hors du cycle des rendez-vous
 *     business (une réunion Teams, un rendez-vous Outlook consigné après coup).
 * Jamais une note, un échange archivé, ni un échange daté dans le futur — un
 * rendez-vous à venir n'a pas encore eu lieu.
 *
 * Ne comptent PAS : un appel sortant sans issue (répondeur, ou rien de dit),
 * un email ou un message LinkedIn envoyés, un rendez-vous pris, annulé ou non
 * honoré.
 */
export function echangeEmaneDuContact(echange: EchangePourConservation, maintenant: Date): boolean {
  if (echange.archiveLe || echange.type === "NOTE" || echange.dateActivite > maintenant) return false;
  if (echange.type === "APPEL" && echange.issueAppel && ISSUES_DECROCHEES.includes(echange.issueAppel)) {
    return true;
  }
  if (echange.sens === "ENTRANT") return true;
  if ((TYPES_RENDEZ_VOUS as readonly string[]).includes(echange.type)) {
    return echange.etatRendezVous === null || echange.etatRendezVous === "REALISE";
  }
  return false;
}

/** La même règle, en clause Prisma sur les activités. */
export function clauseEchangeEmane(maintenant: Date): Prisma.ActiviteWhereInput {
  return {
    archiveLe: null,
    type: { not: "NOTE" },
    dateActivite: { lte: maintenant },
    OR: [
      { type: "APPEL", issueAppel: { in: [...ISSUES_DECROCHEES] } },
      { sens: "ENTRANT" },
      {
        type: { in: [...TYPES_RENDEZ_VOUS] },
        OR: [{ etatRendezVous: null }, { etatRendezVous: "REALISE" }],
      },
    ],
  };
}

// -----------------------------------------------------------------------------
//  Les missions qu'il suivait
// -----------------------------------------------------------------------------

export type MissionPourConservation = {
  statut: string;
  finReelleLe: Date | null;
  finPrevueLe: Date | null;
  annuleeLe: Date | null;
  /** Repli d'une annulation antérieure au lot I6, qui n'a pas de date. */
  modifieLe: Date;
  archiveLe: Date | null;
};

/**
 * Où en est une mission pour la conservation de son interlocuteur client :
 * OUVERTE (aucune échéance tant qu'elle dure), TERMINÉE à une date (le délai
 * en repart), ou sans effet (archivée — retirée, elle ne compte plus).
 *
 * Une mission terminée sans fin réelle (donnée ancienne) se rabat sur sa fin
 * prévue ; une annulation antérieure au lot I6, qui n'a pas de date, sur la
 * dernière modification de la fiche — la migration n'a rien recopié.
 */
export function finDeLaMission(mission: MissionPourConservation): "OUVERTE" | Date | null {
  if (mission.archiveLe) return null;
  if ((STATUTS_MISSION_OUVERTE as readonly string[]).includes(mission.statut)) return "OUVERTE";
  if (mission.statut === "TERMINEE") return mission.finReelleLe ?? mission.finPrevueLe;
  if (mission.statut === "ANNULEE_AVANT_DEMARRAGE") return mission.annuleeLe ?? mission.modifieLe;
  return null;
}

/**
 * Clause : « cette mission empêche l'échéance d'être passée à `limite` » —
 * ouverte, ou terminée après `limite`. Traduction exacte de `finDeLaMission`.
 */
function clauseMissionApres(limite: Date): Prisma.MissionWhereInput {
  return {
    archiveLe: null,
    OR: [
      { statut: { in: [...STATUTS_MISSION_OUVERTE] } },
      { statut: "TERMINEE", finReelleLe: { gt: limite } },
      { statut: "TERMINEE", finReelleLe: null, finPrevueLe: { gt: limite } },
      { statut: "ANNULEE_AVANT_DEMARRAGE", annuleeLe: { gt: limite } },
      { statut: "ANNULEE_AVANT_DEMARRAGE", annuleeLe: null, modifieLe: { gt: limite } },
    ],
  };
}

// -----------------------------------------------------------------------------
//  L'échéance
// -----------------------------------------------------------------------------

export type DonneesConservationContact = {
  dateCollecte: Date;
  conservationJusquau: Date | null;
  anonymiseLe: Date | null;
  /** Le plus récent des échanges venus de la personne (`echangeEmaneDuContact`). */
  dernierEchangeEmaneLe: Date | null;
  missions: MissionPourConservation[];
};

export type DepartConservationContact =
  | { nature: "ECHANGE"; le: Date }
  | { nature: "COLLECTE"; le: Date }
  | { nature: "FIN_MISSION"; le: Date };

/**
 * D'où part le délai — ou `null` quand la question ne se pose pas : fiche
 * anonymisée, ou interlocuteur d'une mission en cours ou à démarrer.
 */
export function departConservationContact(
  contact: DonneesConservationContact,
): DepartConservationContact | null {
  if (contact.anonymiseLe) return null;

  let depart: DepartConservationContact = { nature: "COLLECTE", le: contact.dateCollecte };
  if (contact.dernierEchangeEmaneLe && contact.dernierEchangeEmaneLe > depart.le) {
    depart = { nature: "ECHANGE", le: contact.dernierEchangeEmaneLe };
  }
  for (const mission of contact.missions) {
    const fin = finDeLaMission(mission);
    if (fin === "OUVERTE") return null;
    if (fin && fin > depart.le) depart = { nature: "FIN_MISSION", le: fin };
  }
  return depart;
}

/** Date d'échéance de la conservation, ou `null` si elle ne se pose pas. */
export function finDeConservationContact(
  contact: DonneesConservationContact,
  dureeMois: number = DUREE_CONSERVATION_CONTACT_MOIS,
): Date | null {
  const depart = departConservationContact(contact);
  if (!depart) return null;
  const fin = addMonths(depart.le, dureeMois);
  return contact.conservationJusquau && contact.conservationJusquau > fin ? contact.conservationJusquau : fin;
}

export type EtatConservationContact = "SANS_OBJET" | "EN_COURS" | "BIENTOT" | "ECHUE";

export function etatConservationContact(
  contact: DonneesConservationContact,
  maintenant: Date,
  dureeMois: number = DUREE_CONSERVATION_CONTACT_MOIS,
): EtatConservationContact {
  const fin = finDeConservationContact(contact, dureeMois);
  if (!fin) return "SANS_OBJET";
  if (fin <= maintenant) return "ECHUE";
  if (fin <= addDays(maintenant, PREAVIS_CONSERVATION_JOURS)) return "BIENTOT";
  return "EN_COURS";
}

/**
 * Condition de base de données : « la conservation de ce contact arrive à
 * échéance au plus tard le `date` ». Traduction EXACTE de
 * `finDeConservationContact` :
 *
 *   échéance ≤ D  ⟺  non anonymisé
 *                  et collecte ≤ D − durée
 *                  et aucun échange venu de lui après D − durée
 *                  et aucune mission ouverte, ni terminée après D − durée
 *                  et prolongation absente ou ≤ D
 *
 * Écrite en ensembles à exclure par `none`, jamais par un `NOT` sur une date
 * facultative (piège connu : NOT (NULL) fait disparaître la ligne).
 */
export function filtreEcheanceContactAvant(
  date: Date,
  maintenant: Date,
  dureeMois: number = DUREE_CONSERVATION_CONTACT_MOIS,
): Prisma.ContactWhereInput {
  const limite = addMonths(date, -dureeMois);
  return {
    anonymiseLe: null,
    dateCollecte: { lte: limite },
    activites: { none: { AND: [clauseEchangeEmane(maintenant), { dateActivite: { gt: limite } }] } },
    missionsSuivies: { none: clauseMissionApres(limite) },
    OR: [{ conservationJusquau: null }, { conservationJusquau: { lte: date } }],
  };
}
