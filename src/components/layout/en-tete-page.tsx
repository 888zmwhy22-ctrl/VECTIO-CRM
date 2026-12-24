/**
 * En-tête commun à tous les écrans : fil d'Ariane, titre, sous-titre et zone
 * d'actions. Le halo et le motif diagonal de la charte y sont appliqués, ce qui
 * donne à chaque page la même signature visuelle que vos slides.
 */

import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";

export type MiettePain = { libelle: string; href?: string };

export function EnTetePage({
  filAriane,
  titre,
  sousTitre,
  actions,
  onglets,
  children,
}: {
  filAriane?: MiettePain[];
  titre: ReactNode;
  sousTitre?: ReactNode;
  actions?: ReactNode;
  /**
   * Les onglets d'une page qui en a (lot 10h : tableau de bord, comptes &
   * contacts), posés au-dessus du titre : ils disent où l'on est avant ce
   * qu'on y voit, et restent à la même place d'un onglet à l'autre.
   */
  onglets?: ReactNode;
  /** Contenu additionnel affiché sous le titre (onglets, statistiques…). */
  children?: ReactNode;
}) {
  return (
    // `shrink-0` est indispensable : l'en-tête est un enfant direct du conteneur
    // flex vertical de `layout.tsx`. Sans lui, le navigateur le comprime jusqu'à
    // le faire disparaître dès que le contenu de la page dépasse la hauteur
    // de l'écran.
    <header className="relative shrink-0 overflow-hidden border-b border-bordure bg-surface-basse">
      {/* Deux couches décoratives superposées, purement visuelles. */}
      <div className="halo-vectio pointer-events-none absolute inset-0 opacity-60" />
      <div className="motif-vectio pointer-events-none absolute inset-0 opacity-40" />

      <div className="relative px-8 py-6">
        {onglets ? <div className="mb-4 border-b border-bordure">{onglets}</div> : null}
        {filAriane && filAriane.length > 0 ? (
          <nav aria-label="Fil d'Ariane" className="mb-3 flex items-center gap-1.5 text-xs">
            {filAriane.map((miette, index) => (
              <span key={`${miette.libelle}-${index}`} className="flex items-center gap-1.5">
                {index > 0 ? (
                  <ChevronRight className="size-3 text-texte-faible" />
                ) : null}
                {miette.href ? (
                  <Link
                    href={miette.href}
                    className="text-texte-doux transition-colors hover:text-marque-texte"
                  >
                    {miette.libelle}
                  </Link>
                ) : (
                  <span className="text-texte-faible">{miette.libelle}</span>
                )}
              </span>
            ))}
          </nav>
        ) : null}

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="truncate text-titre font-bold tracking-tight text-texte">
              {titre}
            </h1>
            {sousTitre ? (
              <p className="mt-1.5 text-sm text-texte-doux">{sousTitre}</p>
            ) : null}
          </div>
          {actions ? (
            <div className="flex max-w-full shrink-0 flex-wrap items-center gap-2">{actions}</div>
          ) : null}
        </div>

        {children ? <div className="mt-5">{children}</div> : null}
      </div>
    </header>
  );
}
