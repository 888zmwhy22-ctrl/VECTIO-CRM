"use client";

/**
 * =============================================================================
 *  « Nouveau client ! » — l'annonce d'ouverture de compte
 * =============================================================================
 *  Lot 9b, refaite aux corrections terrain V1 (maquette validée par Louis le
 *  26/11/2026), puis au lot K (décision du 08/12/2026) : LE SOMMET des
 *  célébrations, au-dessus du R+. Plein écran, huit secondes : pluie de
 *  billets dense, pluie d'or, confettis dorés, feux d'artifice derrière la
 *  carte, double tremblement, « NOUVEAU CLIENT ! » en très grand, le nom du
 *  compte qui s'écrit lettre par lettre, le BM, le consultant, la date de
 *  démarrage et « Comptes ouverts cette année : n ». C'est le seul endroit du CRM où quelque chose
 *  apparaît sans qu'on l'ait demandé — d'où les garanties ci-dessous, qui sont
 *  le vrai contenu de ce fichier.
 *
 *  1. ELLE NE FAIT PERDRE AUCUNE SAISIE. Elle ne rafraîchit RIEN : pas de
 *     `router.refresh()`, pas de navigation, pas de rendu de la page
 *     au-dessous. Elle vit dans le gabarit racine, montée une fois.
 *     ET SI L'ON EST EN TRAIN DE TAPER quand elle arrive (un champ de saisie
 *     a le focus), elle ne couvre pas l'écran : elle se pose en bandeau, en
 *     haut, sans rien recouvrir de ce qu'on remplit.
 *  2. ELLE NE VOLE PAS LE FOCUS. Aucun `autoFocus`, aucun piège de
 *     tabulation. `aria-live="polite"` la fait lire à la fin de ce que le
 *     lecteur d'écran annonce, pas en travers.
 *  3. ELLE SE FERME D'UN CLIC, n'importe où sur le voile, ou par Échap — et
 *     d'elle-même au bout de quelques secondes.
 *  4. ELLE RESPECTE « RÉDUIRE LES ANIMATIONS » (système ou « Mon profil ») :
 *     ni pluie, ni confettis, ni feux, ni tremblement, ni barre qui s'écoule
 *     (`globals.css`) — la carte reste.
 *
 *  DEUX ARRIVÉES, UNE SEULE ANNONCE. Les autres écrans la reçoivent par le
 *  flux en direct (`FluxAnnonces`, qui la relaie en événement de fenêtre) ;
 *  l'AUTEUR du D+ la reçoit de son propre panneau (`EVENEMENT_ANNONCE_LOCALE`),
 *  sans dépendre du flux. Une annonce déjà montrée ne revient pas.
 *
 *  LE DÉLAI D'EFFACEMENT EST UNE HEURE DE FIN (`useFileCelebrations`), pas un
 *  `setInterval` : il ne se répète pas, ne réveille aucun traitement et
 *  n'écrit rien (règles 16 et 20).
 * =============================================================================
 */

import { useEffect } from "react";
import Link from "next/link";
import { PartyPopper, X } from "lucide-react";
import { MediaAnimation } from "@/components/layout/media-animation";
import {
  Compteur,
  ConfettisDores,
  FeuxArtifice,
  LettreParLettre,
  PiecesOr,
  PluieBillets,
  saisieEnCours,
  useSonCelebration,
} from "@/components/layout/decor-marche";
import { useFileCelebrations } from "@/components/layout/use-file-celebrations";
import { adresseAnimation, DUREE_OUVERTURE_MS, type AnimationActive } from "@/lib/animations";
import { EVENEMENT_ANNONCE_LOCALE, estUneAnnonce, type AnnonceOuverture as Annonce } from "@/lib/annonce-ouverture";
import { formaterDate } from "@/lib/utils";

type Affichee = Annonce & { enBandeau: boolean };

const echapFerme = (annonce: Affichee) => !annonce.enBandeau;

export function AnnonceOuverture({
  actif,
  animation,
  sonId,
  sonActif = false,
}: {
  actif: boolean;
  animation?: AnimationActive;
  sonId?: string;
  sonActif?: boolean;
}) {
  // Une annonce à la fois ; les suivantes attendent leur tour.
  const { tete, recevoir, fermer } = useFileCelebrations<Affichee>({ echapFerme });

  // L'annonce remise par le panneau du D+, ou relayée du flux par `FluxAnnonces`.
  useEffect(() => {
    if (!actif) return;
    const ecouter = (evenement: Event) => {
      const recue = (evenement as CustomEvent<unknown>).detail;
      if (!estUneAnnonce(recue)) return;
      recevoir(recue.id, { ...recue, enBandeau: saisieEnCours() }, DUREE_OUVERTURE_MS);
    };
    window.addEventListener(EVENEMENT_ANNONCE_LOCALE, ecouter);
    return () => window.removeEventListener(EVENEMENT_ANNONCE_LOCALE, ecouter);
  }, [actif, recevoir]);

  useSonCelebration(sonId, sonActif, tete?.id ?? null);

  if (!tete) return null;
  return tete.contenu.enBandeau ? (
    <Bandeau key={tete.id} annonce={tete.contenu} fermer={fermer} />
  ) : (
    <PleinEcran key={tete.id} annonce={tete.contenu} fermer={fermer} animation={animation} />
  );
}

function Details({ annonce }: { annonce: Annonce }) {
  const qui = annonce.porteur ?? annonce.parQui;
  const demarre = annonce.demarreLe ? ` le ${formaterDate(annonce.demarreLe)}` : "";
  return (
    <>
      {qui ? (
        <p className="text-sm text-sur-nuit">
          Ouvert par <span className="font-bold text-or">{qui}</span>
        </p>
      ) : null}
      <p className="text-sm text-sur-nuit-doux">
        {annonce.consultant ?? "Un consultant"} démarre{demarre}
      </p>
    </>
  );
}

function PleinEcran({
  annonce,
  fermer,
  animation,
}: {
  annonce: Annonce;
  fermer: () => void;
  /** Lot G : l'image, le GIF ou la vidéo choisis dans Administration › Animations. */
  animation?: AnimationActive;
}) {
  const dureeS = DUREE_OUVERTURE_MS / 1000;
  return (
    // LE VOILE ENTIER FERME : « fermable d'un clic », n'importe où. Le lien
    // vers le compte, lui, s'ouvre sans être pris pour une simple fermeture.
    <div
      aria-live="polite"
      onClick={fermer}
      data-annonce-ouverture={annonce.id}
      className="annonce-voile fixed inset-0 z-[100] overflow-hidden bg-nuit/90"
    >
      <div className="marche-secousse-double absolute inset-0 flex items-center justify-center px-4">
        <FeuxArtifice dureeMs={DUREE_OUVERTURE_MS} />
        <PluieBillets dense dureeS={dureeS} />
        <PiecesOr dureeS={dureeS} />
        <ConfettisDores dureeS={dureeS} />

        <div
          role="status"
          className="annonce-carte relative w-full max-w-2xl overflow-hidden rounded-3xl border-2 border-or/70 bg-nuit-carte/95 px-8 py-9 text-center shadow-2xl"
        >
          <button
            type="button"
            onClick={fermer}
            aria-label="Fermer l'annonce"
            className="absolute top-3 right-3 z-10 rounded p-1 text-sur-nuit-doux transition-colors hover:text-or"
          >
            <X className="size-5" />
          </button>
          {animation ? (
            <MediaAnimation
              src={adresseAnimation(animation.id)}
              typeMime={animation.typeMime}
              className="mx-auto mb-4 max-h-56 w-full rounded-xl object-contain"
            />
          ) : null}
          <p className="text-celebration-geant font-black tracking-tight">
            <span className="marche-tampon marche-tampon-brille">NOUVEAU CLIENT !</span>
          </p>
          <Link
            href={`/comptes/${annonce.compteId}`}
            onClick={(evenement) => {
              evenement.stopPropagation();
              fermer();
            }}
            className="mt-4 block text-celebration font-extrabold break-words text-or underline-offset-8 hover:underline"
          >
            <LettreParLettre texte={annonce.compteNom} delaiMs={750} pasMs={Math.min(90, Math.round(1800 / Math.max(1, annonce.compteNom.length)))} />
          </Link>
          <div className="mt-4 space-y-0.5">
            <Details annonce={annonce} />
          </div>
          {annonce.comptesOuvertsAnnee !== null ? (
            <p className="mt-5 inline-flex items-baseline gap-2 rounded-full border border-or/40 px-5 py-1.5 text-sm text-sur-nuit">
              Comptes ouverts cette année :{" "}
              <span className="text-titre font-extrabold text-or">
                <Compteur jusqua={annonce.comptesOuvertsAnnee} delaiMs={1600} />
              </span>
            </p>
          ) : null}
          <p className="mt-4 text-xs text-sur-nuit-doux">Un clic ou Échap pour fermer</p>
          <span
            aria-hidden
            className="annonce-duree absolute bottom-0 left-0 h-1.5 bg-or"
            style={{ animationDuration: `${DUREE_OUVERTURE_MS}ms` }}
          />
        </div>
      </div>
    </div>
  );
}

/** Pendant une saisie : un bandeau doré en haut, qui ne recouvre pas ce qu'on remplit. */
function Bandeau({ annonce, fermer }: { annonce: Annonce; fermer: () => void }) {
  const qui = annonce.porteur ?? annonce.parQui;
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-4 z-[100] flex justify-center px-4">
      <div
        role="status"
        data-annonce-ouverture={annonce.id}
        className="annonce-bandeau pointer-events-auto flex w-full max-w-xl items-center gap-3 rounded-xl border border-or-fonce bg-or px-4 py-3 text-nuit shadow-lg"
      >
        <PartyPopper className="size-5 shrink-0" />
        <p className="min-w-0 flex-1 text-sm">
          <span className="font-black">NOUVEAU CLIENT : </span>
          <Link href={`/comptes/${annonce.compteId}`} className="font-bold underline underline-offset-2">
            {annonce.compteNom}
          </Link>
          {qui ? <span> · {qui}</span> : null}
          <span className="block text-xs">
            {annonce.consultant ?? "Un consultant"} démarre
            {annonce.demarreLe ? ` le ${formaterDate(annonce.demarreLe)}` : ""}
            {annonce.comptesOuvertsAnnee !== null ? ` · comptes ouverts cette année : ${annonce.comptesOuvertsAnnee}` : ""}
          </span>
        </p>
        <button type="button" onClick={fermer} aria-label="Fermer l'annonce" className="shrink-0 rounded p-1">
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}
