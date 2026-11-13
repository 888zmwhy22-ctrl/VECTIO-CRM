/**
 * =============================================================================
 *  Les onglets d'une page (lot 10h)
 * =============================================================================
 *  DES LIENS, PAS DES BOUTONS : chaque onglet a sa propre adresse. Le bouton
 *  retour, un lien partagé et une redirection ramènent donc au bon onglet, et
 *  le serveur ne calcule que celui qu'on regarde — cinq onglets rendus d'un
 *  coup et masqués en CSS coûteraient cinq tableaux de bord à chaque clic.
 *
 *  Composant serveur : aucun état, l'onglet actif vient de l'adresse.
 * =============================================================================
 */

import Link from "next/link";
import { cn } from "@/lib/utils";

export type Onglet = { cle: string; libelle: string; href: string };

export function OngletsPage({
  onglets,
  actif,
  libelle,
}: {
  onglets: readonly Onglet[];
  actif: string;
  /** Le nom accessible de la barre (« Tableau de bord », « Comptes & contacts »). */
  libelle: string;
}) {
  return (
    <nav aria-label={libelle} className="-mb-px flex gap-1 overflow-x-auto">
      {onglets.map((onglet) => {
        const estActif = onglet.cle === actif;
        return (
          <Link
            key={onglet.cle}
            href={onglet.href}
            aria-current={estActif ? "page" : undefined}
            className={cn(
              "shrink-0 rounded-t-lg border-b-2 px-3.5 py-2 text-sm font-semibold whitespace-nowrap transition-colors",
              estActif
                ? "border-marque text-texte"
                : "border-transparent text-texte-doux hover:border-bordure-forte hover:text-texte",
            )}
          >
            {onglet.libelle}
          </Link>
        );
      })}
    </nav>
  );
}
