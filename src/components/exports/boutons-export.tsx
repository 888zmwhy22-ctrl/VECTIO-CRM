"use client";

/**
 * =============================================================================
 *  « Excel » et « PDF » d'une page d'analyse (lot 12)
 * =============================================================================
 *  EXCEL relit ce que la page AFFICHE — ses tableaux, et les chiffres que
 *  portent les tuiles et les jauges (`data-export-chiffre`) — et l'envoie au
 *  service, qui vérifie le droit, écrit la trace et rend le classeur
 *  (`src/lib/export-page.ts` dit pourquoi on ne recalcule pas).
 *
 *  PDF fait écrire la trace d'abord, puis ouvre l'impression du navigateur
 *  sur la seule zone principale (`data-impression`, `globals.css`) : la page
 *  avec ses courbes, sans le menu. Si la trace est refusée, rien ne s'ouvre.
 *
 *  Le serveur décide d'afficher ces boutons (`peutExporter`) ; le service
 *  revérifie à chaque export — cacher un bouton ne protège rien (règle 15).
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { Download, FileText, Loader2 } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import { exporterPageAction, tracerImpressionAction } from "@/app/exports/actions";
import type { CapturePage, TableauCapture } from "@/lib/export-page";

type PageExportable =
  | "TABLEAU_ACTIVITE"
  | "TABLEAU_BUSINESS"
  | "TABLEAU_RECRUTEMENT"
  | "TABLEAU_FINANCE"
  | "TABLEAU_VARIABLE"
  | "OBJECTIFS"
  | "POINT_HEBDO"
  | "REVUE_DIRECTION";

const propre = (texte: string | null | undefined) => (texte ?? "").replace(/\s+/g, " ").trim();

/** Le titre d'un tableau : celui qu'il déclare, sinon le titre de la carte qui le porte. */
function titreDuTableau(tableau: Element): string {
  const declare = tableau.closest<HTMLElement>("[data-export-titre]")?.dataset.exportTitre;
  if (declare) return declare;
  let parent = tableau.parentElement;
  while (parent && parent.tagName !== "MAIN") {
    const titre = parent.querySelector("h2, h3");
    if (titre && !tableau.contains(titre)) return propre(titre.textContent);
    parent = parent.parentElement;
  }
  return "";
}

/**
 * Le texte d'une cellule. Une cellule qui EMPILE deux valeurs (un montant et
 * son pourcentage, chacun dans son élément) se lirait collée — « 8 715 €33 % »
 * — avec `innerText` : deux textes d'éléments différents se séparent d'un
 * « · » quand le second commence par un chiffre (une nouvelle valeur), d'une
 * espace sinon (« 12 710 » puis « € » restent un montant lisible).
 */
function texteDeCellule(cellule: Element): string {
  const morceaux: { parent: Node | null; texte: string }[] = [];
  const parcours = document.createTreeWalker(cellule, NodeFilter.SHOW_TEXT);
  for (let noeud = parcours.nextNode(); noeud; noeud = parcours.nextNode()) {
    const texte = noeud.textContent ?? "";
    if (!texte.trim() || noeud.parentElement?.closest("[data-impression-masquer], .sr-only")) continue;
    const dernier = morceaux.at(-1);
    if (dernier && dernier.parent === noeud.parentNode) dernier.texte += texte;
    else morceaux.push({ parent: noeud.parentNode, texte });
  }
  return morceaux
    .map((morceau) => propre(morceau.texte))
    .filter(Boolean)
    .reduce((texte, morceau) => (!texte ? morceau : `${texte}${/^[\d+\-−]/.test(morceau) ? " · " : " "}${morceau}`), "");
}

function lignesDuTableau(tableau: Element): string[][] {
  const lignes = tableau.matches("table") ? tableau.querySelectorAll("tr") : tableau.querySelectorAll("[role=row]");
  return Array.from(lignes).map((ligne) =>
    Array.from(ligne.querySelectorAll("th, td, [role=cell], [role=columnheader], [role=rowheader], [role=gridcell]")).map((cellule) =>
      texteDeCellule(cellule),
    ),
  );
}

/** Ce que la page affiche, dans l'ordre de lecture. */
function capturer(zone: HTMLElement, titre: string): CapturePage {
  const visibles = (element: Element) => !element.closest("[data-impression-masquer]");
  const chiffres = Array.from(zone.querySelectorAll<HTMLElement>("[data-export-chiffre]"))
    .filter(visibles)
    .map((element) => ({
      libelle: element.dataset.exportChiffre ?? "",
      valeur: element.dataset.exportValeur ?? "",
      unite: element.dataset.exportUnite ?? "",
      precision: element.dataset.exportPrecision ?? "",
    }));
  const tableaux: TableauCapture[] = Array.from(zone.querySelectorAll("table, [role=table], [role=grid]"))
    .filter(visibles)
    // Un tableau imbriqué dans un autre est déjà lu avec lui.
    .filter((tableau) => !tableau.parentElement?.closest("table, [role=table], [role=grid]"))
    .map((tableau) => ({ titre: titreDuTableau(tableau), lignes: lignesDuTableau(tableau) }));
  return { titre, chiffres, tableaux };
}

/** Les filtres de l'adresse : ce que la trace consigne, et ce que le fichier rappelle en tête. */
function filtresDeLAdresse(): Record<string, string | string[]> {
  const parametres = new URLSearchParams(window.location.search);
  const filtres: Record<string, string | string[]> = {};
  for (const cle of new Set(parametres.keys())) {
    const valeurs = parametres.getAll(cle);
    filtres[cle] = valeurs.length > 1 ? valeurs : valeurs[0];
  }
  return filtres;
}

function telecharger(nomFichier: string, contenuBase64: string) {
  const octets = Uint8Array.from(atob(contenuBase64), (caractere) => caractere.charCodeAt(0));
  const lien = document.createElement("a");
  lien.href = URL.createObjectURL(new Blob([octets], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  lien.download = nomFichier;
  lien.click();
  URL.revokeObjectURL(lien.href);
}

export function BoutonsExport({ quoi, titre, pdf = true }: { quoi: PageExportable; titre: string; pdf?: boolean }) {
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();

  function zone(): HTMLElement | null {
    return document.querySelector("main");
  }

  function excel() {
    setErreur(null);
    demarrer(async () => {
      const principale = zone();
      if (!principale) return;
      const resultat = await exporterPageAction({ quoi, filtres: filtresDeLAdresse(), capture: capturer(principale, titre) });
      if (resultat.succes) telecharger(resultat.donnees.nomFichier, resultat.donnees.contenuBase64);
      else setErreur(resultat.message);
    });
  }

  function imprimer() {
    setErreur(null);
    demarrer(async () => {
      const resultat = await tracerImpressionAction({ quoi, filtres: filtresDeLAdresse() });
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      const principale = zone();
      if (!principale) return;
      // La zone principale seule, le temps de l'impression : le menu, les
      // bandeaux et la bulle d'actions disparaissent (globals.css).
      const dejaImprimable = principale.hasAttribute("data-impression");
      if (!dejaImprimable) principale.setAttribute("data-impression", "");
      const retablir = () => {
        if (!dejaImprimable) principale.removeAttribute("data-impression");
        window.removeEventListener("afterprint", retablir);
      };
      window.addEventListener("afterprint", retablir);
      window.print();
    });
  }

  return (
    <div className="flex flex-col items-end gap-1" data-impression-masquer data-exports={quoi}>
      <div className="flex items-center gap-2">
        <Bouton type="button" variante="secondaire" taille="sm" onClick={excel} disabled={enCours}>
          {enCours ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
          Excel
        </Bouton>
        {pdf ? (
          <Bouton type="button" variante="secondaire" taille="sm" onClick={imprimer} disabled={enCours}>
            <FileText className="size-4" />
            PDF
          </Bouton>
        ) : null}
      </div>
      {erreur ? (
        <p role="alert" className="max-w-xs text-right text-xs text-danger">
          {erreur}
        </p>
      ) : null}
    </div>
  );
}
