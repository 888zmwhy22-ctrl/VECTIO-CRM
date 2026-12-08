/**
 * =============================================================================
 *  Le flux des annonces (lot 9b)
 * =============================================================================
 *  Un flux SSE (`text/event-stream`) : la page s'y abonne une fois, et le
 *  serveur lui pousse les ouvertures de compte au fur et à mesure.
 *
 *  POURQUOI SSE ET PAS AUTRE CHOSE : c'est unidirectionnel — serveur vers
 *  navigateur —, ce qui est exactement le besoin ; ça passe sur HTTP sans
 *  configuration (les WebSockets demandent un réglage de plus sur App
 *  Service) ; et `EventSource` SE RECONNECTE TOUT SEUL, ce qui règle le point
 *  dur sans un seul minuteur de notre côté.
 *
 *  AUCUN MINUTEUR, ET C'EST STRUCTUREL (règles 16 et 20). Un flux SSE se tient
 *  d'ordinaire éveillé par un « ping » périodique ; nous n'en posons pas. Azure
 *  coupe un flux resté silencieux (230 secondes d'inactivité), le navigateur
 *  se reconnecte de lui-même, et le rattrapage se fait à la reconnexion grâce
 *  à `Last-Event-ID` : l'identifiant de la dernière annonce reçue revient dans
 *  l'en-tête, et on rejoue ce qui s'est passé entre-temps. Rien ne se réveille
 *  tout seul, et rien n'est perdu.
 *
 *  CETTE ROUTE N'EST PAS UNE OPÉRATION DU CATALOGUE (règle 22) : ce n'est pas
 *  une opération mais un TRANSPORT. Elle n'écrit rien, ne décide rien, et se
 *  contente de relire un service — `lireOuverture` et `ouverturesDepuis`, qui
 *  reçoivent le contexte comme les autres.
 *
 *  CE QU'ELLE N'ENVOIE PAS : rien à qui n'est pas connecté, et rien d'une
 *  société qui n'est pas la sienne (audit du 16/11/2026) — sauf au Groupe, ou
 *  si le réglage « annoncer à tout le groupe » est actif. La règle est dans
 *  `services/ouvertures.ts` (`recoitLOuverture`), pas ici.
 * =============================================================================
 */

import { ecouterLesAnnonces } from "@/lib/annonces";
import { versAnnonce } from "@/lib/annonce-ouverture";
import { lireOuverture, ouverturesDepuis, type Ouverture } from "@/lib/services/ouvertures";
import { lireAnnonceRPlus } from "@/lib/services/annonces-rplus";
import { contexteLecture, utilisateurCourant } from "@/lib/utilisateur-courant";

/** Jamais de cache : un flux mis en cache ne diffuse plus rien. */
export const dynamic = "force-dynamic";

/** Une annonce, au format SSE. L'`id` est ce que renverra `Last-Event-ID`. */
function evenement(ouverture: Ouverture): string {
  return `id: ${ouverture.id}\nevent: ouverture\ndata: ${JSON.stringify(versAnnonce(ouverture))}\n\n`;
}

export async function GET(requete: Request): Promise<Response> {
  // SANS IDENTITÉ, PAS DE FLUX.
  if (!(await utilisateurCourant())) {
    return new Response("Accès non autorisé", { status: 401 });
  }

  // QUI ÉCOUTE, lu une fois à la connexion : ses sociétés décident des
  // annonces qu'il reçoit (audit du 16/11/2026). Une reconnexion relit tout,
  // donc un rattachement changé vaut dès la coupure suivante.
  const contexte = await contexteLecture();

  const encodeur = new TextEncoder();
  const dernierVu = requete.headers.get("last-event-id");

  const flux = new ReadableStream<Uint8Array>({
    async start(controleur) {
      let ouvert = true;

      const ecrire = (texte: string) => {
        if (!ouvert) return;
        try {
          controleur.enqueue(encodeur.encode(texte));
        } catch {
          // Le navigateur est parti entre-temps : on cesse d'écrire plutôt
          // que de laisser l'exception remonter dans le bus.
          ouvert = false;
        }
      };

      // PREMIER OCTET TOUT DE SUITE, et ce n'est pas décoratif : tant que
      // rien n'a été écrit, la réponse reste en attente et le navigateur ne
      // considère pas le flux comme ouvert — `EventSource` rouvrait en
      // boucle, plusieurs fois par seconde. Trouvé à l'écran, en regardant
      // les requêtes réseau d'un onglet qui ne recevait rien.
      //
      // Une ligne commençant par « : » est un COMMENTAIRE SSE : la
      // spécification demande aux clients de l'ignorer. Elle sert donc
      // uniquement à vider le tampon. Elle est envoyée UNE fois, à la
      // connexion — ce n'est pas un « ping » périodique (règles 16 et 20).
      ecrire(`: flux ouvert\n\n`);

      // LE RATTRAPAGE ENSUITE. Si le navigateur revient après une coupure, il
      // renvoie la dernière annonce qu'il a reçue : on rejoue la suite avant
      // de brancher le direct, sinon une ouverture tombée dans l'intervalle
      // serait perdue.
      if (dernierVu) {
        try {
          for (const manquee of await ouverturesDepuis(dernierVu, contexte)) {
            ecrire(evenement(manquee));
          }
        } catch {
          // Base injoignable à la reconnexion : on ouvre quand même le direct
          // plutôt que de refuser le flux. Le rattrapage retentera à la
          // coupure suivante.
        }
      }

      const arreter = ecouterLesAnnonces((annonce) => {
        // Lot K : un R+ voyage par le même flux. PAS D'`id:` SUR SA LIGNE, et
        // c'est voulu : le navigateur renverrait cet identifiant dans
        // `Last-Event-ID`, et le rattrapage des ouvertures ne retrouverait
        // plus son repère. Un R+ manqué pendant une coupure ne se rejoue pas :
        // c'est une fête, pas une information à conserver.
        if ("positionnementId" in annonce) {
          void lireAnnonceRPlus(annonce.positionnementId, contexte)
            .then((resultat) => {
              if (resultat.succes) ecrire(`event: rplus\ndata: ${JSON.stringify(resultat.donnees)}\n\n`);
            })
            .catch(() => {
              // Une annonce perdue vaut mieux qu'un flux qui tombe.
            });
          return;
        }
        const { ouvertureId } = annonce;
        // LE BUS NE PORTE QU'UN IDENTIFIANT : on relit la base, pour que ce
        // qui s'affiche vienne d'elle et non d'un objet fabriqué en mémoire.
        void lireOuverture(ouvertureId, contexte)
          .then((resultat) => {
            if (resultat.succes) ecrire(evenement(resultat.donnees));
          })
          .catch(() => {
            // Une annonce perdue vaut mieux qu'un flux qui tombe.
          });
      });

      // L'ABONNEMENT SE DÉFAIT QUAND L'ONGLET SE FERME. Sans cela, chaque
      // onglet fermé laisserait un auditeur derrière lui et le processus en
      // porterait des milliers au bout d'une journée.
      requete.signal.addEventListener("abort", () => {
        ouvert = false;
        arreter();
        try {
          controleur.close();
        } catch {
          // Déjà fermé : rien à faire.
        }
      });
    },
  });

  return new Response(flux, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      // `no-transform` en plus de `no-cache` : certains intermédiaires
      // compressent et TAMPONNENT une réponse, ce qui retiendrait les
      // annonces jusqu'à ce que le tampon soit plein — c'est-à-dire jamais.
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      // Reconnu par nginx et par plusieurs relais : ne rien mettre en tampon.
      "x-accel-buffering": "no",
    },
  });
}
