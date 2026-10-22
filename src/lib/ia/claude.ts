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
  type DemandeActualites,
  type DemandeExtraction,
  type ResultatActualites,
  type ResultatIa,
  type ServiceIa,
  type SourceActualite,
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
        return { succes: false, message: SANS_CLE };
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

    /**
     * Les dernières nouvelles publiques d'une entreprise, avec leurs sources.
     *
     * PAS DE SORTIE STRUCTURÉE ICI, contrairement à l'extraction : la
     * recherche web rend des citations, et les citations sont incompatibles
     * avec un format imposé. On demande donc du texte court, et on relit les
     * SOURCES dans les blocs de résultat — ce sont elles qui permettent de
     * vérifier avant de répéter quoi que ce soit à un client.
     */
    async actualitesDuCompte(demande: DemandeActualites): Promise<ResultatActualites> {
      const cle = process.env.CLE_API_ANTHROPIC;
      if (!appelant && !cle) {
        return { succes: false, message: SANS_CLE };
      }

      const client = appelant ?? new Anthropic({ apiKey: cle });

      try {
        let reponse = await client.messages.create({
          model: modele,
          max_tokens: 4000,
          system: CONSIGNE_ACTUALITES,
          tools: [{ type: "web_search_20260209", name: "web_search", max_uses: 5 }],
          messages: [
            {
              role: "user",
              content: [
                `Entreprise : ${demande.compte}`,
                demande.siteWeb ? `Site : ${demande.siteWeb}` : null,
                demande.secteur ? `Secteur : ${demande.secteur}` : null,
                "",
                "Que s'est-il passé chez elle ces derniers mois ?",
              ]
                .filter(Boolean)
                .join("\n"),
            },
          ],
        });

        // Un tour de recherche peut s'interrompre avant la réponse : on le
        // relance, deux fois au plus — au-delà, mieux vaut rendre ce qu'on a
        // que de faire attendre devant un écran.
        const messages: Anthropic.MessageParam[] = [];
        let jetonsEntree = reponse.usage.input_tokens;
        let jetonsSortie = reponse.usage.output_tokens;

        for (let reprise = 0; reponse.stop_reason === "pause_turn" && reprise < 2; reprise += 1) {
          messages.push({ role: "assistant", content: reponse.content });
          reponse = await client.messages.create({
            model: modele,
            max_tokens: 4000,
            system: CONSIGNE_ACTUALITES,
            tools: [{ type: "web_search_20260209", name: "web_search", max_uses: 5 }],
            messages: [
              { role: "user", content: `Entreprise : ${demande.compte}` },
              ...messages,
            ],
          });
          jetonsEntree += reponse.usage.input_tokens;
          jetonsSortie += reponse.usage.output_tokens;
        }

        const texte = reponse.content
          .filter((bloc) => bloc.type === "text")
          .map((bloc) => bloc.text)
          .join("\n")
          .trim();

        if (!texte) {
          return {
            succes: false,
            message: "La recherche n'a rien rendu d'exploitable sur cette entreprise.",
          };
        }

        return {
          succes: true,
          texte,
          sources: sourcesDe(reponse.content),
          jetonsEntree,
          jetonsSortie,
        };
      } catch (erreur) {
        console.error("IA — recherche d'actualités en échec", erreur);
        return { succes: false, message: messageDErreur(erreur) };
      }
    },
  };
}

const SANS_CLE =
  "CLE_API_ANTHROPIC est absente : le service d'IA est autorisé mais n'a pas de clé. Voir docs/EXPLOITATION.md.";

const CONSIGNE_ACTUALITES = [
  "Tu prépares un rendez-vous commercial pour une société de conseil en",
  "informatique. On te donne le nom d'une entreprise cliente ou prospecte, et",
  "tu cherches ce qui s'est passé chez elle récemment.",
  "",
  "RÈGLES ABSOLUES :",
  "- N'ÉCRIS QUE CE QUE TES SOURCES DISENT. Pas de supposition, pas de",
  "  généralité sur le secteur : ce texte sera lu juste avant d'entrer chez le",
  "  client, et une information fausse s'y entend tout de suite.",
  "- Si tu ne trouves rien de récent, dis-le en une phrase. C'est une réponse",
  "  utile ; une page de banalités ne l'est pas.",
  "- Cinq points au maximum, une à deux phrases chacun, en français.",
  "- Privilégie ce qui change quelque chose pour nous : recrutements,",
  "  croissance, levées de fonds, réorganisations, projets informatiques,",
  "  nominations à la direction technique.",
  "- Date chaque information quand la source la date.",
  "- Vérifie que tu parles bien de CETTE entreprise : les homonymes sont",
  "  fréquents. Dans le doute, dis que tu n'es pas sûr.",
].join("\n");

/** Les pages citées par la recherche, dédoublonnées, dans l'ordre d'apparition. */
function sourcesDe(contenu: Anthropic.ContentBlock[]): SourceActualite[] {
  const sources = new Map<string, SourceActualite>();

  for (const bloc of contenu) {
    if (bloc.type !== "web_search_tool_result") continue;
    // En cas d'erreur, `content` est un objet et non une liste : la recherche
    // a échoué sans lever d'exception.
    if (!Array.isArray(bloc.content)) continue;

    for (const resultat of bloc.content) {
      if (resultat.type !== "web_search_result" || sources.has(resultat.url)) continue;
      sources.set(resultat.url, { titre: resultat.title || resultat.url, url: resultat.url });
    }
  }

  return [...sources.values()];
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
