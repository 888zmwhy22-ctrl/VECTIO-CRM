/**
 * =============================================================================
 *  Flunter — lecture des appels (lot « Connexions API »)
 * =============================================================================
 *  Ce fichier ne fait que LIRE : uniquement des GET. Ce que le CRM écrit chez
 *  Flunter depuis le 08/12/2026 (campagnes, « ne pas appeler ») vit à part,
 *  dans `ecriture.ts`, pour qu'une lecture ne puisse rien changer. Les formes
 *  viennent de la spécification publique (`api.flunter.com/v1/doc.json`,
 *  relue le 03/12/2026) :
 *    · `GET /v1/users`   → `{ data: [UserItem] }` (clé administrateur ou manager)
 *    · `GET /v1/me`      → `{ data: UserItem }`
 *    · `GET /v1/calls`   → `{ data: { results: [CallItem], totalPages, currentPage } }`
 *    · `GET /v1/contacts/{uuid}` → `{ data: ContactItem }` (téléphone, société)
 *  Authentification par l'en-tête `x-api-key` ; la clé naît au coffre
 *  (FLUNTER-CLE-API) et n'arrive ici que par l'environnement (règle 12).
 *
 *  DONNÉES MINIMALES (règle 25) : un appel, c'est qui, à qui, quand, combien
 *  de temps, et ce qu'il a donné. DEPUIS LE 15/12/2026 (décision de Louis),
 *  on lit AUSSI la transcription et son résumé (`transcript`,
 *  `transcriptResume`), gardés sur l'échange importé — vidés à
 *  l'anonymisation, rendus par l'export RGPD, jamais envoyés à Claude.
 *  L'AUDIO, lui, ne se lit toujours pas : ni l'enregistrement, ni le message
 *  laissé sur la messagerie (la messagerie se lit par l'issue « voicemail »,
 *  `issues.ts`). `tests/services/flunter-enrichi.test.ts` refuse ces deux
 *  noms dans le code qui lit Flunter.
 * =============================================================================
 */

export const ADRESSE_FLUNTER = "https://api.flunter.com/v1";

/** Un `fetch` remplaçable : les tests rejouent des réponses enregistrées. */
export type LecteurFlunter = (
  adresse: string,
  init: { method?: "GET" | "POST" | "PUT" | "DELETE"; headers: Record<string, string>; body?: string },
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export type AppelFlunter = {
  uuid: string;
  le: Date;
  dureeSecondes: number;
  /** Statut d'appel Flunter : 3 décroché, 7 terminé, 4 sans réponse, 5 occupé… */
  statut: number;
  entrant: boolean;
  contactUuid: string | null;
  contactEmail: string | null;
  contactNom: string | null;
  /** Le numéro appelé (E.164). */
  numero: string | null;
  /** L'issue choisie par l'appelant dans Flunter (`callOutcome`), un numéro. */
  issue: number | null;
  /** La transcription de l'appel, telle que Flunter la rend (15/12/2026). */
  transcription: string | null;
  /** Son résumé par Flunter. */
  resumeTranscription: string | null;
  /**
   * Lot « Listes par BM » 3 (16/12/2026) : l'appelant tel que Flunter le
   * nomme, et la campagne de l'appel. NON CONFIRMÉS sur un vrai appel : lus
   * avec prudence, `null` quand ils manquent — l'auteur est alors à confirmer,
   * jamais deviné. Le reste du CRM ne les lit pas.
   */
  auteurUuid: string | null;
  auteurEmail: string | null;
  auteurNom: string | null;
  campagneUuid: string | null;
};

export type EchecFlunter = { succes: false; statut: number | null; message: string };
type Lu<T> = { succes: true; donnees: T } | EchecFlunter;

type Brut = Record<string, unknown>;
const objet = (v: unknown): Brut | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Brut) : null);
const texte = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const entier = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) ? v : null);

async function lireJson(lire: LecteurFlunter, cle: string, chemin: string): Promise<Lu<Brut>> {
  let reponse: Awaited<ReturnType<LecteurFlunter>>;
  try {
    reponse = await lire(`${ADRESSE_FLUNTER}${chemin}`, { headers: { "x-api-key": cle, Accept: "application/json" } });
  } catch {
    return { succes: false, statut: null, message: "Flunter ne répond pas. Rien n'a été importé ; réessayez plus tard." };
  }
  if (reponse.status === 401) return { succes: false, statut: 401, message: "Flunter refuse la clé d'API (expirée ou révoquée : à renouveler au coffre)." };
  if (reponse.status === 429) return { succes: false, statut: 429, message: "Flunter limite les appels : réessayez dans une minute." };
  if (!reponse.ok) return { succes: false, statut: reponse.status, message: `Flunter a répondu ${reponse.status}. Rien n'a été importé.` };
  const corps = objet(await reponse.json());
  if (!corps) return { succes: false, statut: reponse.status, message: "Réponse de Flunter illisible. Rien n'a été importé." };
  return { succes: true, donnees: corps };
}

/**
 * L'identifiant Flunter d'une personne du CRM, par son adresse. La liste des
 * utilisateurs n'est ouverte qu'à une clé d'administrateur ; à défaut, la clé
 * est peut-être celle de la personne elle-même (`/me`).
 */
export async function utilisateurFlunter(lire: LecteurFlunter, cle: string, email: string): Promise<Lu<string | null>> {
  const voulu = email.trim().toLowerCase();
  const liste = await lireJson(lire, cle, "/users");
  if (liste.succes && Array.isArray(liste.donnees.data)) {
    const trouve = liste.donnees.data.map(objet).find((u) => texte(u?.email)?.toLowerCase() === voulu);
    return { succes: true, donnees: texte(trouve?.uuid) };
  }
  if (!liste.succes && liste.statut !== 403) return liste;
  const moi = await lireJson(lire, cle, "/me");
  if (!moi.succes) return moi;
  const data = objet(moi.donnees.data);
  return { succes: true, donnees: texte(data?.email)?.toLowerCase() === voulu ? texte(data?.uuid) : null };
}

function lireAppel(brut: unknown): AppelFlunter | null {
  const appel = objet(brut);
  const uuid = texte(appel?.uuid);
  const le = texte(appel?.createdAt);
  if (!appel || !uuid || !le || Number.isNaN(new Date(le).getTime())) return null;
  const contact = objet(appel.contact);
  return {
    uuid,
    le: new Date(le),
    dureeSecondes: entier(appel.callDuration) ?? 0,
    statut: entier(appel.callStatus) ?? -1,
    entrant: appel.isIncoming === true,
    contactUuid: texte(contact?.uuid),
    contactEmail: texte(contact?.email),
    contactNom: texte(contact?.name),
    numero: texte(appel.to),
    issue: entier(appel.callOutcome),
    transcription: texte(appel.transcript),
    resumeTranscription: texte(appel.transcriptResume),
    auteurUuid: texte(objet(appel.user)?.uuid),
    auteurEmail: texte(objet(appel.user)?.email),
    auteurNom: texte(objet(appel.user)?.name),
    campagneUuid: texte(objet(appel.campaign)?.uuid),
  };
}

const jourIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/**
 * Les appels SORTANTS d'une personne sur une période (bornes incluses), toutes
 * pages. `utilisateurUuid` à `null` (lot « Listes par BM » 3) : ceux de TOUTE
 * l'organisation — la seule différence est l'absence du filtre par appelant.
 */
export async function lireAppels(
  lire: LecteurFlunter,
  cle: string,
  utilisateurUuid: string | null,
  du: Date,
  au: Date,
): Promise<Lu<{ appels: AppelFlunter[]; illisibles: number }>> {
  const appels: AppelFlunter[] = [];
  let illisibles = 0;
  // Un plafond : 50 pages de 1 000 appels suffisent largement à une période.
  for (let page = 1; page <= 50; page++) {
    const requete = new URLSearchParams({
      ...(utilisateurUuid !== null ? { "search[user][]": utilisateurUuid } : {}),
      "search[dateRange][from]": jourIso(du),
      "search[dateRange][to]": jourIso(au),
      "search[isIncoming]": "false",
      "sort[createdAt]": "ASC",
      page: String(page),
      limit: "1000",
    });
    const lu = await lireJson(lire, cle, `/calls?${requete}`);
    if (!lu.succes) return lu;
    const data = objet(lu.donnees.data);
    const resultats = data?.results;
    if (!Array.isArray(resultats)) return { succes: false, statut: null, message: "Réponse de Flunter illisible. Rien n'a été importé." };
    for (const brut of resultats) {
      const appel = lireAppel(brut);
      if (appel) appels.push(appel);
      else illisibles += 1;
    }
    const totalPages = entier(data?.totalPages) ?? 1;
    if (page >= totalPages) break;
  }
  return { succes: true, donnees: { appels, illisibles } };
}

export type ContactLuFlunter = {
  prenom: string | null;
  nom: string | null;
  email: string | null;
  telephones: string[];
  entreprise: string | null;
  poste: string | null;
  /**
   * Les champs personnalisés tels que Flunter les rend (texte seulement) :
   * un `PUT` les REMPLACE tous, il faut donc renvoyer ceux qu'on garde.
   * `null` si la réponse ne les porte pas.
   */
  champs: Record<string, string> | null;
  /**
   * Le statut du lead, s'il figure sur le contact. La spécification relue le
   * 10/12/2026 ne le documente PAS sur le contact : on le lit sous les noms
   * plausibles, et son absence ne change rien (à vérifier en recette).
   */
  statut: string | null;
};

/** Le statut d'un lead, sous l'une des formes plausibles (texte, ou objet à clé). */
export function lireStatutDuContact(contact: Record<string, unknown>): string | null {
  for (const nom of ["contactStatus", "status", "leadStatus", "statusKey"]) {
    const valeur = contact[nom];
    const direct = texte(valeur);
    if (direct) return direct;
    const enObjet = objet(valeur);
    const cle = texte(enObjet?.key) ?? texte(enObjet?.value) ?? texte(enObjet?.label);
    if (cle) return cle;
  }
  return null;
}

/** Un contact Flunter : de quoi le reconnaître, ou pré-remplir sa fiche. `null` si illisible. */
export async function lireContactFlunter(lire: LecteurFlunter, cle: string, uuid: string): Promise<ContactLuFlunter | null> {
  const lu = await lireJson(lire, cle, `/contacts/${encodeURIComponent(uuid)}`);
  if (!lu.succes) return null;
  const contact = objet(lu.donnees.data);
  if (!contact) return null;
  let prenom = texte(contact.firstName);
  let nom = texte(contact.lastName);
  // Seul le nom complet est parfois rempli : le premier mot fait le prénom.
  if (!prenom && !nom && texte(contact.name)) {
    const [premier, ...reste] = (texte(contact.name) ?? "").split(/\s+/);
    prenom = reste.length > 0 ? premier : null;
    nom = reste.length > 0 ? reste.join(" ") : premier;
  }
  return {
    prenom,
    nom,
    email: texte(contact.email),
    telephones: [contact.phone, contact.phone2, contact.phone3].map(texte).filter((t): t is string => t !== null),
    entreprise: texte(contact.company),
    poste: texte(contact.jobTitle),
    champs: champsPersonnalises(contact.customFields),
    statut: lireStatutDuContact(contact),
  };
}

function champsPersonnalises(v: unknown): Record<string, string> | null {
  const brut = objet(v);
  if (!brut) return null;
  const rendus: Record<string, string> = {};
  for (const [cle, valeur] of Object.entries(brut)) if (typeof valeur === "string") rendus[cle] = valeur;
  return rendus;
}

/** Le téléphone d'un contact Flunter, quand l'appel ne porte pas d'email connu. */
export async function telephonesDuContact(lire: LecteurFlunter, cle: string, uuid: string): Promise<string[]> {
  return (await lireContactFlunter(lire, cle, uuid))?.telephones ?? [];
}

/**
 * Les issues d'appel de l'organisation, actives ou non : un appel ancien peut
 * porter une issue désactivée depuis. Lues dans les préférences
 * (`GET /organization/preferences`) ; l'ancien chemin
 * (`/organization/preferences/outcomes`, déprécié) sert de repli.
 */
export async function lireIssuesFlunter(
  lire: LecteurFlunter,
  cle: string,
): Promise<Lu<{ valeur: number; libelle: string; active: boolean }[]>> {
  const { lirePreferencesFlunter } = await import("@/lib/flunter/preferences");
  const preferences = await lirePreferencesFlunter(lire, cle);
  if (preferences.succes && preferences.donnees.issues.length > 0) return { succes: true, donnees: preferences.donnees.issues };
  const lu = await lireJson(lire, cle, "/organization/preferences/outcomes");
  if (!lu.succes) return lu;
  const data = objet(lu.donnees.data);
  if (!data) return { succes: false, statut: null, message: "Réponse de Flunter illisible (issues d'appel)." };
  const issues = Object.values(data)
    .map(objet)
    .map((issue) => ({ valeur: entier(issue?.value), libelle: texte(issue?.label), active: issue?.enabled !== false }))
    .filter((issue): issue is { valeur: number; libelle: string; active: boolean } => issue.valeur !== null && issue.libelle !== null)
    .sort((a, b) => a.valeur - b.valeur);
  return { succes: true, donnees: issues };
}

/** Lot « Listes par BM » 3 : un utilisateur de l'organisation Flunter. */
export type UtilisateurFlunter = { uuid: string; email: string | null; nom: string | null };

/** Tous les utilisateurs Flunter (clé de manager ou d'administrateur). */
export async function lireUtilisateursFlunter(lire: LecteurFlunter, cle: string): Promise<Lu<UtilisateurFlunter[]>> {
  const liste = await lireJson(lire, cle, "/users");
  if (!liste.succes) return liste;
  if (!Array.isArray(liste.donnees.data)) return { succes: false, statut: null, message: "Réponse de Flunter illisible (utilisateurs)." };
  const utilisateurs: UtilisateurFlunter[] = [];
  for (const brut of liste.donnees.data) {
    const u = objet(brut);
    const uuid = texte(u?.uuid);
    if (!uuid) continue;
    const nom = texte(u?.name) ?? ([texte(u?.firstName), texte(u?.lastName)].filter(Boolean).join(" ") || null);
    utilisateurs.push({ uuid, email: texte(u?.email), nom });
  }
  return { succes: true, donnees: utilisateurs };
}

/**
 * Lot « Listes par BM » 2 : le nom et le propriétaire ACTUELS d'une campagne
 * (`GET /v1/campaigns/{uuid}`), pour vérifier qu'un changement de
 * propriétaire a bien été pris. `null` si la réponse ne se lit pas.
 */
export async function lireCampagneFlunter(
  lire: LecteurFlunter,
  cle: string,
  uuid: string,
): Promise<Lu<{ nom: string | null; proprietaireUuid: string | null } | null>> {
  const lu = await lireJson(lire, cle, `/campaigns/${encodeURIComponent(uuid)}`);
  if (!lu.succes) return lu;
  const data = objet(lu.donnees.data);
  const campagne = objet(data?.campaign) ?? data;
  if (!campagne) return { succes: true, donnees: null };
  return { succes: true, donnees: { nom: texte(campagne.name), proprietaireUuid: texte(objet(campagne.owner)?.uuid) } };
}
