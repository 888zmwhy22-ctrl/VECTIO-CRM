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
 *    d'actions, quatre secondes.
 *  - LE D+ EST PLUS VISIBLE : un voile léger au centre, cinq secondes — sauf
 *    si l'on est en train de taper, auquel cas il se pose dans le coin, comme
 *    un R+. Il ne couvre jamais une saisie.
 *  - UN CLIC OU ÉCHAP FERME, aucun focus volé (`aria-live="polite"`), aucune
 *    navigation ni `router.refresh()` : rien de ce qui est à l'écran ne bouge.
 *  - « Réduire les animations » masque ce qui bouge (`animation-media-anime`,
 *    `globals.css`) ; une image fixe reste.
 *  - LA FERMETURE suit une heure de fin fixée à l'arrivée (`useFileCelebrations`,
 *    lot K) : rien ne la repousse, et un délai suspendu se rattrape au retour
 *    sur l'onglet. Rien qui se réveille.
 * =============================================================================
 */

import { useEffect } from "react";
import { X } from "lucide-react";
import { MediaAnimation } from "@/components/layout/media-animation";
import { saisieEnCours, useSonCelebration } from "@/components/layout/decor-marche";
import { useFileCelebrations } from "@/components/layout/use-file-celebrations";
import {
  adresseAnimation,
  EVENEMENT_CELEBRATION,
  PRESENTATION_CELEBRATION,
  type AnimationsActives,
  type Celebration,
  type SonsActifs,
} from "@/lib/animations";

type Affichee = Celebration & { enCoin: boolean };

let compteur = 0;

export function CelebrationGeste({
  actif,
  animations,
  sons = {},
  sonActif = false,
}: {
  actif: boolean;
  animations: AnimationsActives;
  sons?: SonsActifs;
  sonActif?: boolean;
}) {
  const { tete, recevoir, fermer } = useFileCelebrations<Affichee>();

  useEffect(() => {
    if (!actif) return;
    const ecouter = (evenement: Event) => {
      const recue = (evenement as CustomEvent<Celebration>).detail;
      if (!recue || recue.evenement === "R_PLUS" || !animations[recue.evenement]) return;
      const presentation = PRESENTATION_CELEBRATION[recue.evenement];
      compteur += 1;
      recevoir(`geste:${compteur}`, { ...recue, enCoin: presentation.enCoin || saisieEnCours() }, presentation.dureeMs);
    };
    window.addEventListener(EVENEMENT_CELEBRATION, ecouter);
    return () => window.removeEventListener(EVENEMENT_CELEBRATION, ecouter);
  }, [actif, animations, recevoir]);

  useSonCelebration(tete ? sons[tete.contenu.evenement]?.id : undefined, sonActif, tete?.id ?? null);

  if (!tete) return null;
  const courante = tete.contenu;
  const animation = animations[courante.evenement];
  if (!animation) return null;

  const carte = (
    <div
      role="status"
      data-celebration={courante.evenement}
      onClick={fermer}
      className="annonce-carte pointer-events-auto relative w-full max-w-xs cursor-pointer overflow-hidden rounded-2xl border border-marque/40 bg-surface-haute p-4 text-center shadow-2xl"
    >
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
      <p className="mt-3 text-sm font-semibold text-succes">{courante.titre}</p>
      {courante.detail ? <p className="text-sm break-words text-texte">{courante.detail}</p> : null}
      <span
        aria-hidden
        className="annonce-duree absolute bottom-0 left-0 h-1 bg-succes"
        style={{ animationDuration: `${PRESENTATION_CELEBRATION[courante.evenement].dureeMs}ms` }}
      />
    </div>
  );

  return courante.enCoin ? (
    <div key={tete.id} aria-live="polite" className="pointer-events-none fixed right-4 bottom-20 z-[100]">
      {carte}
    </div>
  ) : (
    <div
      key={tete.id}
      aria-live="polite"
      onClick={fermer}
      className="annonce-voile fixed inset-0 z-[100] flex items-center justify-center bg-fond/50 px-4"
    >
      {carte}
    </div>
  );
}
