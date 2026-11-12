/**
 * =============================================================================
 *  Le flux « l'activité a bougé » (lot 10b)
 * =============================================================================
 *  Le tableau de bord s'y abonne pour se mettre à jour sans qu'on recharge la
 *  page. Chaque message est VIDE : il dit seulement « recalcule-toi ». L'écran
 *  relance alors son rendu serveur, qui relit tout avec le périmètre de qui
 *  regarde — ce flux ne transporte donc aucune donnée, et ne peut rien
 *  apprendre à personne (`src/lib/signaux-activite.ts`).
 *
 *  MÊMES GARANTIES QUE LE FLUX DES ANNONCES (règle 30) : un premier octet à la
 *  connexion — sans lui, `EventSource` rouvre en boucle —, aucun « ping »,
 *  aucun minuteur. Azure coupe un flux resté silencieux, le navigateur se
 *  reconnecte de lui-même. Rien à rejouer à la reconnexion : un signal manqué
 *  pendant la coupure est rattrapé par le premier qui suit, et l'écran
 *  demande de toute façon un rendu en se reconnectant.
 *
 *  Pas une opération du catalogue (règle 22) : c'est un transport, comme
 *  `/api/annonces`.
 * =============================================================================
 */

import { ecouterActivite } from "@/lib/signaux-activite";
import { utilisateurCourant } from "@/lib/utilisateur-courant";

export const dynamic = "force-dynamic";

export async function GET(requete: Request): Promise<Response> {
  // Sans identité, pas de flux : un signal vide reste un flux ouvert à un
  // inconnu.
  if (!(await utilisateurCourant())) {
    return new Response("Accès non autorisé", { status: 401 });
  }

  const encodeur = new TextEncoder();

  const flux = new ReadableStream<Uint8Array>({
    start(controleur) {
      let ouvert = true;
      const ecrire = (texte: string) => {
        if (!ouvert) return;
        try {
          controleur.enqueue(encodeur.encode(texte));
        } catch {
          ouvert = false;
        }
      };

      // Le premier octet, UNE fois : un commentaire SSE, ignoré par le client.
      ecrire(`: flux ouvert\n\n`);

      const arreter = ecouterActivite(() => ecrire(`event: activite\ndata: {}\n\n`));

      requete.signal.addEventListener("abort", () => {
        ouvert = false;
        arreter();
        try {
          controleur.close();
        } catch {
          // Déjà fermé.
        }
      });
    },
  });

  return new Response(flux, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    },
  });
}
