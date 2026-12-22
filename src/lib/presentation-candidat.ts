/**
 * =============================================================================
 *  L'avancement d'une présentation, dans les mots du business (22/12/2026)
 * =============================================================================
 *  Un seul jargon pour tout le CRM : sur la fiche candidat, une présentation
 *  à un client se lit « CV envoyé le … · RT le … · R+ le … · D+ le … », avec
 *  les MÊMES libellés que Besoins & RT et les tableaux de bord. Ils sont lus
 *  dans les référentiels qui les portent déjà (`ETAPES_POSITIONNEMENT`,
 *  `STATUTS_BESOIN`), jamais réécrits ici : renommer une étape (règle 14)
 *  la renomme aussi sur la fiche candidat.
 *
 *  Aucune donnée nouvelle : le CV part à la création du positionnement
 *  (`creeLe`), le RT et le R+ ont leur date (`rtLe`, `rPlusLe`), le D+ est le
 *  démarrage réel de la mission née du R+. Une date inconnue n'est pas
 *  inventée : l'étape franchie se dit sans date.
 * =============================================================================
 */

import { ETAPES_POSITIONNEMENT, STATUTS_BESOIN, lireReferentiel } from "@/lib/referentiels";
import { formaterDate } from "@/lib/utils";

/** Les quatre libellés, lus là où le business les écrit. */
export const LIBELLES_PRESENTATION = {
  cvEnvoye: lireReferentiel(ETAPES_POSITIONNEMENT, "SHOOTE").libelle,
  rt: lireReferentiel(ETAPES_POSITIONNEMENT, "RT").libelle,
  rPlus: lireReferentiel(ETAPES_POSITIONNEMENT, "R_PLUS").libelle,
  dPlus: lireReferentiel(STATUTS_BESOIN, "D_PLUS").libelle,
} as const;

export type PresentationLue = {
  etape: string;
  creeLe: Date;
  rtLe: Date | null;
  rPlusLe: Date | null;
  mission: { demarrageReelLe: Date | null; statut: string } | null;
};

const ETAPES_APRES_RT = new Set(["RT", "R_PLUS"]);

function segment(libelle: string, date: Date | null) {
  return date ? `${libelle} le ${formaterDate(date)}` : libelle;
}

/**
 * Les étapes franchies, dans l'ordre : « CV envoyé le 03/12/2026 », « RT le
 * 10/12/2026 »… Un refus du client n'efface pas ce qui a eu lieu avant lui :
 * le badge de l'étape le dit à côté.
 */
export function avancementPresentation(p: PresentationLue): string[] {
  const segments = [segment(LIBELLES_PRESENTATION.cvEnvoye, p.creeLe)];
  const rtFranchi = p.rtLe !== null || ETAPES_APRES_RT.has(p.etape) || p.rPlusLe !== null;
  if (rtFranchi) segments.push(segment(LIBELLES_PRESENTATION.rt, p.rtLe));
  const rPlusFranchi = p.rPlusLe !== null || p.etape === "R_PLUS";
  if (rPlusFranchi) segments.push(segment(LIBELLES_PRESENTATION.rPlus, p.rPlusLe));
  if (p.mission?.demarrageReelLe) segments.push(segment(LIBELLES_PRESENTATION.dPlus, p.mission.demarrageReelLe));
  return segments;
}
