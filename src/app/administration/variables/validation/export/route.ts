/**
 * =============================================================================
 *  Le fichier de paie d'un mois validé (lot « Variable »)
 * =============================================================================
 *  Il relit les lignes FIGÉES de la validation, jamais un calcul : l'export
 *  d'un mois se relit à l'identique dans deux ans. Le droit, et la ligne au
 *  journal, sont dans le service.
 * =============================================================================
 */

import { statutHttpDe } from "@/lib/api/reponses";
import { exporterValidationCsv } from "@/lib/services/paie-variable";
import { contexteLecture } from "@/lib/utilisateur-courant";

export async function GET(requete: Request) {
  const mois = new URL(requete.url).searchParams.get("mois");
  const resultat = await exporterValidationCsv({ mois }, await contexteLecture());
  if (!resultat.succes) return new Response(resultat.message, { status: statutHttpDe(resultat) });
  return new Response(resultat.donnees.contenu, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${resultat.donnees.nomFichier}"`,
      "Cache-Control": "no-store",
    },
  });
}
