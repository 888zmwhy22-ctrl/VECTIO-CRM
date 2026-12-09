"use client";

/**
 * =============================================================================
 *  Le tiroir du détail d'une case (décision de Louis du 09/12/2026)
 * =============================================================================
 *  Un clic sur une carte, une case de « Mon équipe » ou de la grille ouvre le
 *  détail À DROITE DE L'ÉCRAN, par-dessus la page, à hauteur de ce qu'on
 *  regarde : la page ne défile pas, rien ne s'ajoute en bas. Il montre la
 *  liste (qui, quoi, quand, la fiche) et « Ouvrir le point hebdo ».
 *
 *  UNE `<dialog>` NATIVE, ouverte par `showModal()` : elle se pose dans la
 *  couche supérieure du navigateur (aucun conteneur ne la rogne, règle 28),
 *  rend le reste inerte le temps de la lecture, se ferme par Échap, et rend
 *  le focus au bouton qui l'a ouverte. Le clic « à côté » est un clic sur
 *  le fond de la dialog elle-même, hors du panneau.
 * =============================================================================
 */

import { useEffect, useRef } from "react";
import Link from "next/link";
import { Loader2, X } from "lucide-react";

export type LigneTiroir = {
  /** ISO : une date traverse la frontière client en texte. */
  date: string;
  qui: string | null;
  quoi: string;
  precision: string | null;
  lien: string | null;
};

export type ContenuTiroir =
  | { etat: "chargement"; titre: string; sousTitre?: string | null }
  | { etat: "erreur"; titre: string; message: string }
  | {
      etat: "pret";
      titre: string;
      sousTitre?: string | null;
      total: number;
      lignes: LigneTiroir[];
      /** « Ouvrir le point hebdo » : l'adresse et le libellé de la semaine. */
      pointHebdo?: { href: string; libelle: string } | null;
    };

const DATE = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "2-digit" });

export function TiroirDetail({ contenu, surFermeture }: { contenu: ContenuTiroir | null; surFermeture: () => void }) {
  const dialogue = useRef<HTMLDialogElement>(null);
  const ouvert = contenu !== null;

  useEffect(() => {
    const element = dialogue.current;
    if (!element) return;
    if (ouvert && !element.open) element.showModal();
    if (!ouvert && element.open) element.close();
  }, [ouvert]);

  return (
    <dialog
      ref={dialogue}
      data-tiroir-detail
      aria-label={contenu?.titre ?? "Détail"}
      onCancel={(evenement) => {
        evenement.preventDefault();
        surFermeture();
      }}
      // Une fermeture venue d'ailleurs (le navigateur, un formulaire « dialog »)
      // remet l'état d'accord : sinon le tiroir ne se rouvrirait plus.
      onClose={() => {
        if (ouvert) surFermeture();
      }}
      onClick={(evenement) => {
        // Le fond de la dialog, hors du panneau : « clic à côté ».
        if (evenement.target === evenement.currentTarget) surFermeture();
      }}
      className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-dvh w-[min(30rem,100vw)] max-w-full border-0 border-l border-bordure-forte bg-surface-basse p-0 text-texte shadow-xl backdrop:bg-fond/60"
    >
      {contenu ? (
        <div className="flex h-full flex-col">
          <header className="flex shrink-0 items-start gap-3 border-b border-bordure px-5 py-4">
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-bold text-texte">{contenu.titre}</h2>
              {contenu.etat !== "erreur" && contenu.sousTitre ? (
                <p className="text-xs text-texte-doux">{contenu.sousTitre}</p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={surFermeture}
              aria-label="Fermer le détail"
              data-fermer-tiroir
              className="rounded-md p-1.5 text-texte-doux hover:bg-survol"
            >
              <X aria-hidden className="size-4" />
            </button>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4" aria-live="polite">
            {contenu.etat === "chargement" ? (
              <p className="flex items-center gap-2 text-sm text-texte-doux">
                <Loader2 aria-hidden className="size-4 animate-spin" /> Lecture du détail…
              </p>
            ) : contenu.etat === "erreur" ? (
              <p role="alert" className="text-sm text-danger">
                {contenu.message}
              </p>
            ) : contenu.lignes.length === 0 ? (
              <p className="text-sm text-texte-doux">Rien sur cette période.</p>
            ) : (
              <>
                <p className="mb-3 text-xs text-texte-doux" data-total-tiroir={contenu.total}>
                  {contenu.total} {contenu.total > 1 ? "lignes" : "ligne"}
                  {contenu.lignes.length < contenu.total ? ` · les ${contenu.lignes.length} premières` : ""}
                </p>
                <ul className="divide-y divide-bordure">
                  {contenu.lignes.map((ligne, index) => {
                    const corps = (
                      <>
                        <span className="w-16 shrink-0 text-xs text-texte-doux tabular-nums">
                          {DATE.format(new Date(ligne.date))}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-texte">{ligne.quoi}</span>
                          {ligne.precision || ligne.qui ? (
                            <span className="block truncate text-xs text-texte-doux">
                              {[ligne.precision, ligne.qui ? `par ${ligne.qui}` : null].filter(Boolean).join(" · ")}
                            </span>
                          ) : null}
                        </span>
                      </>
                    );
                    return (
                      <li key={`${ligne.date}-${index}`} data-ligne-tiroir>
                        {ligne.lien ? (
                          <Link href={ligne.lien} className="flex gap-3 py-2 hover:text-marque-texte">
                            {corps}
                          </Link>
                        ) : (
                          <div className="flex gap-3 py-2">{corps}</div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </div>

          {contenu.etat === "pret" && contenu.pointHebdo ? (
            <footer className="shrink-0 border-t border-bordure px-5 py-3">
              <Link
                href={contenu.pointHebdo.href}
                data-ouvrir-point-hebdo
                className="inline-flex rounded-lg border border-bordure px-3 py-1.5 text-sm text-texte hover:border-marque hover:text-marque-texte"
              >
                Ouvrir le point hebdo · {contenu.pointHebdo.libelle}
              </Link>
            </footer>
          ) : null}
        </div>
      ) : null}
    </dialog>
  );
}
