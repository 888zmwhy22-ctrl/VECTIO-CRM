"use client";

/**
 * Le média d'une animation (lot G) : une image, un GIF ou une vidéo MP4.
 *
 * - La vidéo part SANS SON (`muted`), en boucle courte, sans contrôles : une
 *   annonce ne doit ni faire de bruit dans un open space, ni demander un
 *   geste. `playsInline` la garde dans la carte sur un téléphone.
 * - Ce qui BOUGE porte `animation-media-anime` : « réduire les animations »
 *   (système ou Mon profil) le masque en CSS (`globals.css`), sans script.
 * - `alt=""` : le média est décoratif, le texte de l'annonce dit tout.
 */

import { estUneVideo, typeAnime } from "@/lib/animations";
import { cn } from "@/lib/utils";

export function MediaAnimation({ src, typeMime, className }: { src: string; typeMime: string; className?: string }) {
  const classe = cn("mx-auto max-w-full rounded-lg object-contain", typeAnime(typeMime) && "animation-media-anime", className);
  if (estUneVideo(typeMime)) {
    return <video src={src} className={classe} autoPlay muted loop playsInline aria-hidden data-animation-media />;
  }
  // Un média déposé par un Founder, servi par le CRM : pas d'optimisation
  // d'image de Next à brancher pour cela.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" className={classe} data-animation-media />;
}
