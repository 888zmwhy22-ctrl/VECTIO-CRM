/**
 * =============================================================================
 *  Claude — l'adaptateur d'extraction
 * =============================================================================
 *  LE SEUL FICHIER DU PROJET QUI PARLE À UN SERVICE D'IA. Un test
 *  d'architecture le vérifie : aucun autre module n'importe le SDK Anthropic.
 *
 *  POURQUOI LE SDK ET PAS DU `fetch` NU, contrairement à Microsoft Graph : le
 *  besoin n'est pas le même. Vers Graph, on fait deux GET ; ici, on veut une
 *  SORTIE STRUCTURÉE — un schéma imposé au modèle, et une réponse qui s'y
 *  conforme — plus le comptage des jetons pour le journal des appels. Le
 *  réécrire à la main reviendrait à recopier mal ce que le SDK fait bien.
 *
 *  LA SORTIE EST CONTRAINTE PAR LE SCHÉMA, PUIS REVALIDÉE. `zodOutputFormat`
 *  impose la forme au modèle ; `schemaExtraction.safeParse` la revérifie à
 *  l'arrivée. Ce n'est pas de la méfiance gratuite : ce qui entre dans le CRM
 *  est toujours revalidé, d'où qu'il vienne (règle 3), et un modèle reste un
 *  interlocuteur comme un autre — faillible, et parfois mis à jour sans
 *  prévenir.
 *
 *  LA CONSIGNE EST EN FRANÇAIS, et elle insiste sur un point : ne rien
 *  inventer. Une IA à qui l'on demande des besoins en trouve toujours ; un
 *  besoin imaginaire qui remonte dans l'entonnoir coûte plus cher qu'un besoin
 *  manqué, parce qu'on le découvre en appelant le client.
 * =============================================================================
 */

import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import {
  modeleIa,
  schemaExtraction,
  type DemandeExtraction,
  type ResultatIa,
  type ServiceIa,
} from "@/lib/ia/extraction";

/** Au-delà, la transcription est tronquée : une réunion de deux heures suffit. */
const CARACTERES_MAX = 120_000;

const CONSIGNE = [
  "Tu assistes un business manager d'une société de conseil en informatique.",
  "On te donne la transcription d'une réunion avec un client, et tu en tires",
  "un résumé, un compte rendu court, les besoins de recrutement exprimés et",
  "les prochaines actions annoncées.",
  "",
  "RÈGLES ABSOLUES :",
  "- N'INVENTE RIEN. Si aucun besoin n'a été exprimé, rends un tableau vide.",
  "  Un besoin imaginaire fait appeler un client pour rien ; un besoin manqué",
  "  se rattrape à la réunion suivante.",
  "- Ne déduis pas un besoin d'une simple évocation de technologie : il faut",
  "  que le client ait dit chercher quelqu'un.",
  "- Une action n'est une action que si quelqu'un s'est engagé à la faire.",
  "- Écris en français, au style du compte rendu : factuel, sans adjectif",
  "  inutile, sans formule de politesse.",
  "- La confiance exprime à quel point l'élément est EXPLICITE dans la",
  "  transcription, pas à quel point il te paraît pertinent.",
].join("\n");

export function serviceIaClaude(appelant?: Anthropic): ServiceIa {
  const modele = modeleIa();

  return {
    fournisseur: "anthropic",
    modele,

    async extraireDUneReunion(demande: DemandeExtraction): Promise<ResultatIa> {
      const cle = process.env.CLE_API_ANTHROPIC;
      if (!appelant && !cle) {
        return {
          succes: false,
          message:
            "CLE_API_ANTHROPIC est absente : le service d'IA est autorisé mais n'a pas de clé. Voir docs/EXPLOITATION.md.",
        };
      }

      const client = appelant ?? new Anthropic({ apiKey: cle });
      const transcription = demande.transcription.slice(0, CARACTERES_MAX);

      try {
        const reponse = await client.messages.parse({
          model: modele,
          max_tokens: 16000,
          system: CONSIGNE,
          messages: [
            {
              role: "user",
              content: [
                `Réunion : ${demande.sujet}`,
                demande.compte ? `Client : ${demande.compte}` : "Client : non identifié",
                "",
                "Transcription :",
                transcription,
              ].join("\n"),
            },
          ],
          output_config: { format: zodOutputFormat(schemaExtraction) },
        });

        // `parsed_output` vaut null quand la réponse n'a pas pu être lue selon
        // le schéma — un refus, une sortie tronquée. On ne force rien.
        if (!reponse.parsed_output) {
          console.error("IA — réponse illisible", reponse.stop_reason);
          return {
            succes: false,
            message:
              "Le service d'IA n'a pas rendu d'analyse exploitable. Réessayez, ou rédigez le compte rendu à la main.",
          };
        }

        // Revalidation : le format imposé n'est pas une garantie (règle 3).
        const analyse = schemaExtraction.safeParse(reponse.parsed_output);
        if (!analyse.success) {
          console.error("IA — analyse hors schéma", analyse.error.issues);
          return {
            succes: false,
            message: "L'analyse rendue ne correspond pas à ce qui était attendu. Rien n'a été écrit.",
          };
        }

        return {
          succes: true,
          extraction: analyse.data,
          jetonsEntree: reponse.usage.input_tokens,
          jetonsSortie: reponse.usage.output_tokens,
        };
      } catch (erreur) {
        // Le détail part dans les journaux : il contient l'identifiant de la
        // requête, parfois un extrait de la charge envoyée.
        console.error("IA — appel en échec", erreur);
        return { succes: false, message: messageDErreur(erreur) };
      }
    },
  };
}

/** Traduit les erreurs du SDK qui appellent une action, et rien d'autre. */
function messageDErreur(erreur: unknown): string {
  if (erreur instanceof Anthropic.AuthenticationError) {
    return "La clé d'API du service d'IA est refusée. Vérifiez CLE_API_ANTHROPIC.";
  }
  if (erreur instanceof Anthropic.RateLimitError) {
    return "Le service d'IA limite temporairement les appels. Réessayez dans quelques minutes.";
  }
  return "Le service d'IA n'a pas répondu. L'incident est enregistré ; rien n'a été écrit.";
}
