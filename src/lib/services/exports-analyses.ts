/**
 * =============================================================================
 *  L'export des pages d'analyse : Excel et PDF (lot 12)
 * =============================================================================
 *  Tableaux de bord, variable, objectifs, point hebdo et revue de direction.
 *  L'écran envoie ce qu'il affiche (`src/lib/export-page.ts` dit pourquoi) ;
 *  ce service décide s'il peut en faire un fichier, l'écrit au journal AVANT,
 *  puis rend le classeur. Le PDF est l'impression de la page par le
 *  navigateur (« Enregistrer en PDF ») : ce service écrit sa trace, l'écran
 *  n'ouvre l'impression qu'une fois la trace écrite.
 *
 *  LA REVUE DE DIRECTION reste au seul COSMIC FOUNDER (lot 11c) : il faut, en
 *  plus du droit d'exporter, celui de piloter la qualité.
 * =============================================================================
 */

import { z } from "zod";
import { classeurExcel } from "@/lib/export-excel";
import { BORNES_CAPTURE, feuillesDeLaCapture, lignesDeLaCapture } from "@/lib/export-page";
import { libelleExport, nomFichierExport } from "@/lib/exports";
import { echec, echecDroit, echecValidation, reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { aLaPermission } from "@/lib/services/droits";
import { autoriserExport, refusExport } from "@/lib/services/exports";

/** Les pages qu'on exporte par ce qu'elles affichent. Les listes ont leur propre export. */
const PAGES_EXPORTABLES = [
  "TABLEAU_ACTIVITE",
  "TABLEAU_BUSINESS",
  "TABLEAU_RECRUTEMENT",
  "TABLEAU_FINANCE",
  "TABLEAU_VARIABLE",
  "OBJECTIFS",
  "POINT_HEBDO",
  "REVUE_DIRECTION",
] as const;

const texte = z.string().max(BORNES_CAPTURE.texte);
const schemaFiltres = z.record(z.string().max(60), z.union([texte, z.array(texte).max(50)])).default({});

const schemaCapture = z.object({
  titre: texte,
  chiffres: z.array(z.object({ libelle: texte, valeur: texte, unite: texte, precision: texte })).max(BORNES_CAPTURE.chiffres),
  tableaux: z
    .array(z.object({ titre: texte, lignes: z.array(z.array(texte).max(BORNES_CAPTURE.colonnes)).max(BORNES_CAPTURE.lignes) }))
    .max(BORNES_CAPTURE.tableaux),
});

const schemaExportPage = z.object({ quoi: z.enum(PAGES_EXPORTABLES), filtres: schemaFiltres, capture: schemaCapture });
const schemaImpression = z.object({ quoi: z.enum(PAGES_EXPORTABLES), filtres: schemaFiltres });

/** Au-delà du droit d'exporter : piloter la qualité pour la revue de direction (lot 11c), voir la finance pour le tableau financier (lot 15). */
function refusPage(quoi: (typeof PAGES_EXPORTABLES)[number], contexte: Contexte) {
  if (quoi === "REVUE_DIRECTION" && !aLaPermission(contexte, "QUALITE_PILOTER")) {
    return echecDroit("L'export de la revue de direction est réservé à qui pilote la qualité.");
  }
  // Lot 15 : un export financier exige `VOIR_FINANCE`, comme l'onglet.
  if (quoi === "TABLEAU_FINANCE" && !aLaPermission(contexte, "VOIR_FINANCE")) {
    return echecDroit("L'export financier est réservé à qui voit la finance.");
  }
  return null;
}

/** Excel : le classeur de la page affichée, encodé pour traverser l'action serveur. */
export async function exporterPageAffichee(
  entree: unknown,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<{ nomFichier: string; contenuBase64: string }>> {
  const refus = refusExport(contexte);
  if (refus) return refus;
  const analyse = schemaExportPage.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { quoi, filtres, capture } = analyse.data;
  const refusRevue = refusPage(quoi, contexte);
  if (refusRevue) return refusRevue;

  const lignes = lignesDeLaCapture(capture);
  if (lignes > BORNES_CAPTURE.lignes) return echec("Cette page porte trop de lignes pour un export : resserrez les filtres.");
  if (lignes === 0) return echec("Cette page n'affiche aucun chiffre à exporter.");

  const autorise = await autoriserExport(quoi, "EXCEL", filtres, lignes, contexte);
  if (!autorise.succes) return autorise;

  const precisions = [
    `Exporté le ${maintenant.toLocaleString("fr-FR")}, tel qu'affiché à l'écran.`,
    ...Object.entries(filtres).map(([cle, valeur]) => `${cle} : ${Array.isArray(valeur) ? valeur.join(", ") : valeur}`),
  ];
  const contenu = await classeurExcel(feuillesDeLaCapture({ ...capture, titre: capture.titre || libelleExport(quoi) }, precisions));
  return reussite({
    nomFichier: nomFichierExport(quoi.toLowerCase().replace(/_/g, "-"), "xlsx", maintenant),
    contenuBase64: Buffer.from(contenu).toString("base64"),
  });
}

/** PDF : la trace, écrite AVANT que l'écran ouvre l'impression. */
export async function tracerImpressionPage(entree: unknown, contexte: Contexte): Promise<ResultatService<null>> {
  const refus = refusExport(contexte);
  if (refus) return refus;
  const analyse = schemaImpression.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const refusRevue = refusPage(analyse.data.quoi, contexte);
  if (refusRevue) return refusRevue;
  return autoriserExport(analyse.data.quoi, "PDF", analyse.data.filtres, null, contexte);
}
