/**
 * Le média d'une animation (lot G), pour l'annonce d'un R+, d'un D+ ou d'une
 * ouverture de compte. Tout se décide dans le service ; tout refus est une 404
 * (règle 10).
 */

import { lireMediaAnimation } from "@/lib/services/animations";
import { contexteLecture } from "@/lib/utilisateur-courant";

export const dynamic = "force-dynamic";

export async function GET(_requete: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const resultat = await lireMediaAnimation(id, await contexteLecture());
  if (!resultat.succes) return new Response(resultat.message, { status: 404 });
  const { typeMime, contenu } = resultat.donnees;
  return new Response(new Uint8Array(contenu), {
    headers: {
      "Content-Type": typeMime,
      "X-Content-Type-Options": "nosniff",
      // Un dépôt crée un NOUVEL identifiant : le même identifiant ne change
      // jamais de contenu, il peut donc rester en cache dans le navigateur.
      "Cache-Control": "private, max-age=86400, immutable",
    },
  });
}
