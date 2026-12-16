/**
 * =============================================================================
 *  Pas de double appel — la règle pure (lot 14)
 * =============================================================================
 *  Deux BM qui appellent la même personne la même semaine, c'est l'image du
 *  groupe qui en souffre. Un contact avec qui quelqu'un a eu un VRAI échange
 *  lui est donc RÉSERVÉ : il sort du mode appel et des sélections « à
 *  appeler » des autres, il reste visible partout ailleurs.
 *
 *  RIEN N'EST STOCKÉ (règle 20) : la réservation se lit dans les échanges, à
 *  chaque affichage. Seule la décision humaine de la LEVER s'écrit
 *  (`liberations_reservations`) — tout échange antérieur à une libération ne
 *  réserve plus rien. Ainsi une réservation ne se périme pas, ne se nettoie
 *  pas, et ne contredit jamais l'historique.
 *
 *  LES DÉCISIONS DE LOUIS (07/12/2026) :
 *    · celui qui suit = l'auteur du DERNIER vrai échange ;
 *    · vrai échange = appel décroché (« pas intéressé » compris, appel Flunter
 *      répondu, issue vide), message REÇU (email, LinkedIn, SMS), rendez-vous
 *      pris ou réalisé, sauf annulé. Il réserve 90 jours (réglable) ;
 *    · appel sans réponse (répondeur, ne répond pas) ou message ENVOYÉ resté
 *      sans réponse : 14 jours (réglable) ;
 *    · DEPUIS LE 16/12/2026, la réservation d'un VRAI échange SUIT LES ÉTAPES
 *      PLANIFIÉES : elle court jusqu'à la plus LOINTAINE de deux dates — le
 *      dernier vrai échange plus la fenêtre réglée, ou la plus lointaine étape
 *      À VENIR du contact (rendez-vous pris, relance ouverte). Un RDV booké
 *      dans six mois garde le contact six mois ; une relance dépassée ne
 *      prolonge rien, on retombe sur la fenêtre. Le cas « sans réponse » ne
 *      change pas ;
 *    · un auteur désactivé ne réserve plus rien ;
 *    · entre sociétés, la règle vaut sur la fiche ET sur les fiches au même
 *      numéro de téléphone — jamais sur un nom seul.
 *
 *  Ce fichier ne lit pas la base : `services/reservations.ts` assemble, ici on
 *  juge. Testé sans base (`tests/reservation-contact.test.ts`).
 * =============================================================================
 */

import { addDays } from "date-fns";
import { ISSUES_DECROCHEES } from "@/lib/referentiels";

/** Ce que vaut un échange pour la réservation. */
export type NatureEchange = "VRAI" | "SANS_REPONSE";

/** Les champs d'une activité qui décident de sa nature. */
export type ActiviteJugee = {
  type: string;
  sens: string | null;
  issueAppel: string | null;
  etapeBusiness: string | null;
  etatRendezVous: string | null;
};

/** Les messages écrits : un reçu est un vrai échange, un envoyé attend sa réponse. */
const MESSAGES: readonly string[] = ["EMAIL", "LINKEDIN", "SMS"];

/** Les rendez-vous, quelle que soit leur forme. */
const RENDEZ_VOUS: readonly string[] = ["RDV", "VISIO"];

/**
 * La nature d'un échange, ou `null` s'il ne réserve rien (une note, un
 * entretien de recrutement, un rendez-vous annulé).
 */
export function natureDeLEchange(activite: ActiviteJugee): NatureEchange | null {
  // Un rendez-vous ANNULÉ n'a rien réservé : la personne n'est pas « suivie »
  // par qui n'a pas pu la voir. Un rendez-vous non honoré, lui, a été pris.
  const estRendezVous = RENDEZ_VOUS.includes(activite.type) || activite.etapeBusiness === "P_PLUS";
  if (estRendezVous) return activite.etatRendezVous === "ANNULE" ? null : "VRAI";

  if (activite.type === "APPEL") {
    // Un appel ENTRANT : c'est elle qui a appelé, signal fort.
    if (activite.sens === "ENTRANT") return "VRAI";
    // Issue vide = décroché : c'est ce que dit un appel Flunter répondu, et
    // une saisie à la main qui ne précise rien a bien eu lieu.
    if (!activite.issueAppel || ISSUES_DECROCHEES.includes(activite.issueAppel)) return "VRAI";
    return "SANS_REPONSE";
  }

  if (MESSAGES.includes(activite.type)) return activite.sens === "ENTRANT" ? "VRAI" : "SANS_REPONSE";

  return null;
}

export type ReglagesReservation = {
  joursReservationEchange: number;
  joursReservationSansReponse: number;
};

export const REGLAGES_RESERVATION_PAR_DEFAUT: ReglagesReservation = {
  joursReservationEchange: 90,
  joursReservationSansReponse: 14,
};

/** Un échange déjà jugé, sur l'un des contacts du même numéro. */
export type EchangeJuge = {
  contactId: string;
  auteurId: string | null;
  dateActivite: Date;
  /**
   * Quand l'échange a été SAISI. C'est lui qu'une libération compare : elle
   * lève ce qu'on savait au moment de libérer. Un appel consigné après coup,
   * même daté de la veille, réserve de nouveau.
   */
  consigneLe: Date;
  nature: NatureEchange;
};

/**
 * Une étape PLANIFIÉE du contact — un rendez-vous pris (P+ « PRIS ») ou une
 * relance ouverte —, avec sa date prévue. Seules celles À VENIR prolongent
 * la réservation ; comme un échange, une étape saisie avant une libération
 * ne compte plus.
 */
export type EtapePlanifiee = { contactId: string; date: Date; consigneLe: Date };

export type Reservation = {
  parId: string;
  /** Dernier jour réservé : passé cette date, le contact est libre. */
  jusquAu: Date;
  nature: NatureEchange;
};

/**
 * La réservation en cours d'un contact — ou de son groupe de numéros.
 *
 * `liberations` : pour chaque contact du groupe, la date de la dernière
 * libération ; un échange de ce contact SAISI avant elle ne compte plus.
 * `actifs` : les auteurs encore actifs (un départ libère tout ce qu'il
 * suivait, sans geste de plus).
 *
 * Le DERNIER vrai échange l'emporte, réservé jusqu'à la plus lointaine de sa
 * fenêtre et des `etapes` à venir ; à défaut, le dernier échange sans réponse
 * encore dans la sienne (sans les étapes).
 */
export function reservationEnCours(
  echanges: readonly EchangeJuge[],
  liberations: ReadonlyMap<string, Date>,
  actifs: ReadonlySet<string>,
  reglages: ReglagesReservation,
  maintenant: Date,
  etapes: readonly EtapePlanifiee[] = [],
): Reservation | null {
  const apresLiberation = (fait: { contactId: string; consigneLe: Date }) => {
    const libere = liberations.get(fait.contactId);
    return !libere || fait.consigneLe > libere;
  };
  const retenus = echanges
    .filter((echange) => echange.auteurId && actifs.has(echange.auteurId))
    .filter(apresLiberation)
    .sort((a, b) => b.dateActivite.getTime() - a.dateActivite.getTime());
  // La plus lointaine étape À VENIR : une relance dépassée ne prolonge rien.
  const etapeLaPlusLointaine = etapes
    .filter(apresLiberation)
    .map((etape) => etape.date)
    .filter((date) => date > maintenant)
    .reduce<Date | null>((plusLoin, date) => (!plusLoin || date > plusLoin ? date : plusLoin), null);

  for (const nature of ["VRAI", "SANS_REPONSE"] as const) {
    const dernier = retenus.find((echange) => echange.nature === nature);
    if (!dernier?.auteurId) continue;
    const jours = nature === "VRAI" ? reglages.joursReservationEchange : reglages.joursReservationSansReponse;
    // La fenêtre part de l'échange, ou du jour où il a été SAISI s'il est daté
    // dans le futur : un RDV pris aujourd'hui pour dans six mois réserve
    // jusqu'à ce RDV (son étape), pas six mois plus la fenêtre.
    const depart = dernier.dateActivite < dernier.consigneLe ? dernier.dateActivite : dernier.consigneLe;
    const fenetre = addDays(depart, jours);
    const jusquAu =
      nature === "VRAI" && etapeLaPlusLointaine && etapeLaPlusLointaine > fenetre ? etapeLaPlusLointaine : fenetre;
    if (jusquAu >= maintenant) return { parId: dernier.auteurId, jusquAu, nature };
  }
  return null;
}

/**
 * Le contact est-il réservé à QUELQU'UN D'AUTRE que `moi` ? C'est la seule
 * question que pose le mode appel : sa propre réservation n'écarte rien.
 */
export function reserveAUnAutre(reservation: Reservation | null, moi: string | null): boolean {
  return !!reservation && reservation.parId !== moi;
}

/**
 * LE CLIENT, DÉFINI UNE FOIS (décision 4 de Louis) : un D+ (ouverture), « déjà
 * client avant le CRM », une mission non annulée, ou le statut saisi « Client »
 * / « Client inactif ». Une filiale cliente ne rend pas client tout le groupe :
 * seul le compte lui-même compte. Jumeau en mémoire de `CLAUSE_COMPTE_CLIENT`
 * (`src/lib/prospection.ts`) ; un test les confronte.
 */
export function compteClientPourLeDemarchage(compte: {
  ouvert: boolean;
  dejaClientAvantCrm: boolean;
  statut: string | null;
  missionsNonAnnulees: number;
}): boolean {
  return (
    compte.ouvert ||
    compte.dejaClientAvantCrm ||
    compte.missionsNonAnnulees > 0 ||
    compte.statut === "CLIENT" ||
    compte.statut === "CLIENT_INACTIF"
  );
}

/** Ce que l'écran dit d'un contact qu'on ne peut pas appeler. */
export function libelleReservation(
  motif: { type: "CLIENT"; gerePar: string | null } | { type: "RESERVE"; par: string; jusquAu: Date },
): string {
  if (motif.type === "CLIENT") {
    return motif.gerePar ? `Client — contact géré par ${motif.gerePar}` : "Client — contact géré par le porteur du compte";
  }
  const date = motif.jusquAu.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", timeZone: "Europe/Paris" });
  return `Suivi par ${motif.par} jusqu'au ${date}`;
}
