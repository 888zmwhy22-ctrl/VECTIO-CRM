"use client";

/**
 * =============================================================================
 *  « R+ ! » — la célébration salle de marché (lot K, décision de Louis du 08/12/2026)
 * =============================================================================
 *  Au centre de l'écran, sur un voile sombre : une pluie de
 *  billets en euros, des pièces d'or qui rebondissent, un léger tremblement à
 *  l'arrivée, un grand « R+ ! » doré qui tombe comme un tampon, le BM, le
 *  candidat, le client, le TJM, et « R+ du mois : n » qui défile.
 *
 *  - MONTRÉE À L'AUTEUR ET À TOUTE L'ÉQUIPE : l'auteur la reçoit de la réponse
 *    de son geste (`annoncerRPlusLocalement`), les autres par le flux
 *    (`FluxAnnonces`). Une annonce déjà vue ne revient pas.
 *  - SANS IMAGE, ELLE SUFFIT SEULE ; avec le média d'Administration ›
 *    Animations, il s'affiche dans la carte.
 *  - SI L'ON TAPE : un bandeau doré en haut, qui ne couvre rien.
 *  - UN CLIC OU ÉCHAP FERME ; aucun focus volé, aucun rafraîchissement de la
 *    page : aucune saisie perdue (règle 30).
 *  - « RÉDUIRE LES ANIMATIONS » : ni pluie, ni pièces, ni tremblement — la
 *    carte reste (`globals.css`).
 *  - ELLE RESTE JUSQU'AU CLIC (décision de Louis du 08/12/2026) : les
 *    effets jouent à l'arrivée puis s'arrêtent, la carte attend. La file,
 *    l'ordre et le « 1 / 3 » sont dans `Celebrations` ; ce fichier ne fait
 *    qu'afficher.
 * =============================================================================
 */

import { X } from "lucide-react";
import { MediaAnimation } from "@/components/layout/media-animation";
import { Compteur, PiecesOr, PluieBillets, RangFile } from "@/components/layout/decor-marche";
import { adresseAnimation, DUREE_RPLUS_MS, type AnimationActive } from "@/lib/animations";
import type { AnnonceRPlus as Annonce } from "@/lib/annonce-rplus";

type Position = { rang: number; total: number } | null;

export function CarteRPlus({
  annonce,
  enBandeau,
  fermer,
  animation,
  position,
}: {
  annonce: Annonce;
  enBandeau: boolean;
  fermer: () => void;
  animation?: AnimationActive;
  position: Position;
}) {
  return enBandeau ? (
    <Bandeau annonce={annonce} fermer={fermer} position={position} />
  ) : (
    <Voile annonce={annonce} fermer={fermer} animation={animation} position={position} />
  );
}

function Qui({ annonce }: { annonce: Annonce }) {
  return (
    <>
      {annonce.candidat ?? "Un candidat"} <span className="text-sur-nuit-doux">chez</span>{" "}
      <span className="font-semibold">{annonce.client}</span>
    </>
  );
}

function Voile({
  annonce,
  fermer,
  animation,
  position,
}: {
  annonce: Annonce;
  fermer: () => void;
  animation?: AnimationActive;
  position: Position;
}) {
  const dureeS = DUREE_RPLUS_MS / 1000;
  return (
    <div
      aria-live="polite"
      onClick={fermer}
      data-annonce-rplus={annonce.positionnementId}
      className="annonce-voile fixed inset-0 z-[100] overflow-hidden bg-nuit/85"
    >
      <div className="marche-secousse absolute inset-0 flex items-center justify-center px-4">
        <PluieBillets dureeS={dureeS} />
        <PiecesOr nombre={16} dureeS={dureeS} />

        <div
          role="status"
          className="annonce-carte relative w-full max-w-md overflow-hidden rounded-2xl border-2 border-or/60 bg-nuit-carte px-8 py-7 text-center shadow-2xl"
        >
          <RangFile position={position} className="absolute top-3 left-3 border border-or/40 text-or" />
          <button
            type="button"
            onClick={fermer}
            aria-label="Fermer l'annonce"
            className="absolute top-3 right-3 z-10 rounded p-1 text-sur-nuit-doux transition-colors hover:text-or"
          >
            <X className="size-4" />
          </button>
          {animation ? (
            <MediaAnimation
              src={adresseAnimation(animation.id)}
              typeMime={animation.typeMime}
              className="mx-auto mb-3 max-h-40 w-full rounded-xl object-contain"
            />
          ) : null}
          <p className="text-celebration font-black tracking-tight">
            <span className="marche-tampon marche-tampon-brille">R+ !</span>
          </p>
          {annonce.bm ? (
            <p className="mt-4 text-sm text-sur-nuit">
              Obtenu par <span className="font-bold text-or">{annonce.bm}</span>
            </p>
          ) : null}
          <p className="mt-1 text-sm break-words text-sur-nuit">
            <Qui annonce={annonce} />
          </p>
          {annonce.tjm !== null ? (
            <p className="mt-2 text-chiffre font-extrabold text-or">
              {annonce.tjm.toLocaleString("fr-FR")} € <span className="text-sm font-semibold text-sur-nuit-doux">/ jour</span>
            </p>
          ) : null}
          <p className="mt-4 inline-flex items-baseline gap-2 rounded-full border border-or/40 px-4 py-1 text-sm text-sur-nuit">
            R+ du mois :{" "}
            <span className="text-titre font-extrabold text-or">
              <Compteur jusqua={annonce.rPlusDuMois} />
            </span>
          </p>
          <p className="mt-4 text-xs text-sur-nuit-doux">Un clic ou Échap pour fermer</p>
        </div>
      </div>
    </div>
  );
}

/** Pendant une saisie : un bandeau doré en haut, qui ne recouvre rien de ce qu'on remplit. */
function Bandeau({ annonce, fermer, position }: { annonce: Annonce; fermer: () => void; position: Position }) {
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-4 z-[100] flex justify-center px-4">
      <div
        role="status"
        data-annonce-rplus={annonce.positionnementId}
        className="annonce-bandeau pointer-events-auto flex w-full max-w-xl items-center gap-3 rounded-xl border border-or-fonce bg-or px-4 py-3 text-nuit shadow-lg"
      >
        <span className="shrink-0 text-titre font-black">R+ !</span>
        <p className="min-w-0 flex-1 text-sm">
          {annonce.bm ? <span className="font-bold">{annonce.bm} · </span> : null}
          {annonce.candidat ?? "Un candidat"} chez <span className="font-semibold">{annonce.client}</span>
          {annonce.tjm !== null ? ` · ${annonce.tjm.toLocaleString("fr-FR")} € / jour` : ""}
          <span className="block text-xs">R+ du mois : {annonce.rPlusDuMois}</span>
        </p>
        <RangFile position={position} className="shrink-0 border border-nuit/30" />
        <button type="button" onClick={fermer} aria-label="Fermer l'annonce" className="shrink-0 rounded p-1">
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}
