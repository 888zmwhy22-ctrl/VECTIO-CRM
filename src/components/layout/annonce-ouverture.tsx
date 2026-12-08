"use client";

/**
 * =============================================================================
 *  « Nouveau client ! » — l'annonce d'ouverture de compte
 * =============================================================================
 *  Lot 9b, refaite aux corrections terrain V1 (maquette validée par Louis le
 *  26/11/2026) : un voile plein écran, quelques secondes, le nom du compte,
 *  du BM et du consultant. C'est le seul endroit du CRM où quelque chose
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
 *     ni confettis, ni rebond, ni barre qui s'écoule (`globals.css`).
 *
 *  DEUX ARRIVÉES, UNE SEULE ANNONCE. Les autres écrans la reçoivent par le
 *  flux en direct ; l'AUTEUR du D+ la reçoit de son propre panneau
 *  (`EVENEMENT_ANNONCE_LOCALE`), sans dépendre du flux — c'est ce qui lui
 *  manquait. Une annonce déjà montrée ne revient pas, quel que soit le
 *  chemin.
 *
 *  LE DÉLAI D'EFFACEMENT EST UN `setTimeout`, pas un `setInterval` : il ne se
 *  répète pas, ne réveille aucun traitement et n'écrit rien (règles 16 et 20).
 * =============================================================================
 */

import { MediaAnimation } from "@/components/layout/media-animation";
import { adresseAnimation, type AnimationActive } from "@/lib/animations";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { PartyPopper, X } from "lucide-react";
import { EVENEMENT_ANNONCE_LOCALE, estUneAnnonce, type AnnonceOuverture as Annonce } from "@/lib/annonce-ouverture";
import { cn, formaterDate } from "@/lib/utils";

/** Combien de temps l'annonce reste à l'écran. */
const DUREE_MS = 6000;

/** Les couleurs des confettis : des jetons de la charte, jamais une valeur en dur (règle 1). */
const TEINTES = ["bg-marque", "bg-succes", "bg-attention", "bg-danger", "bg-accent-profond", "bg-accent-vif"];

/**
 * Les confettis, tirés UNE fois au chargement du module : un tirage pendant
 * le rendu changerait à chaque rendu.
 */
const CONFETTIS = Array.from({ length: 48 }, (_, index) => ({
  teinte: TEINTES[index % TEINTES.length],
  gauche: `${Math.round(Math.random() * 100)}%`,
  delai: `${(Math.random() * 1.8).toFixed(2)}s`,
  duree: `${(2.6 + Math.random() * 1.8).toFixed(2)}s`,
}));

type Affichee = Annonce & { enBandeau: boolean };

/** Quelqu'un est-il en train de taper ? Alors on ne lui couvre pas l'écran. */
function saisieEnCours(): boolean {
  const actif = document.activeElement;
  if (!(actif instanceof HTMLElement)) return false;
  if (actif.isContentEditable || actif instanceof HTMLTextAreaElement) return true;
  if (!(actif instanceof HTMLInputElement)) return false;
  return !["button", "submit", "reset", "checkbox", "radio", "file", "hidden"].includes(actif.type);
}

export function AnnonceOuverture({ actif, animation }: { actif: boolean; animation?: AnimationActive }) {
  // Une annonce à la fois ; les suivantes attendent leur tour.
  const [file, setFile] = useState<Affichee[]>([]);
  const vues = useRef(new Set<string>());

  const recevoir = useCallback((recue: unknown) => {
    if (!estUneAnnonce(recue) || vues.current.has(recue.id)) return;
    vues.current.add(recue.id);
    setFile((actuelles) => [...actuelles, { ...recue, enBandeau: saisieEnCours() }]);
  }, []);

  const fermer = useCallback(() => setFile((actuelles) => actuelles.slice(1)), []);

  // L'annonce remise par le panneau du D+ : l'auteur la voit sans le flux.
  useEffect(() => {
    if (!actif) return;
    const ecouter = (evenement: Event) => recevoir((evenement as CustomEvent<unknown>).detail);
    window.addEventListener(EVENEMENT_ANNONCE_LOCALE, ecouter);
    return () => window.removeEventListener(EVENEMENT_ANNONCE_LOCALE, ecouter);
  }, [actif, recevoir]);

  // Le flux en direct : les autres écrans.
  useEffect(() => {
    // PAS DE FLUX POUR QUI N'EST PAS CONNECTÉ : la route refuserait, et
    // `EventSource` retenterait indéfiniment sur un 401.
    if (!actif) return;
    const source = new EventSource("/api/annonces");
    source.addEventListener("ouverture", (evenement) => {
      try {
        recevoir(JSON.parse((evenement as MessageEvent<string>).data));
      } catch {
        // Une ligne illisible ne s'affiche pas.
      }
    });
    // AUCUNE GESTION D'ERREUR ICI, ET C'EST VOULU : `EventSource` se
    // reconnecte de lui-même, en renvoyant `Last-Event-ID`.
    return () => source.close();
  }, [actif, recevoir]);

  const courante = file[0] ?? null;

  // Effacement automatique, et Échap — seulement pour l'annonce montrée.
  useEffect(() => {
    if (!courante) return;
    const delai = setTimeout(fermer, DUREE_MS);
    const surTouche = (evenement: KeyboardEvent) => {
      if (evenement.key === "Escape" && !courante.enBandeau) fermer();
    };
    document.addEventListener("keydown", surTouche);
    return () => {
      clearTimeout(delai);
      document.removeEventListener("keydown", surTouche);
    };
  }, [courante, fermer]);

  if (!courante) return null;
  return courante.enBandeau ? (
    <Bandeau key={courante.id} annonce={courante} fermer={fermer} />
  ) : (
    <PleinEcran key={courante.id} annonce={courante} fermer={fermer} animation={animation} />
  );
}

function Details({ annonce }: { annonce: Annonce }) {
  const qui = annonce.porteur ?? annonce.parQui;
  const demarre = annonce.demarreLe ? ` le ${formaterDate(annonce.demarreLe)}` : "";
  return (
    <>
      {qui ? (
        <p className="text-sm text-texte">
          Ouvert par <span className="font-semibold">{qui}</span>
        </p>
      ) : null}
      <p className="text-sm text-texte-doux">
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
  return (
    // LE VOILE ENTIER FERME : « fermable d'un clic », n'importe où. Le lien
    // vers le compte, lui, s'ouvre sans être pris pour une simple fermeture.
    <div
      aria-live="polite"
      onClick={fermer}
      className="annonce-voile fixed inset-0 z-[100] flex items-center justify-center overflow-hidden bg-fond/80 px-4"
    >
      <div aria-hidden className="pointer-events-none absolute inset-0">
        {CONFETTIS.map((confetti, index) => (
          <span
            key={index}
            className={cn("annonce-confetti", confetti.teinte)}
            style={{ left: confetti.gauche, animationDelay: confetti.delai, animationDuration: confetti.duree }}
          />
        ))}
      </div>

      <div
        role="status"
        className="annonce-carte relative w-full max-w-md overflow-hidden rounded-2xl border border-marque/40 bg-surface-haute px-8 py-7 text-center shadow-2xl"
      >
        <button
          type="button"
          onClick={fermer}
          aria-label="Fermer l'annonce"
          className="absolute top-3 right-3 rounded p-1 text-texte-faible transition-colors hover:bg-survol hover:text-texte"
        >
          <X className="size-4" />
        </button>
        {animation ? (
          <MediaAnimation
            src={adresseAnimation(animation.id)}
            typeMime={animation.typeMime}
            className="mx-auto max-h-64 w-full rounded-xl object-contain"
          />
        ) : (
          <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-marque-doux text-marque-texte">
            <PartyPopper className="size-7" />
          </span>
        )}
        <p className="mt-3 text-sm font-semibold text-succes">Nouveau client !</p>
        <Link
          href={`/comptes/${annonce.compteId}`}
          onClick={(evenement) => {
            evenement.stopPropagation();
            fermer();
          }}
          className="mt-1 block text-titre font-bold break-words text-texte underline-offset-4 hover:underline"
        >
          {annonce.compteNom}
        </Link>
        <div className="mt-3 space-y-0.5">
          <Details annonce={annonce} />
        </div>
        <p className="mt-4 text-xs text-texte-faible">Un clic ou Échap pour fermer</p>
        <span
          aria-hidden
          className="annonce-duree absolute bottom-0 left-0 h-1 bg-succes"
          style={{ animationDuration: `${DUREE_MS}ms` }}
        />
      </div>
    </div>
  );
}

/** Pendant une saisie : un bandeau en haut, qui ne recouvre pas ce qu'on remplit. */
function Bandeau({ annonce, fermer }: { annonce: Annonce; fermer: () => void }) {
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-4 z-[100] flex justify-center px-4">
      <div
        role="status"
        className="annonce-bandeau pointer-events-auto flex w-full max-w-lg items-center gap-3 rounded-xl border border-marque/40 bg-surface-haute px-4 py-3 shadow-lg"
      >
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-marque-doux text-marque-texte">
          <PartyPopper className="size-4.5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm text-texte">
            <span className="font-semibold text-succes">Nouveau client : </span>
            <Link href={`/comptes/${annonce.compteId}`} className="font-bold underline-offset-2 hover:underline">
              {annonce.compteNom}
            </Link>
          </p>
          <Details annonce={annonce} />
        </div>
        <button
          type="button"
          onClick={fermer}
          aria-label="Fermer l'annonce"
          className="shrink-0 rounded p-1 text-texte-faible transition-colors hover:bg-survol hover:text-texte"
        >
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}
