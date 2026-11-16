/**
 * =============================================================================
 *  /api/mcp — le serveur MCP
 * =============================================================================
 *  L'adresse à laquelle Claude se branche pour lire et écrire dans le CRM.
 *
 *  TROIS CHOSES SE PASSENT ICI, DANS CET ORDRE, ET L'ORDRE COMPTE :
 *
 *    1. PROTECTION CONTRE LE « DNS REBINDING ». Le gestionnaire du SDK ne
 *       valide ni `Host` ni `Origin` — c'est écrit dans sa documentation. Sans
 *       ces deux contrôles, une page web ouverte dans le navigateur de la
 *       personne pourrait faire résoudre un domaine qu'elle contrôle vers
 *       127.0.0.1 et parler à son CRM local en son nom.
 *
 *    2. AUTHENTIFICATION. Le gestionnaire ne vérifie aucun jeton non plus :
 *       « strictement pass-through », dit sa documentation. C'est donc à nous
 *       de le faire, AVANT, avec la même fonction que l'API — un seul endroit
 *       décide qui agit (règle 10).
 *
 *    3. UN SERVEUR PAR REQUÊTE, lié au contexte de l'appelant. Un serveur
 *       partagé donnerait à tous les droits du premier arrivé.
 * =============================================================================
 */

import type { NextRequest } from "next/server";
import {
  createMcpHandler,
  hostHeaderValidationResponse,
  localhostAllowedHostnames,
  localhostAllowedOrigins,
  originValidationResponse,
} from "@modelcontextprotocol/server";
import { AUTHENTIFICATION_LOCALE, modeAuthentification } from "@/lib/authentification";
import { contexteDeRequete } from "@/lib/utilisateur-courant";
import { construireServeur } from "@/lib/mcp/serveur";
import { reponseErreur } from "@/lib/api/reponses";

export const dynamic = "force-dynamic";

/**
 * Noms d'hôtes acceptés.
 *
 * EN LOCAL, ceux de la machine. EN LIGNE, ceux que l'exploitant déclare — et
 * rien d'autre : accepter n'importe quel `Host` reviendrait à retirer le
 * contrôle. La liste ne se devine pas à partir de la requête, puisque c'est
 * précisément la requête que l'on vérifie.
 *
 * Le défaut est donc de REFUSER, et le message dit quoi renseigner. Un service
 * qui ne répond pas avec une explication claire vaut mieux qu'un service
 * ouvert dont personne ne sait qu'il l'est.
 */
function hotesAutorises(): string[] {
  const declares = (process.env.HOTES_MCP ?? "")
    .split(",")
    .map((hote) => hote.trim().toLowerCase())
    .filter(Boolean);

  return modeAuthentification() === AUTHENTIFICATION_LOCALE
    ? [...localhostAllowedHostnames(), ...declares]
    : declares;
}

function originesAutorisees(): string[] {
  const declares = (process.env.HOTES_MCP ?? "")
    .split(",")
    .map((hote) => hote.trim().toLowerCase())
    .filter(Boolean);

  return modeAuthentification() === AUTHENTIFICATION_LOCALE
    ? [...localhostAllowedOrigins(), ...declares]
    : declares;
}

async function servir(requete: NextRequest): Promise<Response> {
  const autorises = hotesAutorises();
  if (autorises.length === 0) {
    return reponseErreur(
      "PANNE",
      "Le serveur MCP n'est pas configuré : renseignez HOTES_MCP avec le nom d'hôte public du CRM.",
      503,
    );
  }

  const rejet =
    hostHeaderValidationResponse(requete, autorises) ??
    originValidationResponse(requete, originesAutorisees());
  if (rejet) return rejet;

  const identite = await contexteDeRequete(requete, "MCP");
  if (!identite.succes) {
    return new Response(
      JSON.stringify({
        jsonrpc: "2.0",
        error: { code: -32001, message: identite.message },
        id: null,
      }),
      {
        status: 401,
        headers: {
          "content-type": "application/json; charset=utf-8",
          "www-authenticate": 'Bearer realm="VECTIO CRM"',
        },
      },
    );
  }

  // Construit par requête : les outils capturent le contexte de la personne au
  // nom de qui le jeton agit, pas celui du serveur.
  const gestionnaire = createMcpHandler(() => construireServeur(identite.donnees));

  return gestionnaire.fetch(requete);
}

export async function POST(requete: NextRequest) {
  return servir(requete);
}

/** Le flux d'événements du transport « streamable HTTP ». */
export async function GET(requete: NextRequest) {
  return servir(requete);
}
