/**
 * =============================================================================
 *  Export du dossier ISO 9001 (lot « Qualité ISO 9001 », Q5)
 * =============================================================================
 *  `?format=xlsx` : un classeur, une feuille par exigence, plus les pièces
 *  hors CRM. `?format=csv&section=…` : une exigence, en CSV désamorcé
 *  (`celluleCsv` — une cellule « =… » ne devient pas une formule).
 *
 *  Le service écrit la ligne `EXPORT` au journal AVANT de rendre les données
 *  (règle 22) ; un refus reste un refus, jamais un fichier vide.
 * =============================================================================
 */

import ExcelJS from "exceljs";
import { statutHttpDe } from "@/lib/api/reponses";
import { exporterDossierIso } from "@/lib/services/dossier-iso";
import { celluleCsv } from "@/lib/services/traces-acces";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { formaterDate } from "@/lib/utils";

export async function GET(requete: Request) {
  const parametres = Object.fromEntries(new URL(requete.url).searchParams.entries());
  const resultat = await exporterDossierIso(parametres, await contexteLecture());
  if (!resultat.succes) return new Response(resultat.message, { status: statutHttpDe(resultat) });
  const dossier = resultat.donnees;
  const horodatage = new Date().toISOString().slice(0, 10);

  if (parametres.format === "csv") {
    const section = dossier.sections.find((s) => s.cle === parametres.section);
    if (!section) return new Response("Exigence inconnue.", { status: 404 });
    const lignes = [section.colonnes, ...section.lignes].map((ligne) => ligne.map(celluleCsv).join(";"));
    // Le BOM UTF-8 : sans lui, Excel lit « Ã© » à la place de « é ».
    return new Response(`﻿${lignes.join("\r\n")}\r\n`, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="dossier-iso-${section.cle}-${horodatage}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  const classeur = new ExcelJS.Workbook();
  classeur.creator = "VECTIO CRM";
  const sommaire = classeur.addWorksheet("Sommaire");
  sommaire.addRow([`Dossier ISO 9001 — du ${formaterDate(dossier.du)} au ${formaterDate(dossier.au)}`]);
  sommaire.addRow([dossier.textes ? "Avec les textes libres." : "Sans les textes libres (minimisation)."]);
  sommaire.addRow([]);
  sommaire.addRow(["Exigence", "Preuve", "Lignes", "Remarque"]);
  for (const section of dossier.sections) {
    sommaire.addRow([section.exigence, section.titre, section.lignes.length, section.reserve ?? section.description]);
  }
  sommaire.addRow([]);
  sommaire.addRow(["Pièces tenues hors du CRM"]);
  sommaire.addRow(["Exigence", "Pièce", "Emplacement", "Dernière révision"]);
  for (const piece of dossier.piecesHorsCrm) {
    sommaire.addRow([piece.exigence, piece.libelle, piece.emplacement, piece.revisionLe ? formaterDate(piece.revisionLe) : ""]);
  }
  sommaire.getColumn(2).width = 48;
  sommaire.getColumn(4).width = 60;

  for (const section of dossier.sections) {
    // Un nom de feuille Excel : 31 caractères, sans « / ».
    const feuille = classeur.addWorksheet(`${section.exigence} ${section.titre}`.replace(/[\\/?*[\]:]/g, "-").slice(0, 31));
    feuille.addRow([section.titre, section.description]);
    if (section.reserve) feuille.addRow([section.reserve]);
    feuille.addRow([]);
    feuille.addRow(section.colonnes).font = { bold: true };
    for (const ligne of section.lignes) feuille.addRow(ligne);
    section.colonnes.forEach((_, index) => (feuille.getColumn(index + 1).width = 22));
  }

  const contenu = await classeur.xlsx.writeBuffer();
  return new Response(contenu as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="dossier-iso-9001-${horodatage}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
