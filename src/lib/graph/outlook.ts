/**
 * =============================================================================
 *  Lecture d'Outlook
 * =============================================================================
 *  Ce fichier ne connaît pas le CRM : il lit la boîte et l'agenda de la
 *  personne, et rend des objets simples. Le rapprochement avec les contacts,
 *  les règles d'écriture et le journal vivent dans
 *  `src/lib/services/outlook.ts`.
 *
 *  ON NE DEMANDE QUE CE QU'ON ENREGISTRE (`$select`). Pas le corps des
 *  messages, pas les pièces jointes, pas la description des rendez-vous. Ce
 *  n'est pas qu'une économie de bande passante : ce que l'on ne reçoit pas ne
 *  peut ni se retrouver dans un journal de serveur, ni partir par erreur vers
 *  un service d'IA.
 *
 *  REÇUS ET ENVOYÉS SONT LUS SÉPARÉMENT, par leurs dossiers respectifs, plutôt
 *  que déduits de l'expéditeur. Comparer une adresse à la sienne échoue sur un
 *  alias, une boîte partagée ou un envoi délégué — et se tromper de sens fait
 *  d'un cold call sortant un signal entrant, qui n'a pas du tout la même
 *  valeur dans l'entonnoir.
 * =============================================================================
 */

import { graphCollection, type OptionsGraph, type ResultatGraph } from "@/lib/graph/appel";

export type Fenetre = { depuis: Date; jusquA: Date };

/** Un échange d'Outlook, réduit à ce que le CRM en retient. */
export type MessageOutlook = {
  id: string;
  sujet: string;
  date: Date;
  sens: "ENTRANT" | "SORTANT";
  /** Adresses de tous les participants, en minuscules. */
  adresses: string[];
};

export type RendezVousOutlook = {
  id: string;
  sujet: string;
  date: Date;
  adresses: string[];
  /**
   * Les mêmes participants, avec le NOM affiché qu'Outlook connaît (18/12/2026) :
   * il pré-remplit la fiche d'un invité inconnu. Lu, jamais stocké.
   */
  participants: { adresse: string; nom: string | null }[];
  /** Vrai pour une réunion Teams : son compte-rendu viendra de la transcription. */
  enLigne: boolean;
};

type AdresseGraph = { emailAddress?: { address?: string | null; name?: string | null } | null };

type MessageGraph = {
  id: string;
  subject?: string | null;
  receivedDateTime?: string | null;
  sentDateTime?: string | null;
  from?: AdresseGraph | null;
  toRecipients?: AdresseGraph[] | null;
  ccRecipients?: AdresseGraph[] | null;
};

type EvenementGraph = {
  id: string;
  subject?: string | null;
  start?: { dateTime?: string | null } | null;
  isCancelled?: boolean | null;
  organizer?: AdresseGraph | null;
  attendees?: AdresseGraph[] | null;
  onlineMeeting?: { joinUrl?: string | null } | null;
};

const CHAMPS_MESSAGE = "id,subject,receivedDateTime,sentDateTime,from,toRecipients,ccRecipients";
const CHAMPS_EVENEMENT = "id,subject,start,isCancelled,organizer,attendees,onlineMeeting";

function adresses(...listes: (AdresseGraph | AdresseGraph[] | null | undefined)[]): string[] {
  const trouvees = listes
    .flatMap((liste) => (Array.isArray(liste) ? liste : [liste]))
    .map((entree) => entree?.emailAddress?.address?.trim().toLowerCase())
    .filter((adresse): adresse is string => Boolean(adresse));

  return [...new Set(trouvees)];
}

function participants(...listes: (AdresseGraph | AdresseGraph[] | null | undefined)[]): RendezVousOutlook["participants"] {
  const vus = new Map<string, string | null>();
  for (const entree of listes.flatMap((liste) => (Array.isArray(liste) ? liste : [liste]))) {
    const adresse = entree?.emailAddress?.address?.trim().toLowerCase();
    if (!adresse || vus.has(adresse)) continue;
    const nom = entree?.emailAddress?.name?.trim() ?? "";
    // Outlook recopie souvent l'adresse à la place du nom : ce n'est pas un nom.
    vus.set(adresse, nom && nom.toLowerCase() !== adresse ? nom : null);
  }
  return [...vus].map(([adresse, nom]) => ({ adresse, nom }));
}

/** Date ISO acceptée par un filtre Graph (toujours en UTC). */
function iso(date: Date): string {
  return date.toISOString();
}

/**
 * Les messages reçus et envoyés sur une fenêtre de dates.
 *
 * `$orderby` est imposé par Graph dès qu'on filtre sur la même propriété, et
 * `$top` borne chaque page — la pagination est gérée par `graphCollection`,
 * avec son propre plafond de pages.
 */
export async function listerMessages(
  fenetre: Fenetre,
  options: OptionsGraph,
): Promise<ResultatGraph<MessageOutlook[]>> {
  const dossiers = [
    { dossier: "inbox", champDate: "receivedDateTime", sens: "ENTRANT" as const },
    { dossier: "sentitems", champDate: "sentDateTime", sens: "SORTANT" as const },
  ];

  const messages: MessageOutlook[] = [];

  for (const { dossier, champDate, sens } of dossiers) {
    const chemin =
      `/me/mailFolders/${dossier}/messages` +
      `?$select=${CHAMPS_MESSAGE}` +
      `&$filter=${champDate} ge ${iso(fenetre.depuis)} and ${champDate} le ${iso(fenetre.jusquA)}` +
      `&$orderby=${champDate} desc&$top=50`;

    const page = await graphCollection<MessageGraph>(chemin, options);
    if (!page.succes) return page;

    for (const message of page.donnees) {
      const date = message.receivedDateTime ?? message.sentDateTime;
      if (!date) continue;

      messages.push({
        id: message.id,
        sujet: message.subject?.trim() || "(sans objet)",
        date: new Date(date),
        sens,
        adresses: adresses(message.from, message.toRecipients, message.ccRecipients),
      });
    }
  }

  return { succes: true, donnees: messages };
}

/**
 * Une chaîne de requête OData ENCODÉE (correctif du 21/12/2026). Les clés
 * (`$select`, `startDateTime`) restent telles quelles, chaque valeur passe par
 * `encodeURIComponent` : un blanc devient `%20` (jamais `+`, qu'OData lirait
 * comme un signe), un `:` d'heure `%3A`. Une adresse écrite à la main avec un
 * blanc brut laissait au transport le soin de la réparer — et rien ne
 * garantissait que les dates de la fenêtre arrivent intactes chez Graph.
 */
export function requeteGraph(parametres: [string, string][]): string {
  return parametres.map(([cle, valeur]) => `${cle}=${encodeURIComponent(valeur)}`).join("&");
}

/**
 * Plafond de pages de l'AGENDA, à part de celui des emails (21/12/2026) :
 * 40 pages de 50, soit 2 000 occurrences — un agenda chargé de réunions
 * internes récurrentes sur trois mois et demi y tient. L'ancien plafond (5
 * pages, 250) coupait l'agenda en silence. Les emails gardent le leur.
 */
export const PAGES_MAX_AGENDA = 40;

/**
 * Les rendez-vous de la fenêtre, du PLUS ANCIEN au plus récent.
 *
 * `calendarView` et non `/me/events` : lui seul développe les occurrences
 * d'un rendez-vous récurrent. Un point hebdomadaire avec un client
 * n'apparaîtrait sinon qu'une fois, à sa date de création.
 *
 * TRI ASCENDANT (21/12/2026) : on lit la fenêtre depuis son DÉBUT. Trié du
 * plus lointain au plus proche, un agenda plein faisait atteindre le plafond
 * sur l'avenir lointain et jetait les rendez-vous de la semaine — ceux qu'on
 * veut voir d'abord. Si le plafond est un jour atteint, c'est l'avenir le
 * plus lointain qui attend, jamais le proche.
 *
 * FILET : seul un rendez-vous dont le DÉBUT tombe dans la fenêtre est rendu,
 * même si Graph en renvoie d'autres (un rendez-vous de septembre 2027 est
 * apparu dans Ma journée). Ce fichier ne fait confiance qu'à ce qu'il vérifie.
 *
 * Les rendez-vous ANNULÉS sont écartés : ils n'ont pas eu lieu, et les
 * compter ferait de l'entonnoir une liste d'intentions.
 */
export async function listerRendezVous(
  fenetre: Fenetre,
  options: OptionsGraph,
): Promise<ResultatGraph<RendezVousOutlook[]>> {
  const chemin =
    `/me/calendarView?` +
    requeteGraph([
      ["startDateTime", iso(fenetre.depuis)],
      ["endDateTime", iso(fenetre.jusquA)],
      ["$select", CHAMPS_EVENEMENT],
      ["$orderby", "start/dateTime asc"],
      ["$top", "50"],
    ]);

  const page = await graphCollection<EvenementGraph>(chemin, options, PAGES_MAX_AGENDA);
  if (!page.succes) return page;

  const rendezVous: RendezVousOutlook[] = [];

  for (const evenement of page.donnees) {
    if (evenement.isCancelled) continue;
    const debut = evenement.start?.dateTime;
    if (!debut) continue;

    // Graph rend l'heure sans fuseau quand `Prefer: outlook.timezone` n'est
    // pas posé : on la lit en UTC, ce qu'elle est par défaut.
    const date = new Date(debut.endsWith("Z") ? debut : `${debut}Z`);
    if (Number.isNaN(date.getTime())) continue;
    if (date < fenetre.depuis || date > fenetre.jusquA) continue;

    rendezVous.push({
      id: evenement.id,
      sujet: evenement.subject?.trim() || "(sans objet)",
      date,
      adresses: adresses(evenement.organizer, evenement.attendees),
      participants: participants(evenement.organizer, evenement.attendees),
      enLigne: Boolean(evenement.onlineMeeting?.joinUrl),
    });
  }

  return { succes: true, donnees: rendezVous };
}
