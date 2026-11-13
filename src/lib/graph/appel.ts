/**
 * =============================================================================
 *  Appels à Microsoft Graph
 * =============================================================================
 *  Une fonction, `graph()`, et tout le reste du code passe par elle. Même
 *  parti pris que `stockage-sharepoint.ts` : du `fetch` nu, aucune
 *  bibliothèque cliente à suivre.
 *
 *  `appeler` est injectable pour que les tests tournent contre un faux
 *  serveur, sans tenant Microsoft et sans réseau — c'est déjà ainsi que le
 *  dépôt de documents sur SharePoint est testé.
 * =============================================================================
 */

const GRAPH = "https://graph.microsoft.com/v1.0";

export type OptionsGraph = {
  jeton: string;
  /** Remplaçable dans les tests. */
  appeler?: typeof fetch;
};

/** Un appel à Graph : ses données, ou un échec décrit. */
export type ResultatGraph<T> =
  | { succes: true; donnees: T }
  | { succes: false; echec: EchecGraph };

export type EchecGraph = {
  statut: number;
  /** Code interne de Graph, quand il en donne un — p. ex. `GraphAccessToTranscriptsDisabled`. */
  code: string | null;
  message: string;
};

/**
 * Appelle Graph et rend soit la charge utile, soit un échec décrit.
 *
 * POURQUOI NE PAS LEVER : un 403 de Graph est très souvent une CONFIGURATION à
 * corriger — un réglage de tenant, une portée non consentie — et non une
 * panne. Le code interne est donc remonté tel quel pour que la couche
 * au-dessus puisse en faire une phrase utile (« activez l'accès aux
 * transcriptions dans Teams ») au lieu d'un « échec » opaque.
 */
export async function graph<T>(
  chemin: string,
  { jeton, appeler = fetch }: OptionsGraph,
): Promise<ResultatGraph<T>> {
  const reponse = await appeler(`${GRAPH}${chemin}`, {
    headers: { Authorization: `Bearer ${jeton}` },
  });

  if (reponse.ok) {
    return { succes: true, donnees: (await reponse.json()) as T };
  }

  return { succes: false, echec: await lireEchec(reponse) };
}

/** Le contenu brut d'une ressource (une transcription, par exemple). */
export async function graphTexte(
  chemin: string,
  { jeton, appeler = fetch }: OptionsGraph,
  format = "text/vtt",
): Promise<{ succes: true; texte: string } | { succes: false; echec: EchecGraph }> {
  const reponse = await appeler(`${GRAPH}${chemin}`, {
    headers: { Authorization: `Bearer ${jeton}`, Accept: format },
  });

  if (reponse.ok) return { succes: true, texte: await reponse.text() };

  return { succes: false, echec: await lireEchec(reponse) };
}

/**
 * Une ÉCRITURE dans Graph — aujourd'hui, l'envoi d'un seul email (lot 10e).
 * Rend `true` sans corps : Graph répond « 202 Accepted » à un `sendMail`.
 */
export async function graphPost(
  chemin: string,
  corps: unknown,
  { jeton, appeler = fetch }: OptionsGraph,
): Promise<{ succes: true } | { succes: false; echec: EchecGraph }> {
  const reponse = await appeler(`${GRAPH}${chemin}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${jeton}`, "Content-Type": "application/json" },
    body: JSON.stringify(corps),
  });

  if (reponse.ok) return { succes: true };

  return { succes: false, echec: await lireEchec(reponse) };
}

type ErreurGraph = {
  error?: { code?: string; message?: string; innerError?: { code?: string } };
};

async function lireEchec(reponse: Response): Promise<EchecGraph> {
  let charge: ErreurGraph = {};
  try {
    charge = (await reponse.json()) as ErreurGraph;
  } catch {
    // Graph répond parfois sans corps (429, 503) : le statut suffit alors.
  }

  return {
    statut: reponse.status,
    // Le code INTERNE d'abord : c'est lui qui distingue « transcriptions
    // désactivées pour le tenant » d'un refus de permission ordinaire.
    code: charge.error?.innerError?.code ?? charge.error?.code ?? null,
    message: charge.error?.message ?? `Microsoft Graph a répondu ${reponse.status}.`,
  };
}

/**
 * Parcourt une collection paginée. Graph renvoie `@odata.nextLink` tant qu'il
 * reste des pages ; sans cette boucle on ne lirait que les premiers éléments,
 * sans le savoir.
 *
 * `pagesMax` borne la lecture : une boîte mail de dix ans ne doit pas se
 * déverser dans une seule requête HTTP du CRM.
 */
export async function graphCollection<T>(
  chemin: string,
  options: OptionsGraph,
  pagesMax = 5,
): Promise<ResultatGraph<T[]>> {
  type Page = { value: T[]; "@odata.nextLink"?: string };

  const elements: T[] = [];
  let suivant: string | null = chemin;

  for (let page = 0; page < pagesMax && suivant; page += 1) {
    const resultat: ResultatGraph<Page> = await graph<Page>(suivant, options);
    if (!resultat.succes) return resultat;

    elements.push(...resultat.donnees.value);
    const lien: string | undefined = resultat.donnees["@odata.nextLink"];
    suivant = lien ? lien.replace(GRAPH, "") : null;
  }

  return { succes: true, donnees: elements };
}
