"use client";

/**
 * « Voir les archivés (n) » (lot J) : les listes ne montrent que ce qui est
 * actif, et ce lien discret déplie les archives — puis « Revenir aux fiches
 * actives ». Il remplace le menu « Archives » des barres de filtres, qui
 * mettait au même niveau qu'un vrai critère ce qu'on ne regarde presque
 * jamais. Absent quand il n'y a aucune archive.
 */

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Archive, ArrowLeft } from "lucide-react";
import { PARAMETRE_ARCHIVES } from "@/lib/archivage";

export function LienVoirArchives({ nombre }: { nombre: number }) {
  const chemin = usePathname();
  const parametres = useSearchParams();
  const enArchives = parametres.get(PARAMETRE_ARCHIVES) === "archives";
  if (!enArchives && nombre === 0) return null;

  const suivants = new URLSearchParams(parametres.toString());
  suivants.delete("page");
  if (enArchives) suivants.delete(PARAMETRE_ARCHIVES);
  else suivants.set(PARAMETRE_ARCHIVES, "archives");
  const requete = suivants.toString();

  return (
    <Link
      href={requete ? `${chemin}?${requete}` : chemin}
      data-lien-archives={enArchives ? "actifs" : "archives"}
      className="inline-flex items-center gap-1.5 text-xs text-texte-doux transition-colors hover:text-texte"
    >
      {enArchives ? <ArrowLeft className="size-3.5" /> : <Archive className="size-3.5" />}
      {enArchives ? "Revenir aux fiches actives" : `Voir les archivés (${nombre})`}
    </Link>
  );
}
