"use client";

/**
 * =============================================================================
 *  Lien « afficher / masquer les archives » d'une fiche
 * =============================================================================
 *  Sur une fiche, les échanges et les tâches archivés sont masqués par défaut.
 *  Ce lien les fait réapparaître (grisés, avec un bouton pour les restaurer)
 *  en ajoutant `?archives=tous` à l'adresse — comme les filtres des listes,
 *  l'état vit dans l'URL et se partage par simple copier-coller.
 * =============================================================================
 */

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Archive } from "lucide-react";
import { PARAMETRE_ARCHIVES } from "@/lib/archivage";

export function LienArchives({ nombre }: { nombre: number }) {
  const chemin = usePathname();
  const parametres = useSearchParams();
  const affiches = parametres.get(PARAMETRE_ARCHIVES) === "tous";

  // Rien à montrer : on n'encombre pas l'écran d'un lien inutile.
  if (!affiches && nombre === 0) return null;

  const suivants = new URLSearchParams(parametres.toString());
  if (affiches) {
    suivants.delete(PARAMETRE_ARCHIVES);
  } else {
    suivants.set(PARAMETRE_ARCHIVES, "tous");
  }
  const requete = suivants.toString();

  return (
    <Link
      href={requete ? `${chemin}?${requete}` : chemin}
      scroll={false}
      className="inline-flex items-center gap-1.5 text-xs text-texte-doux transition-colors hover:text-texte"
    >
      <Archive className="size-3.5" />
      {affiches ? "Masquer les archives" : `Afficher les archives (${nombre})`}
    </Link>
  );
}
