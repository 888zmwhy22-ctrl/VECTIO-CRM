"use client";

/**
 * =============================================================================
 *  « R+ ! » — la célébration salle de marché (lot K, décision de Louis du 08/12/2026)
 * =============================================================================
 *  Au centre de l'écran, sur un voile sombre, cinq secondes : une pluie de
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
 *  - LA FERMETURE AUTOMATIQUE suit `useFileCelebrations` : une heure de fin,
 *    jamais repoussée (le correctif de la carte qui restait affichée).
 * =============================================================================
 */

import { useEffect } from "react";
import { X } from "lucide-react";
import { MediaAnimation } from "@/components/layout/media-animation";
import { Compteur, PiecesOr, PluieBillets, saisieEnCours, useSonCelebration } from "@/components/layout/decor-marche";
import { useFileCelebrations } from "@/components/layout/use-file-celebrations";
import { adresseAnimation, DUREE_RPLUS_MS, type AnimationActive } from "@/lib/animations";
import { EVENEMENT_ANNONCE_RPLUS, estUneAnnonceRPlus, type AnnonceRPlus as Annonce } from "@/lib/annonce-rplus";

type Affichee = Annonce & { enBandeau: boolean };

const echapFerme = (annonce: Affichee) => !annonce.enBandeau;

export function AnnonceRPlus({
  actif,
  animation,
  sonId,
  sonActif,
}: {
  actif: boolean;
  animation?: AnimationActive;
  sonId?: string;
  sonActif: boolean;
}) {
  const { tete, recevoir, fermer } = useFileCelebrations<Affichee>({ echapFerme });

  useEffect(() => {
    if (!actif) return;
    const ecouter = (evenement: Event) => {
      const recue = (evenement as CustomEvent<unknown>).detail;
      if (!estUneAnnonceRPlus(recue)) return;
      recevoir(recue.id, { ...recue, enBandeau: saisieEnCours() }, DUREE_RPLUS_MS);
    };
    window.addEventListener(EVENEMENT_ANNONCE_RPLUS, ecouter);
    return () => window.removeEventListener(EVENEMENT_ANNONCE_RPLUS, ecouter);
  }, [actif, recevoir]);

  useSonCelebration(sonId, sonActif, tete?.id ?? null);

  if (!tete) return null;
  const annonce = tete.contenu;
  return annonce.enBandeau ? (
    <Bandeau key={tete.id} annonce={annonce} fermer={fermer} />
  ) : (
    <Voile key={tete.id} annonce={annonce} fermer={fermer} animation={animation} />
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

function Voile({ annonce, fermer, animation }: { annonce: Annonce; fermer: () => void; animation?: AnimationActive }) {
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
          <span
            aria-hidden
            className="annonce-duree absolute bottom-0 left-0 h-1 bg-or"
            style={{ animationDuration: `${DUREE_RPLUS_MS}ms` }}
          />
        </div>
      </div>
    </div>
  );
}

/** Pendant une saisie : un bandeau doré en haut, qui ne recouvre rien de ce qu'on remplit. */
function Bandeau({ annonce, fermer }: { annonce: Annonce; fermer: () => void }) {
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
        <button type="button" onClick={fermer} aria-label="Fermer l'annonce" className="shrink-0 rounded p-1">
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}
