/**
 * Téléchargement d'une version de modèle de document, pour la relire dans
 * Word. Tout se décide dans le service ; tout refus est une 404 (règle 10).
 */

import { lireVersionModele } from "@/lib/services/documents-mission";
import { contexteLecture } from "@/lib/utilisateur-courant";

export const dynamic = "force-dynamic";

export async function GET(_requete: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const resultat = await lireVersionModele(id, await contexteLecture());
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
