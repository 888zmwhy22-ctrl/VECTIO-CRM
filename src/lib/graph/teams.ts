/**
 * =============================================================================
 *  Lecture des réunions Teams et de leurs transcriptions
 * =============================================================================
 *  Microsoft demande trois étapes pour atteindre une transcription, et aucune
 *  ne peut être sautée :
 *
 *    1. l'ÉVÉNEMENT d'agenda, qui porte l'URL de participation ;
 *    2. la RÉUNION EN LIGNE, retrouvée par cette URL — son identifiant n'est
 *       pas celui de l'événement ;
 *    3. la TRANSCRIPTION, puis son contenu, demandé séparément.
 *
 *  C'est coûteux : deux appels de plus par réunion. La liste s'arrête donc aux
 *  dernières réunions, et le contenu n'est lu qu'au moment de l'analyse.
 *
 *  DEUX LIMITES À CONNAÎTRE, et le guide d'exploitation les nomme aussi :
 *    - en accès DÉLÉGUÉ, on ne lit que les transcriptions des réunions qu'on a
 *      ORGANISÉES ; celle d'un client ne remontera pas ;
 *    - l'accès dépend d'un réglage de tenant désactivé par défaut depuis le
 *      29 juillet 2026. Graph répond alors 403 avec le code
 *      `GraphAccessToTranscriptsDisabled`, que l'on reconnaît pour en faire
 *      une phrase utile plutôt qu'un « échec ».
 * =============================================================================
 */

import { graph, graphCollection, graphTexte, type OptionsGraph, type ResultatGraph } from "@/lib/graph/appel";
import type { Fenetre } from "@/lib/graph/outlook";

/** Code que Graph renvoie quand le tenant interdit l'accès aux transcriptions. */
export const TRANSCRIPTIONS_DESACTIVEES = "GraphAccessToTranscriptsDisabled";

export type ReunionTeamsGraph = {
  /** Identifiant de l'événement d'agenda : la clé stable côté CRM. */
  evenementId: string;
  sujet: string;
  debutLe: Date;
  adresses: string[];
  /** Identifiant de la réunion en ligne, quand il a pu être résolu. */
  reunionId: string | null;
  /** Identifiant de la transcription la plus récente, s'il y en a une. */
  transcriptionId: string | null;
};

type EvenementGraph = {
  id: string;
  subject?: string | null;
  start?: { dateTime?: string | null } | null;
  isCancelled?: boolean | null;
  organizer?: { emailAddress?: { address?: string | null } | null } | null;
  attendees?: { emailAddress?: { address?: string | null } | null }[] | null;
  onlineMeeting?: { joinUrl?: string | null } | null;
};

type ReunionEnLigne = { id: string };
type Transcription = { id: string; createdDateTime?: string | null };

function adressesDe(evenement: EvenementGraph): string[] {
  const brutes = [
    evenement.organizer?.emailAddress?.address,
    ...(evenement.attendees ?? []).map((invite) => invite.emailAddress?.address),
  ];

  return [
    ...new Set(
      brutes
        .map((adresse) => adresse?.trim().toLowerCase())
        .filter((adresse): adresse is string => Boolean(adresse)),
    ),
  ];
}

/**
 * Les réunions Teams passées de la fenêtre, avec leur transcription quand il
 * y en a une.
 *
 * `limite` borne les résolutions : chaque réunion coûte deux appels de plus,
 * et un écran n'a pas besoin de remonter cinquante réunions pour être utile.
 */
export async function listerReunions(
  fenetre: Fenetre,
  options: OptionsGraph,
  limite = 10,
): Promise<ResultatGraph<ReunionTeamsGraph[]>> {
  const chemin =
    `/me/calendarView` +
    `?startDateTime=${fenetre.depuis.toISOString()}&endDateTime=${fenetre.jusquA.toISOString()}` +
    `&$select=id,subject,start,isCancelled,organizer,attendees,onlineMeeting` +
    `&$orderby=start/dateTime desc&$top=50`;

  const page = await graphCollection<EvenementGraph>(chemin, options);
  if (!page.succes) return page;

  const candidates = page.donnees
    .filter((evenement) => !evenement.isCancelled && evenement.onlineMeeting?.joinUrl)
    .slice(0, limite);

  const reunions: ReunionTeamsGraph[] = [];

  for (const evenement of candidates) {
    const debut = evenement.start?.dateTime;
    if (!debut) continue;

    const resolue = await resoudreReunion(evenement.onlineMeeting!.joinUrl!, options);

    reunions.push({
      evenementId: evenement.id,
      sujet: evenement.subject?.trim() || "(sans objet)",
      debutLe: new Date(debut.endsWith("Z") ? debut : `${debut}Z`),
      adresses: adressesDe(evenement),
      reunionId: resolue?.reunionId ?? null,
      transcriptionId: resolue?.transcriptionId ?? null,
    });
  }

  return { succes: true, donnees: reunions };
}

/**
 * Résout une réunion en ligne et sa dernière transcription.
 *
 * Un échec n'interrompt PAS la liste : une réunion dont la transcription est
 * inaccessible s'affiche sans elle, plutôt que de faire disparaître les
 * autres. C'est le même parti pris que le moteur d'import, où une ligne
 * fautive n'arrête jamais les suivantes.
 */
async function resoudreReunion(
  urlDeParticipation: string,
  options: OptionsGraph,
): Promise<{ reunionId: string; transcriptionId: string | null } | null> {
  const filtre = encodeURIComponent(`JoinWebUrl eq '${urlDeParticipation}'`);
  const reunion = await graph<{ value: ReunionEnLigne[] }>(
    `/me/onlineMeetings?$filter=${filtre}`,
    options,
  );
  if (!reunion.succes || reunion.donnees.value.length === 0) return null;

  const reunionId = reunion.donnees.value[0].id;
  const transcriptions = await graph<{ value: Transcription[] }>(
    `/me/onlineMeetings/${reunionId}/transcripts`,
    options,
  );
  if (!transcriptions.succes) return { reunionId, transcriptionId: null };

  // La plus récente : une réunion interrompue puis reprise en produit
  // plusieurs, et c'est la dernière qui couvre le plus de la conversation.
  const derniere = [...transcriptions.donnees.value].sort((a, b) =>
    (b.createdDateTime ?? "").localeCompare(a.createdDateTime ?? ""),
  )[0];

  return { reunionId, transcriptionId: derniere?.id ?? null };
}

/**
 * Le texte d'une transcription, au format WebVTT.
 *
 * VTT et non texte brut : il porte les noms des intervenants, à condition que
 * l'administrateur ait activé « Include speaker attribution » (guide
 * d'exploitation, section 2 bis, étape C). Sans eux, un compte rendu ne
 * distingue pas le client de l'ingénieur d'affaires.
 */
export async function lireTranscription(
  reunionId: string,
  transcriptionId: string,
  options: OptionsGraph,
): Promise<ResultatGraph<string>> {
  const resultat = await graphTexte(
    `/me/onlineMeetings/${reunionId}/transcripts/${transcriptionId}/content?$format=text/vtt`,
    options,
    "text/vtt",
  );

  return resultat.succes
    ? { succes: true, donnees: resultat.texte }
    : { succes: false, echec: resultat.echec };
}
