/**
 * =============================================================================
 *  La porte des exports réservés (lot 12)
 * =============================================================================
 *  Tout export d'une liste ou d'une analyse passe ici AVANT de produire son
 *  fichier : interrupteur `EXPORTS`, permission `EXPORTER_DONNEES`, puis une
 *  ligne au journal (Traces d'accès). Le contenu, lui, vient TOUJOURS du
 *  service qui fait l'écran — un export qui relirait la base de son côté
 *  finirait par livrer des chiffres que personne n'a vus (règle 21).
 *
 *  PAS D'EXPORT EN « VOIR COMME » : `exigerPermission` passe par
 *  `exigerEcriture`, qui refuse pendant une consultation. Emporter en fichier
 *  ce que voit quelqu'un d'autre n'est pas regarder par-dessus son épaule.
 * =============================================================================
 */

import { estExportReserve, type FormatExport } from "@/lib/exports";
import { refusFonctionEteinte } from "@/lib/interrupteurs";
import { echec, reussite, type Contexte, type EchecService, type ResultatService } from "@/lib/services/contexte";
import { aLaPermission, exigerPermission } from "@/lib/services/droits";
import { tracerExport } from "@/lib/services/journal";

/** Le refus d'exporter, ou `null` : pour griser un bouton ET pour refuser au service. */
export function refusExport(contexte: Contexte): EchecService | null {
  return refusFonctionEteinte("EXPORTS") ?? exigerPermission(contexte, "EXPORTER_DONNEES");
}

/** Pour l'écran : le bouton d'export n'apparaît qu'à qui peut s'en servir. */
export function peutExporter(contexte: Contexte): boolean {
  return refusFonctionEteinte("EXPORTS") === null && !contexte.observateur && aLaPermission(contexte, "EXPORTER_DONNEES");
}

/**
 * Autorise l'export puis l'écrit au journal, AVANT le fichier : un fichier
 * sorti sans trace serait la seule porte muette du CRM.
 */
export async function autoriserExport(
  quoi: string,
  format: FormatExport,
  filtres: Record<string, unknown>,
  lignes: number | null,
  contexte: Contexte,
): Promise<ResultatService<null>> {
  const refus = refusExport(contexte);
  if (refus) return refus;
  if (!estExportReserve(quoi)) return echec("Cet export n'existe pas.");
  await tracerExport(quoi, format, filtres, lignes, contexte);
  return reussite(null);
}
