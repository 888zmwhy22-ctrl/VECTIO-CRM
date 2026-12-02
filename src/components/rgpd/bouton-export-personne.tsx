/**
 * « Exporter ses données » (audit I7) : un simple lien vers l'archive. Il
 * n'apparaît qu'à qui porte la permission, mais c'est le SERVICE qui décide
 * (règle 15) : un lien recopié par quelqu'un d'autre rend un refus.
 */

import { Download } from "lucide-react";
import { BoutonLien } from "@/components/ui/primitives";
import type { GenreExport } from "@/lib/services/export-personne";

export function BoutonExportPersonne({ genre, id }: { genre: GenreExport; id: string }) {
  return (
    <BoutonLien
      href={`/export-personne?genre=${genre}&id=${encodeURIComponent(id)}`}
      variante="secondaire"
      taille="sm"
      prefetch={false}
      title="Droit d'accès RGPD : une archive avec tout ce que le CRM détient sur cette personne (page lisible, données, documents). L'export laisse une trace."
    >
      <Download className="size-4" />
      Exporter ses données
    </BoutonLien>
  );
}
