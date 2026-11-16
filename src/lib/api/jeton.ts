/**
 * =============================================================================
 *  Jetons d'appel de l'API
 * =============================================================================
 *  Un navigateur arrive avec une session : App Service l'a authentifié auprès
 *  d'Entra ID et pose l'en-tête `X-MS-CLIENT-PRINCIPAL`. Un SCRIPT ou un
 *  assistant IA, lui, n'a pas de session — il présente un jeton porteur
 *  (`Authorization: Bearer …`). Ce fichier, et lui seul, sait lire ce jeton.
 *
 *  DEUX SOURCES, UNE SEULE SORTIE : quel que soit le chemin, on en ressort
 *  avec un `PrincipalClient` — la même forme que celle d'Easy Auth. La suite
 *  du code ne sait pas, et n'a pas à savoir, comment l'appelant s'est
 *  identifié. C'est ce qui permet à `utilisateur-courant.ts` de rester le
 *  SEUL endroit qui décide « qui agit » (règle 10).
 *
 *  EN LIGNE, le jeton est un JWT émis par Microsoft Entra ID : signature
 *  vérifiée contre les clés publiques du tenant, émetteur et audience
 *  contrôlés, expiration comprise. En LOCAL, il n'y a pas de tenant : les
 *  jetons de développement sont déclarés dans `.env`, en clair et sans
 *  cérémonie, parce qu'ils n'ouvrent qu'une base qui tourne sur le poste.
 *  C'est le même arbitrage que l'écran `/connexion` (règle 13 : un seul
 *  endroit sait s'il tourne en local ou sur Azure).
 * =============================================================================
 */

import { createRemoteJWKSet, jwtVerify } from "jose";
import {
  AUTHENTIFICATION_ENTRA,
  AUTHENTIFICATION_LOCALE,
  modeAuthentification,
} from "@/lib/authentification";
import { oidLocal, type PrincipalClient } from "@/lib/principal-client";

/** En-tête standard du jeton porteur. */
export const EN_TETE_AUTORISATION = "authorization";

/** Extrait la valeur d'un en-tête `Authorization: Bearer …`. */
export function lireJetonPorteur(enTete: string | null | undefined): string | null {
  if (!enTete) return null;
  const [schema, valeur] = enTete.trim().split(/\s+/, 2);
  if (!schema || schema.toLowerCase() !== "bearer" || !valeur) return null;
  return valeur;
}

// -----------------------------------------------------------------------------
//  En local : des jetons déclarés dans .env
// -----------------------------------------------------------------------------

/**
 * Jetons de développement, au format `jeton:email,autre:email`.
 *
 * Ils n'existent QUE lorsque l'authentification est locale. En ligne, cette
 * fonction renvoie une table vide même si la variable est renseignée : un
 * jeton en clair dans la configuration ne doit jamais ouvrir la production.
 */
function jetonsLocaux(): Map<string, string> {
  const table = new Map<string, string>();
  // Le mode local doit être ÉCRIT : une variable absente ou mal orthographiée
  // n'ouvre pas les jetons de développement (audit du 16/11/2026, B3).
  if (modeAuthentification() !== AUTHENTIFICATION_LOCALE) return table;

  for (const paire of (process.env.JETONS_API_LOCAUX ?? "").split(",")) {
    const [jeton, email] = paire.split(":").map((morceau) => morceau.trim());
    if (jeton && email) table.set(jeton, email.toLowerCase());
  }
  return table;
}

function principalLocal(jeton: string): PrincipalClient | null {
  const email = jetonsLocaux().get(jeton);
  if (!email) return null;

  // La fiche se rattache par son `entraOid` en développement comme en ligne :
  // ce chemin est ainsi exercé tous les jours, au lieu d'être découvert le
  // jour de la mise en ligne. L'identifiant vient de `oidLocal`, le seul
  // endroit qui le fabrique — c'est l'écran `/connexion` qui lit la même
  // fiche, et deux conventions différentes se réécrivaient l'une l'autre.
  const [avantArobase] = email.split("@");
  return { oid: oidLocal(email), email, prenom: avantArobase, nom: "" };
}

// -----------------------------------------------------------------------------
//  En ligne : un JWT de Microsoft Entra ID
// -----------------------------------------------------------------------------

/**
 * Jeu de clés publiques du tenant, mis en cache par `jose` : il ne refait un
 * appel réseau que lorsqu'une clé inconnue apparaît (rotation).
 */
let clesEntra: ReturnType<typeof createRemoteJWKSet> | null = null;

function clesDuTenant(tenant: string) {
  clesEntra ??= createRemoteJWKSet(
    new URL(`https://login.microsoftonline.com/${tenant}/discovery/v2.0/keys`),
  );
  return clesEntra;
}

type RevendicationsEntra = {
  oid?: string;
  preferred_username?: string;
  upn?: string;
  email?: string;
  given_name?: string;
  family_name?: string;
  name?: string;
};

/**
 * Vérifie un jeton Entra ID et en tire une identité, ou `null`.
 *
 * TOUT ÉCHEC REND `null`, sans distinction : signature invalide, jeton
 * expiré, audience étrangère, clé inconnue. Dire à un appelant LAQUELLE de
 * ces conditions a échoué l'aide surtout à fabriquer un jeton acceptable.
 */
async function principalEntra(jeton: string): Promise<PrincipalClient | null> {
  const tenant = process.env.TENANT_ENTRA;
  const audience = process.env.IDENTIFIANT_CLIENT_ENTRA;
  if (!tenant || !audience) return null;

  try {
    const { payload } = await jwtVerify<RevendicationsEntra>(jeton, clesDuTenant(tenant), {
      issuer: `https://login.microsoftonline.com/${tenant}/v2.0`,
      audience: [audience, `api://${audience}`],
    });

    const email = (payload.preferred_username ?? payload.upn ?? payload.email ?? "")
      .trim()
      .toLowerCase();
    if (!email) return null;

    const complet = (payload.name ?? "").trim().split(/\s+/);
    return {
      oid: payload.oid ?? "",
      email,
      prenom: payload.given_name ?? complet[0] ?? "",
      nom: payload.family_name ?? complet.slice(1).join(" "),
    };
  } catch (erreur) {
    console.warn("API — jeton refusé", erreur instanceof Error ? erreur.message : erreur);
    return null;
  }
}

/**
 * Identité portée par un jeton, ou `null` s'il n'y en a pas d'exploitable.
 * C'est le seul point d'entrée de ce fichier.
 */
export async function principalDuJeton(
  enTeteAutorisation: string | null | undefined,
): Promise<PrincipalClient | null> {
  const jeton = lireJetonPorteur(enTeteAutorisation);
  if (!jeton) return null;

  const mode = modeAuthentification();
  if (mode === AUTHENTIFICATION_ENTRA) return principalEntra(jeton);
  if (mode === AUTHENTIFICATION_LOCALE) return principalLocal(jeton);
  return null;
}
