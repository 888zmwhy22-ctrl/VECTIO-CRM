/**
 * Téléchargement d'un modèle de la bibliothèque (lot 11a). Tout se décide dans
 * le service : la version en vigueur pour tous, l'historique pour qui gère la
 * bibliothèque. Tout refus est une 404 (règle 10).
 */

import { lireFichierBibliotheque } from "@/lib/services/bibliotheque";
import { contexteLecture } from "@/lib/utilisateur-courant";

export const dynamic = "force-dynamic";

export async function GET(_requete: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const resultat = await lireFichierBibliotheque(id, await contexteLecture());
  if (!resultat.succes) return new Response(resultat.message, { status: 404 });
  const { nomFichier, typeMime, contenu } = resultat.donnees;
  return new Response(new Uint8Array(contenu), {
    headers: {
      "Content-Type": typeMime,
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(nomFichier)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
