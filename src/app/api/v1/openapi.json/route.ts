/**
 * =============================================================================
 *  /api/v1/openapi.json
 * =============================================================================
 *  La description de l'API, engendrée à chaque appel depuis le catalogue.
 *
 *  POURQUOI SERVIE SANS JETON : un document OpenAPI ne contient aucune donnée
 *  métier — seulement la forme des requêtes. Le réclamer authentifié
 *  obligerait un client (ou un générateur de code) à s'identifier avant même
 *  de savoir ce qu'il peut demander, pour protéger une information qui n'en a
 *  pas besoin. L'adresse est en revanche derrière l'authentification de
 *  l'application en ligne, comme tout le reste sauf `/sante`.
 * =============================================================================
 */

import type { NextRequest } from "next/server";
import { documentOpenApi } from "@/lib/api/openapi";

export const dynamic = "force-dynamic";

export async function GET(requete: NextRequest) {
  const document = documentOpenApi(requete.nextUrl.origin);

  return new Response(JSON.stringify(document, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      // Un document engendré depuis le code ne doit pas être servi depuis un
      // cache : il change avec le code, pas avec le temps.
      "cache-control": "no-store",
    },
  });
}
