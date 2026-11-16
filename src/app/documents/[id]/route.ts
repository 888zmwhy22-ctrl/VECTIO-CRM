/**
 * =============================================================================
 *  Téléchargement d'un document
 * =============================================================================
 *  Le fichier passe TOUJOURS par le CRM, jamais par une adresse SharePoint
 *  donnée au navigateur : on vérifie qui le demande, et le chemin est le même
 *  en local et en ligne.
 *
 *  Les en-têtes interdisent au navigateur d'exécuter quoi que ce soit : le
 *  fichier est proposé au téléchargement (`attachment`), son type n'est pas
 *  deviné (`nosniff`), et il n'est gardé dans aucun cache — un CV est une
 *  donnée personnelle.
 * =============================================================================
 */

import { lireDocument } from "@/lib/services/documents";
import { contexteLecture } from "@/lib/utilisateur-courant";

export const dynamic = "force-dynamic";

export async function GET(_requete: Request, { params }: { params: Promise<{ id: string }> }) {
  // TOUT SE DÉCIDE DANS LE SERVICE, avec la règle de la fiche parente
  // (`refusSurDocument`) : sans identité, le périmètre est vide et rien ne
  // passe. Et TOUT REFUS EST UNE 404 : une adresse refusée ne doit pas se
  // distinguer d'une adresse qui n'existe pas (règle 10).
  const { id } = await params;
  const resultat = await lireDocument(id, await contexteLecture());
  if (!resultat.succes) return new Response(resultat.message, { status: 404 });

  const { nomFichier, typeMime, contenu } = resultat.donnees;

  return new Response(new Uint8Array(contenu), {
    headers: {
      "Content-Type": typeMime,
      // `filename*` : encodage qui garde les accents des noms de fichiers.
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(nomFichier)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
