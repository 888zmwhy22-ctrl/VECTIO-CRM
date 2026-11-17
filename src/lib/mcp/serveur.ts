/**
 * =============================================================================
 *  Serveur MCP
 * =============================================================================
 *  La troisième porte du CRM, après l'interface et l'API — et c'est la même
 *  liste d'opérations qui la franchit.
 *
 *  UNE BOUCLE, PAS CINQUANTE DÉCLARATIONS. Les outils sont engendrés en
 *  parcourant `src/lib/api/catalogue.ts`. Écrire chaque outil à la main aurait
 *  garanti la dérive : un outil ajouté sans sa route, une route sans son
 *  outil, et les deux divergeant sur ce qu'ils acceptent. Ici, une opération
 *  déclarée est servie par les deux, ou par aucune.
 *
 *  LE SERVEUR EST LIÉ À QUI APPELLE. Il est construit par requête, avec le
 *  contexte de la personne au nom de qui le jeton agit. L'assistant n'a donc
 *  pas « les droits du serveur MCP » : il a exactement ceux de cette personne,
 *  périmètre compris. Un ingénieur d'affaires qui demande à Claude de lister
 *  les besoins du groupe n'obtient que les siens.
 *
 *  TOUTE ÉCRITURE PORTE LA MENTION « ASSISTANT IA ». Le contexte voyage avec
 *  `origine: "MCP"`, et le journal l'affiche sous ce libellé à côté du nom de
 *  la personne (voir `ORIGINES_ECRITURE` dans `referentiels.ts`). On peut donc
 *  toujours répondre à la question « qui a écrit ça, et par quel chemin ».
 * =============================================================================
 */

import { McpServer } from "@modelcontextprotocol/server";
import { MESSAGE_CADENCE } from "@/lib/actions-serveur";
import { cadenceAcceptable } from "@/lib/limitation";
import { executerOperation, OPERATIONS, type Operation } from "@/lib/api/catalogue";
import { VERSION_API } from "@/lib/api/openapi";
import { schemaOutil } from "@/lib/mcp/schema";
import type { Contexte } from "@/lib/services/contexte";

/** Ce que renvoie un outil : du texte, et rien d'autre. */
type ResultatOutil = {
  content: { type: "text"; text: string }[];
  isError?: boolean;
};

/**
 * Le résultat d'un service, rendu à l'assistant.
 *
 * UN REFUS N'EST PAS UNE PANNE : il revient avec `isError`, et surtout avec
 * SON MESSAGE. « Cette fiche est suivie par un collaborateur qui n'est pas
 * dans votre périmètre » est une phrase que l'assistant peut rapporter à la
 * personne, qui saura quoi faire. Lever une exception à la place ne lui
 * laisserait qu'un « échec de l'outil » à relayer.
 */
function enResultat(resultat: { succes: true; donnees: unknown } | { succes: false; message: string; erreurs?: Record<string, string[]> }): ResultatOutil {
  if (resultat.succes) {
    return { content: [{ type: "text", text: JSON.stringify(resultat.donnees) }] };
  }

  const details = resultat.erreurs
    ? Object.entries(resultat.erreurs)
        .map(([champ, messages]) => `  - ${champ} : ${messages.join(" ")}`)
        .join("\n")
    : "";

  return {
    content: [{ type: "text", text: details ? `${resultat.message}\n${details}` : resultat.message }],
    isError: true,
  };
}

/**
 * Description de l'outil : le résumé de l'opération, plus ce que l'assistant
 * doit savoir avant de l'appeler. On le dit à CHAQUE outil plutôt qu'une fois
 * dans les instructions du serveur : un assistant choisit un outil sur sa
 * description, et c'est là qu'il faut que la nuance soit lisible.
 */
function description(operation: Operation): string {
  const lignes = [operation.resume];

  if (operation.ecrit) {
    lignes.push(
      "Écriture : elle apparaîtra dans l'historique de la fiche avec la mention « Assistant IA », au nom de la personne dont vous portez le jeton.",
    );
  } else {
    lignes.push("Lecture seule.");
  }

  return lignes.join("\n");
}

/**
 * Construit un serveur pour un appelant donné.
 *
 * À appeler PAR REQUÊTE, jamais une fois pour toutes : le contexte qu'il
 * capture est celui de la personne authentifiée, et un serveur partagé
 * servirait à tous les droits du premier arrivé.
 */
export function construireServeur(appelant: { contexte: Contexte; email: string }): McpServer {
  const { contexte, email } = appelant;

  const serveur = new McpServer({
    name: "vectio-crm",
    version: VERSION_API,
  });

  for (const operation of OPERATIONS) {
    serveur.registerTool(
      operation.nom,
      {
        description: description(operation),
        inputSchema: schemaOutil(operation),
        annotations: {
          readOnlyHint: !operation.ecrit,
          // Rien ne se supprime dans ce CRM : archiver est réversible, et les
          // écritures sont journalisées. Le dire à l'assistant lui évite de
          // demander confirmation pour une action qui se défait.
          destructiveHint: false,
        },
      },
      async (arguments_) => {
        const { id, ...entree } = (arguments_ ?? {}) as Record<string, unknown>;

        // Même garde-fou que l'interface et l'API : un assistant qui boucle ne
        // doit pas saturer la base. La clé est distincte de celle de l'API,
        // pour qu'un script en cours n'épuise pas le quota de l'assistant.
        if (operation.ecrit && !cadenceAcceptable(`mcp-ecriture:${email}`)) {
          return { content: [{ type: "text", text: MESSAGE_CADENCE }], isError: true };
        }

        try {
          return enResultat(
            await executerOperation(operation, { id: typeof id === "string" ? id : "", entree }, contexte),
          );
        } catch (erreur) {
          // UNE PANNE NE RACONTE RIEN À L'ASSISTANT. Sans ce filet, le message
          // d'une contrainte PostgreSQL remontait tel quel — chemin de fichier
          // et nom de table compris — dans une conversation. Le détail va dans
          // les journaux du serveur, comme pour l'API (voir `reponsePanne`).
          console.error(`MCP — ${operation.nom}`, erreur);
          return {
            content: [
              {
                type: "text",
                text: "Le CRM n'a pas pu traiter cette demande. L'incident est enregistré ; n'insistez pas sans en parler à un administrateur.",
              },
            ],
            isError: true,
          };
        }
      },
    );
  }

  return serveur;
}

/** Nombre d'outils exposés, pour les tests et la documentation. */
export const NOMBRE_OUTILS = OPERATIONS.length;
