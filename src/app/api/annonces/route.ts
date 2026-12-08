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
 *  à `Last-Event-ID`. Depuis le 08/12/2026, ce repère est un INSTANT,
 *  « t:<ms> », posé sur chaque événement et sur un événement `curseur` écrit
 *  une fois à la connexion : à la reconnexion (onglet rouvert, portable sorti
 *  de veille), on rejoue ouvertures ET R+ arrivés depuis, avec une marge
 *  (`lireCurseurDuFlux`) — la file du navigateur écarte les doublons. Un
 *  ancien repère (identifiant d'ouverture) est encore compris. Rien ne se
 *  réveille tout seul, et rien n'est perdu.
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
import { lireOuverture, ouverturesDepuis, ouverturesDepuisLe, type Ouverture } from "@/lib/services/ouvertures";
import { lireAnnonceRPlus, rPlusDepuisLe } from "@/lib/services/annonces-rplus";
import type { AnnonceRPlus } from "@/lib/annonce-rplus";
import { curseurDuFlux, lireCurseurDuFlux } from "@/lib/file-celebrations";
import { contexteLecture, utilisateurCourant } from "@/lib/utilisateur-courant";

/** Jamais de cache : un flux mis en cache ne diffuse plus rien. */
export const dynamic = "force-dynamic";

/**
 * Une annonce, au format SSE. L'`id` est ce que renverra `Last-Event-ID` à la
 * reconnexion : depuis le 08/12/2026, un REPÈRE DANS LE TEMPS (« t:… »), le
 * même pour l'ouverture et le R+ — c'est lui qui permet de rejouer les deux
 * après une mise en veille. La file de l'écran écarte ce qu'elle a déjà vu.
 */
function evenement(ouverture: Ouverture, instant: Date): string {
  return `id: ${curseurDuFlux(instant)}\nevent: ouverture\ndata: ${JSON.stringify(versAnnonce(ouverture))}\n\n`;
}

function evenementRPlus(annonce: AnnonceRPlus, instant: Date): string {
  return `id: ${curseurDuFlux(instant)}\nevent: rplus\ndata: ${JSON.stringify(annonce)}\n\n`;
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

      // LE RATTRAPAGE ENSUITE. Si le navigateur revient après une coupure
      // (onglet rouvert, ordinateur sorti de veille), il renvoie le dernier
      // repère reçu : on rejoue ce qui s'est passé depuis, ouvertures ET R+,
      // dans l'ordre, avant de brancher le direct.
      if (dernierVu) {
        try {
          const depuis = lireCurseurDuFlux(dernierVu, new Date());
          if (depuis) {
            const [ouvertures, rPlus] = await Promise.all([ouverturesDepuisLe(depuis, contexte), rPlusDepuisLe(depuis, contexte)]);
            const manquees = [
              ...ouvertures.map((o) => ({ instant: o.ouvertLe, texte: evenement(o, o.ouvertLe) })),
              ...rPlus.map((r) => ({ instant: r.instant, texte: evenementRPlus(r.annonce, r.instant) })),
            ].sort((a, b) => a.instant.getTime() - b.instant.getTime());
            for (const manquee of manquees) ecrire(manquee.texte);
          } else {
            // Un repère d'avant le 08/12/2026 : l'identifiant d'une ouverture.
            for (const manquee of await ouverturesDepuis(dernierVu, contexte)) ecrire(evenement(manquee, manquee.ouvertLe));
          }
        } catch {
          // Base injoignable à la reconnexion : on ouvre quand même le direct
          // plutôt que de refuser le flux. Le rattrapage retentera à la
          // coupure suivante.
        }
      }

      // LE REPÈRE DE CONNEXION, UNE FOIS : un événement « curseur » que
      // personne n'écoute, mais dont l'`id` devient le `Last-Event-ID` du
      // navigateur. Sans lui, un écran qui n'a encore rien reçu ne saurait
      // pas, à la sortie de veille, depuis quand rattraper. Ce n'est pas un
      // « ping » : il part à la connexion, jamais ensuite (règles 16 et 20).
      ecrire(`id: ${curseurDuFlux(new Date())}\nevent: curseur\ndata: {}\n\n`);

      const arreter = ecouterLesAnnonces((annonce) => {
        // Lot K : un R+ voyage par le même flux, avec le même repère.
        if ("positionnementId" in annonce) {
          void lireAnnonceRPlus(annonce.positionnementId, contexte)
            .then((resultat) => {
              if (resultat.succes) ecrire(evenementRPlus(resultat.donnees, new Date()));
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
            if (resultat.succes) ecrire(evenement(resultat.donnees, new Date()));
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
