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
 *  impose la forme au modèle ; le `safeParse` de chaque schéma la revérifie à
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
  type ServiceIa,
} from "@/lib/ia/extraction";
import {
  CONSIGNE_DOSSIER,
  messageDossier,
  schemaDossierIa,
  type ConsommationIa,
  type DemandeDossierIa,
  type ResultatDossierIa,
} from "@/lib/ia/dossier";
import {
  CONSIGNE_RECLASSEMENT,
  messageReclassement,
  schemaReclassement,
  type DemandeReclassement,
  type ResultatReclassement,
} from "@/lib/ia/reclassement";
import {
  CONSIGNE_DOCUMENTS,
  messageDocuments,
  schemaDocumentsIa,
  type DemandeDocumentsIa,
  type ResultatDocumentsIa,
} from "@/lib/ia/documents";
import { secretDeLEnvironnement } from "@/lib/finance/source";

export function serviceIaClaude(appelant?: Anthropic): ServiceIa {
  const modele = modeleIa();

  return {
    fournisseur: "anthropic",
    modele,

    /**
     * Lot 20 : le dossier de compétences, selon le guide de Louis.
     *
     * LE DÉLAI EST BORNÉ, SANS NOUVELLE TENTATIVE : un CV de huit pages fait
     * écrire plusieurs milliers de jetons, et App Service coupe une requête
     * à 230 secondes. Deux essais de 150 secondes dépasseraient ; un échec
     * rend la main à la lecture par les règles, que le BM a déjà sous les
     * yeux.
     */
    async redigerDossier(demande: DemandeDossierIa): Promise<ResultatDossierIa> {
      const client = clientAnthropic(appelant, { timeout: 150_000, maxRetries: 0 });
      if (!client) return { succes: false, message: SANS_CLE };
      try {
        const reponse = await client.messages.parse({
          model: modele,
          max_tokens: 32_000,
          // Décision de Louis du 07/12/2026 : la consigne (le guide, environ
          // 2 700 jetons, identique pour tous les dossiers) est mise en CACHE
          // DE PROMPT. Durée par défaut, cinq minutes : un dossier qui suit
          // de près la relit à 5 % du prix, un dossier isolé paie l'écriture
          // 25 % plus cher — un dixième de centime. Le journal des appels
          // compte les deux.
          system: [{ type: "text", text: CONSIGNE_DOSSIER, cache_control: { type: "ephemeral" } }],
          messages: [{ role: "user", content: messageDossier(demande) }],
          output_config: { format: zodOutputFormat(schemaDossierIa), effort: "medium" },
        });
        const consommation = consommationDe(reponse.usage);
        const analyse = schemaDossierIa.safeParse(reponse.parsed_output);
        if (!reponse.parsed_output || !analyse.success) {
          console.error("IA — dossier illisible", reponse.stop_reason);
          return { succes: false, message: messageSortieIllisible(reponse.stop_reason), consommation };
        }
        return { succes: true, dossier: analyse.data, ...consommation };
      } catch (erreur) {
        console.error("IA — dossier en échec", erreur);
        return { succes: false, message: messageDErreur(erreur) };
      }
    },

    /**
     * Lot 20 : l'ordre de la présélection d'un besoin. Quarante profils, CV et
     * commentaires compris depuis le lot « Recherche de profils par l'IA » :
     * 90 secondes, un second essai.
     */
    async reclasserProfils(demande: DemandeReclassement): Promise<ResultatReclassement> {
      const client = clientAnthropic(appelant, { timeout: 90_000, maxRetries: 1 });
      if (!client) return { succes: false, message: SANS_CLE };
      try {
        const reponse = await client.messages.parse({
          model: modele,
          max_tokens: 8_000,
          system: CONSIGNE_RECLASSEMENT,
          messages: [{ role: "user", content: messageReclassement(demande) }],
          output_config: { format: zodOutputFormat(schemaReclassement), effort: "low" },
        });
        const consommation = consommationDe(reponse.usage);
        const analyse = schemaReclassement.safeParse(reponse.parsed_output);
        if (!reponse.parsed_output || !analyse.success) {
          console.error("IA — reclassement illisible", reponse.stop_reason);
          return { succes: false, message: messageSortieIllisible(reponse.stop_reason), consommation };
        }
        return { succes: true, reclassement: analyse.data, ...consommation };
      } catch (erreur) {
        console.error("IA — reclassement en échec", erreur);
        return { succes: false, message: messageDErreur(erreur) };
      }
    },

    /** 09/12/2026 : quatre passages courts, depuis le besoin sans le client. */
    async redigerDocuments(demande: DemandeDocumentsIa): Promise<ResultatDocumentsIa> {
      const client = clientAnthropic(appelant, { timeout: 90_000, maxRetries: 1 });
      if (!client) return { succes: false, message: SANS_CLE };
      try {
        const reponse = await client.messages.parse({
          model: modele,
          max_tokens: 4_000,
          system: CONSIGNE_DOCUMENTS,
          messages: [{ role: "user", content: messageDocuments(demande) }],
          output_config: { format: zodOutputFormat(schemaDocumentsIa), effort: "low" },
        });
        const consommation = consommationDe(reponse.usage);
        const analyse = schemaDocumentsIa.safeParse(reponse.parsed_output);
        if (!reponse.parsed_output || !analyse.success) {
          console.error("IA — documents illisibles", reponse.stop_reason);
          return { succes: false, message: messageSortieIllisible(reponse.stop_reason), consommation };
        }
        return { succes: true, documents: analyse.data, ...consommation };
      } catch (erreur) {
        console.error("IA — documents en échec", erreur);
        return { succes: false, message: messageDErreur(erreur) };
      }
    },
  };
}

/**
 * Le client du SDK, ou `null` sans clé. Une référence de coffre NON RÉSOLUE
 * (le secret n'existe pas encore) vaut absence, jamais une clé.
 */
function clientAnthropic(appelant: Anthropic | undefined, options: { timeout: number; maxRetries: number }): Anthropic | null {
  if (appelant) return appelant;
  const cle = secretDeLEnvironnement("CLE_API_ANTHROPIC");
  return cle ? new Anthropic({ apiKey: cle, ...options }) : null;
}

/** Les jetons facturés, y compris ceux du cache quand il y en a. */
function consommationDe(usage: Anthropic.Usage): ConsommationIa {
  return {
    jetonsEntree: usage.input_tokens,
    jetonsSortie: usage.output_tokens,
    jetonsLectureCache: usage.cache_read_input_tokens ?? null,
    jetonsEcritureCache: usage.cache_creation_input_tokens ?? null,
  };
}

/** Une réponse qui ne suit pas le schéma : refus du modèle, ou sortie coupée. */
function messageSortieIllisible(raison: string | null): string {
  if (raison === "refusal") return "Claude a refusé de traiter cette demande.";
  if (raison === "max_tokens") return "La réponse de Claude a été coupée avant la fin.";
  return "Claude n'a pas rendu une réponse exploitable.";
}

const SANS_CLE =
  "CLE_API_ANTHROPIC est absente : le service d'IA est autorisé mais n'a pas de clé. Voir docs/EXPLOITATION.md.";




/** Traduit les erreurs du SDK qui appellent une action, et rien d'autre. */
function messageDErreur(erreur: unknown): string {
  if (erreur instanceof Anthropic.AuthenticationError) {
    return "La clé d'API du service d'IA est refusée. Vérifiez CLE_API_ANTHROPIC.";
  }
  if (erreur instanceof Anthropic.APIConnectionTimeoutError) {
    return "Claude n'a pas répondu à temps.";
  }
  if (erreur instanceof Anthropic.RateLimitError) {
    return "Le service d'IA limite temporairement les appels. Réessayez dans quelques minutes.";
  }
  return "Le service d'IA n'a pas répondu. L'incident est enregistré ; rien n'a été écrit.";
}
