/**
 * =============================================================================
 *  Envoyer UN email, au nom de la personne connectée (lot 10e)
 * =============================================================================
 *  Le CRM lisait Microsoft ; depuis le lot 10e, il écrit UN type de message :
 *  l'information RGPD d'un candidat sourcé (article 14). Délégué, comme le
 *  reste (règle 25) : le message part de la boîte de qui clique, avec ses
 *  droits, et se retrouve dans ses éléments envoyés — la preuve d'envoi vit
 *  chez Microsoft autant que dans le CRM.
 *
 *  JAMAIS AUTOMATIQUE : un appel ici suit toujours un aperçu et un clic.
 *  L'adresse lue dans un CV peut être fausse, et un email parti ne se
 *  rattrape pas.
 * =============================================================================
 */

import { graphPost, type EchecGraph, type OptionsGraph } from "./appel";

export type EmailAEnvoyer = {
  destinataire: string;
  objet: string;
  /** Texte brut : pas de HTML fabriqué à partir d'un modèle saisi à l'écran. */
  corps: string;
};

export async function envoyerEmail(
  email: EmailAEnvoyer,
  acces: OptionsGraph,
): Promise<{ succes: true } | { succes: false; echec: EchecGraph }> {
  return graphPost(
    "/me/sendMail",
    {
      message: {
        subject: email.objet,
        body: { contentType: "Text", content: email.corps },
        toRecipients: [{ emailAddress: { address: email.destinataire } }],
      },
      // Dans les éléments envoyés de la personne : c'est aussi une preuve.
      saveToSentItems: true,
    },
    acces,
  );
}
