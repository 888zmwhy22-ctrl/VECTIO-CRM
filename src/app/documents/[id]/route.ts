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
import { utilisateurCourant } from "@/lib/utilisateur-courant";

export const dynamic = "force-dynamic";

export async function GET(_requete: Request, { params }: { params: Promise<{ id: string }> }) {
  // En ligne, Easy Auth a déjà refusé tout visiteur non connecté ; en local,
  // il faut s'être déclaré. Dans les deux cas : pas d'identité, pas de fichier.
  const utilisateur = await utilisateurCourant();
  if (!utilisateur) return new Response("Connexion requise.", { status: 401 });

  const { id } = await params;
  const resultat = await lireDocument(id);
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
