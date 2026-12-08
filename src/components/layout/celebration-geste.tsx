"use client";

/**
 * =============================================================================
 *  La célébration d'un geste — R+, D+, RT, RH+, palier (lots G et I, décision de Louis du 08/12/2026)
 * =============================================================================
 *  Le média choisi dans Administration › Animations, montré à l'AUTEUR du
 *  geste, juste après qu'il a réussi. Rien n'est diffusé aux autres écrans :
 *  seule l'ouverture de compte l'est (`AnnonceOuverture`, règle 30).
 *
 *  - SANS MÉDIA RÉGLÉ, RIEN : un RT ne fait pas apparaître une carte vide.
 *  - LE R+ N'EST PLUS ICI (lot K) : il a sa célébration à lui, diffusée à
 *    toute l'équipe (`AnnonceRPlus`). Un `celebrer` R+ est ignoré.
 *  - LE RT EST SOBRE : une carte en bas à droite, au-dessus de la bulle
 *    d'actions.
 *  - LE D+ EST PLUS VISIBLE : un voile léger au centre — sauf
 *    si l'on est en train de taper, auquel cas il se pose dans le coin, comme
 *    un R+. Il ne couvre jamais une saisie.
 *  - UN CLIC OU ÉCHAP FERME, aucun focus volé (`aria-live="polite"`), aucune
 *    navigation ni `router.refresh()` : rien de ce qui est à l'écran ne bouge.
 *  - « Réduire les animations » masque ce qui bouge (`animation-media-anime`,
 *    `globals.css`) ; une image fixe reste.
 *  - ELLE RESTE JUSQU'AU CLIC (décision de Louis du 08/12/2026). La file,
 *    l'ordre et le « 1 / 3 » sont dans `Celebrations` : ce fichier ne fait
 *    qu'afficher.
 * =============================================================================
 */

import { X } from "lucide-react";
import { MediaAnimation } from "@/components/layout/media-animation";
import { RangFile } from "@/components/layout/decor-marche";
import { adresseAnimation, type AnimationActive, type Celebration } from "@/lib/animations";

export function CarteGeste({
  celebration,
  animation,
  enCoin,
  fermer,
  position,
}: {
  celebration: Celebration;
  animation: AnimationActive;
  enCoin: boolean;
  fermer: () => void;
  position: { rang: number; total: number } | null;
}) {
  const carte = (
    <div
      role="status"
      data-celebration={celebration.evenement}
      onClick={fermer}
      className="annonce-carte pointer-events-auto relative w-full max-w-xs cursor-pointer overflow-hidden rounded-2xl border border-marque/40 bg-surface-haute p-4 text-center shadow-2xl"
    >
      <RangFile position={position} className="absolute top-2 left-2 z-10 border border-bordure bg-surface-haute/80 text-texte-doux" />
      <button
        type="button"
        onClick={fermer}
        aria-label="Fermer"
        className="absolute top-2 right-2 z-10 rounded bg-surface-haute/80 p-1 text-texte-faible transition-colors hover:bg-survol hover:text-texte"
      >
        <X className="size-4" />
      </button>
      <MediaAnimation
        src={adresseAnimation(animation.id)}
        typeMime={animation.typeMime}
        className="max-h-48 w-full rounded-xl"
      />
      <p className="mt-3 text-sm font-semibold text-succes">{celebration.titre}</p>
      {celebration.detail ? <p className="text-sm break-words text-texte">{celebration.detail}</p> : null}
      <p className="mt-2 text-xs text-texte-faible">Un clic ou Échap pour fermer</p>
    </div>
  );

  return enCoin ? (
    <div aria-live="polite" className="pointer-events-none fixed right-4 bottom-20 z-[100]">
      {carte}
    </div>
  ) : (
    <div
      aria-live="polite"
      onClick={fermer}
      className="annonce-voile fixed inset-0 z-[100] flex items-center justify-center bg-fond/50 px-4"
    >
      {carte}
    </div>
  );
}
