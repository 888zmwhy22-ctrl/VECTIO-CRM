"use client";

/**
 * =============================================================================
 *  Les célébrations, une par une, jusqu'au clic (décision de Louis du 08/12/2026)
 * =============================================================================
 *  R+ et célébrations d'un geste (RT, RH+) passent par UNE file, montée une
 *  fois dans `layout.tsx`. Le PREMIER R+ d'un client s'y montre en ouverture
 *  de compte (« Nouveau client », plein écran) ; le D+ ne célèbre plus rien
 *  (décision de Louis du 08/12/2026) :
 *
 *  - ELLES NE SE FERMENT PLUS TOUTES SEULES : un BM qui avait la tête tournée
 *    la voit en revenant. Un clic (croix ou n'importe où) ou Échap ferme. Les
 *    effets jouent à l'arrivée puis s'arrêtent ; la carte reste.
 *  - L'ORDRE D'ARRIVÉE : la suivante apparaît dès qu'on ferme, avec ses
 *    effets (chaque carte est remontée par sa clé). « 1 / 3 » dit la série.
 *  - PENDANT UNE SAISIE, LE BANDEAU : jugé au moment où la carte S'AFFICHE,
 *    pas à son arrivée. Échap ne le ferme pas — Échap appartient au champ —,
 *    et rien ne prend le focus (`aria-live="polite"`).
 *  - ONGLET CACHÉ OU ORDINATEUR EN VEILLE : la file attend, rien ne s'affiche
 *    tant que la page n'est pas visible (`teteAAfficher`). Ce qui est tombé
 *    pendant une coupure du flux est rejoué par le serveur (`/api/annonces`,
 *    curseur « t: »).
 *  - AUCUN MINUTEUR (règles 16 et 20) : rien ne se ferme ni ne se réveille ;
 *    seuls des événements de la fenêtre font avancer la file.
 *
 *  Les règles de la file sont pures et testées (`src/lib/file-celebrations.ts`) ;
 *  les trois cartes ne font qu'afficher.
 * =============================================================================
 */

import { useEffect, useState, useSyncExternalStore } from "react";
import { CarteOuverture } from "@/components/layout/annonce-ouverture";
import { CarteRPlus } from "@/components/layout/annonce-rplus";
import { CarteGeste } from "@/components/layout/celebration-geste";
import { saisieEnCours, useSonCelebration } from "@/components/layout/decor-marche";
import {
  EVENEMENT_CELEBRATION,
  PRESENTATION_CELEBRATION,
  type AnimationsActives,
  type Celebration,
  type SonsActifs,
} from "@/lib/animations";
import { EVENEMENT_ANNONCE_RPLUS, estUneAnnonceRPlus, ouvertureDuRPlus, type AnnonceRPlus } from "@/lib/annonce-rplus";
import {
  fermer as fermerTete,
  fileVide,
  position as positionDans,
  recevoir,
  teteAAfficher,
  type FileCelebrations,
} from "@/lib/file-celebrations";

type Element =
  | { genre: "rplus"; annonce: AnnonceRPlus }
  | { genre: "geste"; celebration: Celebration };

let compteurGestes = 0;

function abonnerVisibilite(rappel: () => void) {
  document.addEventListener("visibilitychange", rappel);
  return () => document.removeEventListener("visibilitychange", rappel);
}
const pageVisible = () => document.visibilityState === "visible";
const pageVisibleServeur = () => false;

export function Celebrations({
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
  const [etat, setEtat] = useState<FileCelebrations<Element>>(fileVide<Element>);
  const visible = useSyncExternalStore(abonnerVisibilite, pageVisible, pageVisibleServeur);

  // Ce qui est à l'écran : l'identifiant ET la forme choisie quand il s'est
  // affiché. Ajusté PENDANT le rendu (motif de React), jamais dans un effet.
  const [montree, setMontree] = useState<{ id: string; enBandeau: boolean } | null>(null);
  const tete = teteAAfficher(etat, visible, montree?.id ?? null);
  if ((tete?.id ?? null) !== (montree?.id ?? null)) {
    setMontree(tete ? { id: tete.id, enBandeau: saisieEnCours() } : null);
  }


  useEffect(() => {
    if (!actif) return;
    const rPlus = (evenement: Event) => {
      const recue = (evenement as CustomEvent<unknown>).detail;
      if (!estUneAnnonceRPlus(recue)) return;
      setEtat((actuel) => recevoir(actuel, `rplus:${recue.id}`, { genre: "rplus", annonce: recue }));
    };
    const geste = (evenement: Event) => {
      const recue = (evenement as CustomEvent<Celebration>).detail;
      // Le R+ a sa célébration à lui, diffusée à l'équipe ; sans média réglé, rien.
      if (!recue || recue.evenement === "R_PLUS" || !animations[recue.evenement]) return;
      compteurGestes += 1;
      const id = `geste:${compteurGestes}`;
      setEtat((actuel) => recevoir(actuel, id, { genre: "geste", celebration: recue }));
    };
    window.addEventListener(EVENEMENT_ANNONCE_RPLUS, rPlus);
    window.addEventListener(EVENEMENT_CELEBRATION, geste);
    return () => {
      window.removeEventListener(EVENEMENT_ANNONCE_RPLUS, rPlus);
      window.removeEventListener(EVENEMENT_CELEBRATION, geste);
    };
  }, [actif, animations]);

  const enBandeau = montree?.enBandeau ?? false;
  const afficheeId = tete?.id ?? null;
  // Ferme CELLE-CI seulement : le clic sur la croix remonte jusqu'au voile.
  const fermer = () => {
    if (afficheeId) setEtat((actuel) => fermerTete(actuel, afficheeId));
  };
  useEffect(() => {
    if (!afficheeId || enBandeau) return;
    const surTouche = (evenement: KeyboardEvent) => {
      if (evenement.key === "Escape") setEtat((actuel) => fermerTete(actuel, afficheeId));
    };
    document.addEventListener("keydown", surTouche);
    return () => document.removeEventListener("keydown", surTouche);
  }, [afficheeId, enBandeau]);

  const element = tete?.contenu;
  // Le PREMIER R+ d'un client se célèbre en ouverture de compte (décision de
  // Louis du 08/12/2026) : sa carte, son média et son son.
  const ouverture = element?.genre === "rplus" ? ouvertureDuRPlus(element.annonce) : null;
  const sonId = ouverture
    ? sons.OUVERTURE_COMPTE?.id
    : element?.genre === "rplus"
      ? sons.R_PLUS?.id
      : element?.genre === "geste"
        ? sons[element.celebration.evenement]?.id
        : undefined;
  useSonCelebration(sonId, sonActif, afficheeId);

  if (!tete || !element) return null;
  const position = positionDans(etat);

  if (ouverture) {
    return (
      <CarteOuverture
        key={tete.id}
        annonce={ouverture}
        enBandeau={enBandeau}
        fermer={fermer}
        animation={animations.OUVERTURE_COMPTE}
        position={position}
      />
    );
  }
  if (element.genre === "rplus") {
    return (
      <CarteRPlus
        key={tete.id}
        annonce={element.annonce}
        enBandeau={enBandeau}
        fermer={fermer}
        animation={animations.R_PLUS}
        position={position}
      />
    );
  }
  const animation = animations[element.celebration.evenement];
  if (!animation) return null;
  return (
    <CarteGeste
      key={tete.id}
      celebration={element.celebration}
      animation={animation}
      enCoin={PRESENTATION_CELEBRATION[element.celebration.evenement].enCoin || enBandeau}
      fermer={fermer}
      position={position}
    />
  );
}
