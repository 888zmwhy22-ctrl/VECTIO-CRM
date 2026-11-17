/**
 * =============================================================================
 *  Export CSV des traces d'accès (17/11/2026)
 * =============================================================================
 *  Les mêmes filtres que l'écran, le même service. L'export écrit lui-même
 *  une ligne au journal (`exporterTracesAcces`) : la liste de qui a vu quoi
 *  est une sortie de données comme une autre. Un refus répond 404, comme
 *  l'écran.
 * =============================================================================
 */

import { exporterTracesAcces } from "@/lib/services/traces-acces";
import { contexteLecture } from "@/lib/utilisateur-courant";

export const dynamic = "force-dynamic";

export async function GET(requete: Request): Promise<Response> {
  const parametres = Object.fromEntries(new URL(requete.url).searchParams.entries());
  const resultat = await exporterTracesAcces(parametres, await contexteLecture());
  if (!resultat.succes) {
    return new Response(resultat.code === "VALIDATION" ? resultat.message : "Page introuvable.", {
      status: resultat.code === "VALIDATION" ? 400 : 404,
    });
  }
  return new Response(resultat.donnees.contenu, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${resultat.donnees.nomFichier}"`,
      "cache-control": "no-store",
    },
  });
}
