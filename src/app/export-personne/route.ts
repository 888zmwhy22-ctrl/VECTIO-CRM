/**
 * =============================================================================
 *  Export des données d'une personne (audit I7, droit d'accès RGPD)
 * =============================================================================
 *  `?genre=CANDIDAT|CONTACT|UTILISATEUR&id=…` : une archive .zip (page
 *  lisible, JSON, documents). Le service décide de tout — permission,
 *  périmètre, salaire — et écrit la ligne `EXPORT` au journal AVANT de rendre
 *  les données ; un refus reste un refus, jamais une archive vide.
 * =============================================================================
 */

import { statutHttpDe } from "@/lib/api/reponses";
import { construireArchive, nomArchive } from "@/lib/export-personne";
import { exporterDonneesPersonne } from "@/lib/services/export-personne";
import { contexteLecture } from "@/lib/utilisateur-courant";

export async function GET(requete: Request) {
  const parametres = Object.fromEntries(new URL(requete.url).searchParams.entries());
  const resultat = await exporterDonneesPersonne(parametres, await contexteLecture());
  if (!resultat.succes) return new Response(resultat.message, { status: statutHttpDe(resultat) });
  const archive = await construireArchive(resultat.donnees);
  return new Response(archive as unknown as BodyInit, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${nomArchive(resultat.donnees)}"`,
      "Cache-Control": "no-store",
    },
  });
}
