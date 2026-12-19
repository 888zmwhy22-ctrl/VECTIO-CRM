/**
 * « Région X — référent : … » (19/12/2026, retours de Sophie) : une
 * INFORMATION posée sur le prospect, jamais un refus ni une réservation. Sans
 * région (pas de code postal), rien ne s'affiche : le prospect reste à tous.
 */

import { MapPin } from "lucide-react";
import type { EtiquetteRegion } from "@/lib/services/referents-regions";

export function EtiquetteRegionProspect({ etiquette }: { etiquette: EtiquetteRegion }) {
  return (
    <span className="inline-flex items-center gap-1 text-xs text-texte-doux" data-region-prospect={etiquette.region}>
      <MapPin aria-hidden className="size-3" />
      Région {etiquette.libelle}
      {etiquette.referents.length > 0 ? ` — référent : ${etiquette.referents.join(", ")}` : ""}
    </span>
  );
}
