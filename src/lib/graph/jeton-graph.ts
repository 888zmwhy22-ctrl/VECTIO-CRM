/**
 * =============================================================================
 *  Jetons Microsoft Graph — le seul endroit qui en obtient
 * =============================================================================
 *  Même patron que `src/lib/documents/stockage.ts` : une mécanique, un seul
 *  fichier, et le reste du code ne sait pas comment elle marche.
 *
 *  POURQUOI DEUX FICHIERS DE JETONS DANS LE PROJET. `src/lib/api/jeton.ts` lit
 *  un jeton qu'on nous PRÉSENTE, pour savoir qui appelle le CRM. Celui-ci
 *  DEMANDE un jeton à Microsoft, pour que le CRM puisse appeler Graph au nom
 *  de quelqu'un. Deux sens opposés, deux fichiers.
 *
 *  LE FLUX, en trois temps :
 *
 *    1. `urlAutorisation()` envoie la personne chez Microsoft. On y joint un
 *       « défi » PKCE et un jeton anti-rejeu (`state`).
 *    2. Microsoft la renvoie avec un code. `echangerLeCode()` l'échange contre
 *       un jeton d'accès (une heure) et un jeton de rafraîchissement (des
 *       mois). Seul le second est conservé, et chiffré.
 *    3. `jetonDAcces()` rend un jeton valide : celui du cache s'il l'est
 *       encore, sinon il le renouvelle avec le jeton de rafraîchissement.
 *
 *  PKCE MÊME AVEC UN SECRET CLIENT. Il coûte dix lignes et il ferme le cas où
 *  le code d'autorisation fuirait — par un journal de serveur mandataire, par
 *  un historique de navigateur : sans le vérificateur, le code ne vaut rien.
 *
 *  EN `fetch` NU, comme `stockage-sharepoint.ts` : une bibliothèque de plus à
 *  suivre pour deux appels POST ne se justifie pas.
 * =============================================================================
 */

import { createHash, randomBytes } from "node:crypto";

/**
 * Portées demandées — LA liste des droits Microsoft Graph du CRM, écrite une
 * fois. Toute modification se répercute dans EXPLOITATION.md (section 2 bis,
 * étape B, et la page de l'administrateur Microsoft 365), car chaque portée
 * ajoutée demande un nouveau consentement d'administrateur.
 *
 * DÉCISION DU 18/11/2026 (lot 3b) : la mise en ligne démarre avec QUATRE
 * droits. Lire les emails et les réunions Teams attendra le point I2 de
 * l'audit (une transcription peut contenir l'entretien d'un candidat), sur
 * décision du propriétaire.
 */
export const PORTEES_DEMANDEES = [
  "offline_access",
  "User.Read",
  // Lot 10e : l'email d'information RGPD d'un candidat sourcé, et RIEN
  // d'autre — un envoi par message, après aperçu et clic sur « Envoyer ».
  "Mail.Send",
  // Les rendez-vous passés, proposés à la consignation.
  "Calendars.Read",
] as const;

/**
 * Les portées que des fonctions livrées savent utiliser, mais que le CRM NE
 * DEMANDE PAS encore. Tant qu'une portée est ici, la fonction qui en dépend
 * se déclare fermée au lieu d'échouer chez Microsoft : la remontée des
 * emails (`Mail.Read`). L'analyse de réunion (et ses portées Teams) a été
 * supprimée au lot 0 bis : un outil externe enregistre les réunions. La déplacer dans `PORTEES_DEMANDEES` rouvre la fonction.
 */
export const PORTEES_EN_ATTENTE = [
  "Mail.Read",
] as const;

export type PorteeGraph = (typeof PORTEES_DEMANDEES)[number] | (typeof PORTEES_EN_ATTENTE)[number];

/**
 * Une portée est-elle demandée par le CRM ? `demandees` ne se passe que dans
 * les tests, pour éprouver une fonction comme si sa portée était ouverte.
 */
export function porteeOuverte(
  portee: PorteeGraph,
  demandees: readonly string[] = PORTEES_DEMANDEES,
): boolean {
  return demandees.includes(portee);
}

type Reglages = { tenant: string; client: string; secret: string };

/** Les trois valeurs de l'inscription d'application, ou `null` si absentes. */
export function reglagesGraph(): Reglages | null {
  const tenant = process.env.TENANT_ENTRA;
  const client = process.env.IDENTIFIANT_CLIENT_GRAPH;
  const secret = process.env.SECRET_CLIENT_GRAPH;

  return tenant && client && secret ? { tenant, client, secret } : null;
}

function pointDeTerminaison(tenant: string, quoi: "authorize" | "token"): string {
  return `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/${quoi}`;
}

// -----------------------------------------------------------------------------
//  1. Envoyer la personne chez Microsoft
// -----------------------------------------------------------------------------

export type DepartAutorisation = {
  url: string;
  /** À garder côté serveur le temps de l'aller-retour, puis à comparer. */
  etat: string;
  verificateur: string;
};

/** Caractères sûrs dans une URL, et acceptés par PKCE. */
function aleatoireUrl(octets: number): string {
  return randomBytes(octets).toString("base64url");
}

export function urlAutorisation(adresseDeRetour: string): DepartAutorisation | null {
  const reglages = reglagesGraph();
  if (!reglages) return null;

  const verificateur = aleatoireUrl(48);
  const defi = createHash("sha256").update(verificateur).digest("base64url");
  const etat = aleatoireUrl(24);

  const parametres = new URLSearchParams({
    client_id: reglages.client,
    response_type: "code",
    redirect_uri: adresseDeRetour,
    response_mode: "query",
    scope: PORTEES_DEMANDEES.join(" "),
    state: etat,
    code_challenge: defi,
    code_challenge_method: "S256",
    // Redemande le consentement si une portée a été ajoutée depuis la dernière
    // connexion : sans cela, Microsoft rendrait un jeton aux anciennes portées
    // et l'appel échouerait beaucoup plus loin, sans rien dire d'utile.
    prompt: "select_account",
  });

  return {
    url: `${pointDeTerminaison(reglages.tenant, "authorize")}?${parametres}`,
    etat,
    verificateur,
  };
}

// -----------------------------------------------------------------------------
//  2. Échanger le code, et renouveler
// -----------------------------------------------------------------------------

type ReponseJeton = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
  error_description?: string;
};

export type JetonsObtenus = {
  jetonDAcces: string;
  jetonDeRafraichissement: string;
  /** Instant au-delà duquel le jeton d'accès n'est plus utilisable. */
  expireA: number;
  portees: string;
};

async function demanderJeton(
  corps: Record<string, string>,
  appeler: typeof fetch,
): Promise<JetonsObtenus | { erreur: string }> {
  const reglages = reglagesGraph();
  if (!reglages) return { erreur: "L'inscription d'application Microsoft n'est pas configurée." };

  const reponse = await appeler(pointDeTerminaison(reglages.tenant, "token"), {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: reglages.client,
      client_secret: reglages.secret,
      ...corps,
    }),
  });

  const charge = (await reponse.json()) as ReponseJeton;

  if (!reponse.ok || !charge.access_token || !charge.refresh_token) {
    // Le détail de Microsoft part dans les journaux, pas à l'écran : il
    // contient l'identifiant de la requête et parfois celui du tenant.
    console.error("Graph — jeton refusé", charge.error, charge.error_description);
    return { erreur: messageLisible(charge.error) };
  }

  return {
    jetonDAcces: charge.access_token,
    jetonDeRafraichissement: charge.refresh_token,
    // Une minute de marge : un jeton qui expire pendant l'appel qu'il autorise
    // produirait un 401 incompréhensible.
    expireA: Date.now() + ((charge.expires_in ?? 3600) - 60) * 1000,
    portees: charge.scope ?? PORTEES_DEMANDEES.join(" "),
  };
}

/**
 * Traduit les erreurs d'OAuth en français, pour celles qui appellent une
 * action de la personne. Les autres restent génériques : lui demander de
 * corriger ce qu'elle ne peut pas corriger ne l'aide pas.
 */
function messageLisible(erreur: string | undefined): string {
  if (erreur === "invalid_grant") {
    return "Cette autorisation a expiré ou a été révoquée côté Microsoft. Reconnectez votre compte.";
  }
  if (erreur === "invalid_client") {
    return "Le secret de l'inscription d'application est invalide ou expiré. Voir docs/EXPLOITATION.md, section 2 bis.";
  }
  return "Microsoft a refusé la connexion. L'incident est enregistré.";
}

export async function echangerLeCode(
  code: string,
  verificateur: string,
  adresseDeRetour: string,
  appeler: typeof fetch = fetch,
) {
  return demanderJeton(
    {
      grant_type: "authorization_code",
      code,
      redirect_uri: adresseDeRetour,
      code_verifier: verificateur,
      scope: PORTEES_DEMANDEES.join(" "),
    },
    appeler,
  );
}

export async function renouveler(
  jetonDeRafraichissement: string,
  appeler: typeof fetch = fetch,
) {
  return demanderJeton(
    {
      grant_type: "refresh_token",
      refresh_token: jetonDeRafraichissement,
      scope: PORTEES_DEMANDEES.join(" "),
    },
    appeler,
  );
}

// -----------------------------------------------------------------------------
//  3. Le cache des jetons d'accès
// -----------------------------------------------------------------------------

/**
 * Jetons d'accès en cours de validité, par utilisateur.
 *
 * EN MÉMOIRE, ET JAMAIS EN BASE, c'est le point : un jeton d'accès vit une
 * heure et ne sert qu'à l'instance qui l'a demandé. L'écrire en base
 * multiplierait les copies d'un secret pour n'économiser qu'un aller-retour.
 * Un redémarrage vide le cache, et le jeton de rafraîchissement le reconstruit
 * sans que personne ne s'en aperçoive. Même arbitrage, et mêmes limites, que
 * `src/lib/limitation.ts` : une seule instance aujourd'hui.
 */
const cacheJetons = new Map<string, { valeur: string; expireA: number }>();

export function memoriserJeton(utilisateurId: string, jetons: JetonsObtenus): void {
  cacheJetons.set(utilisateurId, { valeur: jetons.jetonDAcces, expireA: jetons.expireA });
}

export function jetonEnCache(utilisateurId: string): string | null {
  const jeton = cacheJetons.get(utilisateurId);
  if (!jeton) return null;
  if (Date.now() >= jeton.expireA) {
    cacheJetons.delete(utilisateurId);
    return null;
  }
  return jeton.valeur;
}

export function oublierJeton(utilisateurId: string): void {
  cacheJetons.delete(utilisateurId);
}

/** Vide tout le cache — pour les tests, qui ne doivent pas se contaminer. */
export function oublierTousLesJetons(): void {
  cacheJetons.clear();
}

/**
 * Les portées OpenID Connect : Microsoft les accorde, mais ne les RECOPIE
 * JAMAIS dans le champ `scope` de sa réponse de jeton, qui ne liste que les
 * portées de ressource (User.Read, Mail.Send, Calendars.Read). Les compter
 * comme manquantes affichait « Permissions accordées incomplètes :
 * offline_access » sur une connexion qui marche. Leur accord se prouve
 * autrement : `demanderJeton` EXIGE un `refresh_token`, que Microsoft ne rend
 * qu'avec `offline_access`.
 */
const PORTEES_OIDC_NON_RECOPIEES = new Set(["offline_access", "openid", "profile", "email"]);

/** Les portées accordées qui manquent par rapport à celles demandées. */
export function porteesManquantes(accordees: string): string[] {
  const obtenues = new Set(accordees.toLowerCase().split(/\s+/).filter(Boolean));

  return PORTEES_DEMANDEES.filter(
    (portee) => !PORTEES_OIDC_NON_RECOPIEES.has(portee.toLowerCase()) && !obtenues.has(portee.toLowerCase()),
  );
}
