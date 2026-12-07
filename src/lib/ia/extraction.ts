/**
 * =============================================================================
 *  Service d'IA — interface et garde-fou
 * =============================================================================
 *  LE DÉFAUT EST « AUCUN », et c'est tout le propos de ce fichier.
 *
 *  La contrainte du lot 6 est qu'aucune donnée ne parte vers un service d'IA
 *  sans autorisation explicite. On ne l'obtient pas en faisant attention : on
 *  l'obtient en rendant l'inverse impossible. Tant que `IA_FOURNISSEUR` n'est
 *  pas renseigné, la fabrique rend un adaptateur qui REFUSE — pas un
 *  adaptateur qui appelle en silence, pas une exception obscure : un refus
 *  avec un message qui dit comment autoriser.
 *
 *  Même patron qu'`src/lib/documents/stockage.ts` : une interface, une
 *  fabrique qui lit une variable d'environnement, et un seul fichier qui sait
 *  lequel des adaptateurs sert (principe 10, règle 13). Le reste du code
 *  appelle `serviceIa()` et ne connaît que l'interface.
 *
 *  LE SCHÉMA DE SORTIE EST REVALIDÉ (règle 3). Un modèle qui rend du JSON
 *  conforme la plupart du temps n'est pas une garantie : ce qui entre dans le
 *  CRM est revérifié, qu'il vienne d'un formulaire, d'un fichier Excel ou
 *  d'une IA.
 * =============================================================================
 */

import type { DemandeAssistant, ResultatAssistant } from "@/lib/ia/assistant-compte";
import type { DemandeDossierIa, ResultatDossierIa } from "@/lib/ia/dossier";
import type { DemandeReclassement, ResultatReclassement } from "@/lib/ia/reclassement";
import { z } from "zod";
import { SENIORITES, valeursAutorisees } from "@/lib/referentiels";

/** Ce qu'une analyse de transcription doit rendre, et rien d'autre. */
export const schemaExtraction = z.object({
  resume: z
    .string()
    .describe(
      "Résumé de la réunion en 3 à 5 phrases, en français, factuel et sans jugement.",
    ),
  compteRendu: z
    .string()
    .describe(
      "Compte rendu court destiné au CRM : ce qui s'est dit, les décisions, les points en suspens. Deux à quatre phrases, en français.",
    ),
  besoins: z
    .array(
      z.object({
        titre: z
          .string()
          .describe("Intitulé du profil recherché, p. ex. « 2 Data Engineers senior »."),
        description: z
          .string()
          .nullable()
          .describe("Contexte du besoin tel qu'il a été exprimé, ou null."),
        seniorite: z
          .enum(valeursAutorisees(SENIORITES))
          .nullable()
          .describe("Niveau demandé, ou null s'il n'a pas été précisé."),
        confiance: z
          .number()
          .int()
          .min(0)
          .max(100)
          .describe("À quel point ce besoin est explicite dans la transcription."),
      }),
    )
    .describe(
      "Besoins de recrutement exprimés par le client. Tableau vide si aucun n'a été évoqué — n'en invente jamais.",
    ),
  actions: z
    .array(
      z.object({
        titre: z.string().describe("Action à faire, formulée à l'infinitif."),
        echeanceLe: z
          .string()
          .nullable()
          .describe("Date au format AAAA-MM-JJ si elle a été dite, sinon null."),
        confiance: z.number().int().min(0).max(100),
      }),
    )
    .describe(
      "Prochaines actions annoncées pendant la réunion. Tableau vide si aucune — n'en invente jamais.",
    ),
});

export type Extraction = z.infer<typeof schemaExtraction>;

/** Ce que l'appelant fournit : la transcription et de quoi la situer. */
export type DemandeExtraction = {
  /** Texte de la transcription, au format rendu par Microsoft (WebVTT). */
  transcription: string;
  sujet: string;
  /** Nom de l'entreprise, quand on le connaît : il aide à nommer les besoins. */
  compte: string | null;
};

export type ResultatIa =
  | { succes: true; extraction: Extraction; jetonsEntree: number; jetonsSortie: number }
  | { succes: false; message: string };

/** Ce que l'appelant fournit pour une recherche d'actualités. */
export type DemandeActualites = {
  /** Nom de l'entreprise, tel qu'il figure dans le CRM. */
  compte: string;
  /** Son site, quand on le connaît : il lève les homonymes. */
  siteWeb: string | null;
  /** Son secteur, pour la même raison. */
  secteur: string | null;
};

/** Une page citée par la recherche. */
export type SourceActualite = { titre: string; url: string };

export type ResultatActualites =
  | {
      succes: true;
      /** Quelques lignes, en français, prêtes à lire avant un rendez-vous. */
      texte: string;
      sources: SourceActualite[];
      jetonsEntree: number;
      jetonsSortie: number;
    }
  | { succes: false; message: string };

export interface ServiceIa {
  /** Nom du fournisseur, tel qu'il sera inscrit au journal des appels. */
  readonly fournisseur: string;
  readonly modele: string;
  extraireDUneReunion(demande: DemandeExtraction): Promise<ResultatIa>;
  /**
   * Les dernières nouvelles publiques d'une entreprise, avec leurs sources.
   *
   * SORT DU CRM LE NOM DU CLIENT, et rien d'autre : pas un besoin, pas un
   * contact, pas un chiffre. C'est le minimum pour chercher, et c'est tout ce
   * qui part — raison de plus pour que l'appel passe par le même garde-fou et
   * laisse la même trace que l'analyse d'une réunion.
   */
  actualitesDuCompte(demande: DemandeActualites): Promise<ResultatActualites>;
  /**
   * Lot « Intelligence de compte » : l'assistant de compte (résumé, question
   * sur la carte, suggestions). FACULTATIF : aucun adaptateur ne l'implémente
   * encore, et son absence vaut REFUS (`services/ia.ts`). Le brancher est une
   * décision de Louis (point I2), derrière l'interrupteur `ASSISTANT_COMPTE`.
   */
  assisterSurUnCompte?(demande: DemandeAssistant): Promise<ResultatAssistant>;
  /**
   * Lot 20 : le dossier de compétences rédigé selon le guide de Louis, depuis
   * un CV PSEUDONYMISÉ. FACULTATIF comme l'assistant : son absence vaut refus,
   * et le CRM garde la lecture par les règles.
   */
  redigerDossier?(demande: DemandeDossierIa): Promise<ResultatDossierIa>;
  /** Lot 20 : l'ordre de la présélection d'un besoin, profils anonymes. */
  reclasserProfils?(demande: DemandeReclassement): Promise<ResultatReclassement>;
}

export type TypeIa = "claude" | "aucun";

/**
 * Le fournisseur autorisé. `aucun` par défaut, y compris si la variable
 * contient une valeur inconnue : une faute de frappe ne doit pas valoir une
 * autorisation.
 */
export function typeIa(): TypeIa {
  return process.env.IA_FOURNISSEUR === "claude" ? "claude" : "aucun";
}

/**
 * Modèle appelé, surchargeable par `IA_MODELE`. Lot 20, décision de Louis du
 * 07/12/2026 : Claude Sonnet 5.5. Un modèle surchargé doit avoir son tarif
 * dans `src/lib/ia/tarifs.ts`, sinon le service refuse de l'appeler — sans
 * tarif, le plafond du mois ne tiendrait plus.
 */
export function modeleIa(): string {
  return process.env.IA_MODELE?.trim() || "claude-sonnet-5-5";
}

/**
 * L'adaptateur en service. CE FICHIER EST LE SEUL QUI SAIT LEQUEL — le reste
 * du code appelle `serviceIa()` et ne connaît que l'interface (règle 13).
 *
 * L'import de l'adaptateur Claude est PARESSEUX : tant que personne n'a rien
 * autorisé, le SDK Anthropic n'est même pas chargé.
 */
export async function serviceIa(): Promise<ServiceIa> {
  if (typeIa() === "claude") {
    const { serviceIaClaude } = await import("@/lib/ia/claude");
    return serviceIaClaude();
  }

  const { serviceIaAucun } = await import("@/lib/ia/aucune");
  return serviceIaAucun();
}
