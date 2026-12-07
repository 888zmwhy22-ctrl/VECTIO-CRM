/**
 * =============================================================================
 *  Aucun service d'IA — l'adaptateur par défaut
 * =============================================================================
 *  Celui qui sert tant que personne n'a rien autorisé, c'est-à-dire par
 *  défaut, c'est-à-dire aujourd'hui.
 *
 *  POURQUOI UN ADAPTATEUR QUI REFUSE PLUTÔT QU'UNE ABSENCE D'ADAPTATEUR :
 *  parce qu'une absence se contourne par distraction. Un `if (serviceIa)`
 *  oublié quelque part, et l'appel part. Ici, le chemin existe, il est
 *  typé comme les autres, et il refuse — avec un message qui dit quoi faire
 *  plutôt que « fonctionnalité indisponible ».
 *
 *  IL NE REÇOIT RIEN. La transcription ne lui est même pas transmise : la
 *  signature l'ignore. Ce qu'on ne lit pas ne peut pas fuir par un journal.
 * =============================================================================
 */

import type { ResultatActualites, ResultatIa, ServiceIa } from "@/lib/ia/extraction";
import type { ResultatAssistant } from "@/lib/ia/assistant-compte";
import type { ResultatDossierIa } from "@/lib/ia/dossier";
import type { ResultatReclassement } from "@/lib/ia/reclassement";

const REFUS =
  "Aucun service d'IA n'est autorisé sur cette installation. Pour en autoriser un, renseignez IA_FOURNISSEUR dans la configuration — voir docs/EXPLOITATION.md. Tant qu'il est absent, aucune donnée ne quitte le CRM.";

export function serviceIaAucun(): ServiceIa {
  return {
    fournisseur: "aucun",
    modele: "aucun",

    async extraireDUneReunion(): Promise<ResultatIa> {
      return { succes: false, message: REFUS };
    },

    async actualitesDuCompte(): Promise<ResultatActualites> {
      return { succes: false, message: REFUS };
    },

    async assisterSurUnCompte(): Promise<ResultatAssistant> {
      return { succes: false, message: REFUS };
    },

    async redigerDossier(): Promise<ResultatDossierIa> {
      return { succes: false, message: REFUS };
    },

    async reclasserProfils(): Promise<ResultatReclassement> {
      return { succes: false, message: REFUS };
    },
  };
}
