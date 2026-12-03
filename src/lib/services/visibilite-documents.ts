/**
 * =============================================================================
 *  Le verdict COMPLET d'un document (lot 11b)
 * =============================================================================
 *  `refusSurDocument` (visibilite.ts) juge un document sur sa fiche parente,
 *  sans lecture : mission, compte, candidat. Deux cas demandent la PYRAMIDE,
 *  donc une lecture, et vivent ici pour que tous les chemins de lecture les
 *  passent de la même façon — fiche, téléchargement, recherche de la
 *  bibliothèque, dossier ISO :
 *
 *    - une pièce RH d'un consultant (bilan, entretien de parcours) : la
 *      personne, sa ligne, `RH_ENTRETIENS` (règle 42) ;
 *    - un document de COLLABORATEUR seul (annexe variable, matériel) : même
 *      règle, pour le salarié interne.
 *
 *  Un refus se dit comme une absence (règle 10) : l'appelant en fait un
 *  « introuvable ».
 * =============================================================================
 */

import { estDocumentRh } from "@/lib/referentiels";
import type { Perimetre } from "@/lib/perimetre";
import { echecDroit, type Contexte, type EchecService } from "@/lib/services/contexte";
import { aLaPermission, exigerEcriture, exigerPermission } from "@/lib/services/droits";
import { exigerDroitSurFiche } from "@/lib/services/perimetre";
import type { FicheProtegee } from "@/lib/services/droits";
import { peutVoirLeDossierDuCollaborateur, peutVoirLeDossierDuConsultant } from "@/lib/services/competences";
import { COMPTE_PARENT, MISSION_PARENTE, MISSIONS_QUI_OCCUPENT, refusSurDocument } from "@/lib/services/visibilite";

/** Ce qu'il faut relire d'un document pour le juger : ses fiches parentes. */
export const PARENTS_DU_DOCUMENT = {
  mission: MISSION_PARENTE,
  compte: COMPTE_PARENT,
  candidat: { select: { statut: true, proprietaireId: true, missions: MISSIONS_QUI_OCCUPENT } },
} as const;

export type DocumentAJuger = Parameters<typeof refusSurDocument>[2] & {
  type: string;
  candidatId: string | null;
  utilisateurId: string | null;
};

/** Voit-on ce document ? Une lecture au plus (la pyramide), seulement quand il le faut. */
export async function voitLeDocument(contexte: Contexte, perimetre: Perimetre, document: DocumentAJuger): Promise<boolean> {
  if (!document.missionId && !document.compte && !document.candidat && document.utilisateurId) {
    return peutVoirLeDossierDuCollaborateur(document.utilisateurId, contexte);
  }
  if (refusSurDocument(contexte, perimetre, document)) return false;
  if (estDocumentRh(document.type)) {
    if (document.candidatId) return peutVoirLeDossierDuConsultant(document.candidatId, contexte);
    if (document.utilisateurId) return peutVoirLeDossierDuCollaborateur(document.utilisateurId, contexte);
  }
  return true;
}

/**
 * Qui ÉCRIT sur un document (statut, version signée) : celui qui peut
 * modifier sa fiche parente — la mission, le compte, le candidat. Un document
 * de collaborateur s'écrit par les RH (`RH_ENTRETIENS`) ou qui gère les
 * variables (`GERER_VARIABLES`) : une annexe variable n'est pas un geste de
 * la ligne commerciale.
 */
export async function refusEcritureSurDocument(
  contexte: Contexte,
  document: {
    missionId: string | null;
    mission: FicheProtegee | null;
    compte?: { id: string; entite: string; proprietaireId: string | null } | null;
    candidat: { proprietaireId?: string | null } | null;
    utilisateurId: string | null;
  },
): Promise<EchecService | null> {
  if (document.missionId) return exigerDroitSurFiche(contexte, "modifier", "MISSION", document.mission ?? undefined);
  if (document.compte) return exigerDroitSurFiche(contexte, "modifier", "COMPTE", document.compte);
  if (document.candidat) {
    return exigerDroitSurFiche(contexte, "modifier", "CANDIDAT", { proprietaireId: document.candidat.proprietaireId ?? null });
  }
  if (document.utilisateurId === contexte.utilisateurId) {
    const lecture = exigerEcriture(contexte);
    return lecture ?? echecDroit("Un document de votre propre dossier se dépose par les RH.");
  }
  return aLaPermission(contexte, "GERER_VARIABLES") ? exigerPermission(contexte, "GERER_VARIABLES") : exigerPermission(contexte, "RH_ENTRETIENS");
}
