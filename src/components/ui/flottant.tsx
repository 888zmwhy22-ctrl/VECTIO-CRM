"use client";

/**
 * =============================================================================
 *  Le panneau flottant partagé (règle 28)
 * =============================================================================
 *  TOUT CE QUI S'OUVRE PAR-DESSUS LE CONTENU PASSE ICI : la liste à choix, le
 *  menu « Mon profil », le panneau « Attribuer », la bulle d'actions.
 *
 *  POURQUOI UN PORTAIL. Un panneau en `absolute` vit dans son conteneur, et
 *  il en hérite les ciseaux : l'en-tête de page porte `overflow-hidden` pour
 *  son motif de fond, les cartes et les tableaux aussi, et le panneau y était
 *  rogné sans la moindre erreur — une liste de filtres s'ouvrait à moitié.
 *  Retirer `overflow-hidden` du conteneur abîmerait ce qu'il protège ; c'est
 *  donc le panneau qui sort, rendu dans `<body>` et positionné en `fixed`
 *  d'après le bouton qui l'ouvre.
 *
 *  LE PLACEMENT :
 *    · au-dessous du bouton s'il y a la place, au-dessus sinon — le côté est
 *      choisi à l'ouverture et ne change plus, pour que le panneau ne saute
 *      pas d'un bord à l'autre quand une recherche le raccourcit ;
 *    · au moins aussi large que le bouton, jamais hors de l'écran ;
 *    · une hauteur maximale égale à la place disponible : au-delà, le
 *      contenu défile À L'INTÉRIEUR ;
 *    · recalculé à chaque défilement (de n'importe quel conteneur) et à
 *      chaque redimensionnement — sur un événement, jamais sur un minuteur
 *      (règle 20) ;
 *    · au-dessus de tout, bulle d'actions et barre haute comprises.
 *
 *  LES PANNEAUX S'EMPILENT. Une liste à choix s'ouvre DANS le menu « Mon
 *  profil » ou dans le panneau « Attribuer » ; une fois chacun dans son
 *  portail, un clic dans la liste n'est plus, pour le DOM, un clic dans le
 *  menu. La pile ci-dessous le dit : un clic dans un panneau ouvert APRÈS le
 *  sien compte comme un clic dedans, et Échap ne ferme que le panneau du
 *  dessus.
 * =============================================================================
 */

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type HTMLAttributes,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

/** Écart entre le bouton et le panneau, et marge gardée au bord de l'écran. */
const ECART = 4;
const MARGE = 8;

/** Les panneaux ouverts, du plus ancien au plus récent. */
const pile: string[] = [];

/** Vrai si ce panneau est celui du dessus — le seul qu'Échap ferme. */
export function estAuDessus(id: string): boolean {
  return pile[pile.length - 1] === id;
}

type Position = {
  top?: number;
  bottom?: number;
  left: number;
  minWidth: number;
  maxHeight: number;
};

export type ProprietesFlottant = Omit<HTMLAttributes<HTMLDivElement>, "children" | "style"> & {
  /**
   * Ce qui ouvre le panneau, et à quoi il s'accroche. Un clic DANS cette zone
   * n'est pas un clic « ailleurs » : c'est le bouton qui décide d'ouvrir ou
   * de fermer.
   */
  ancre: RefObject<HTMLElement | null>;
  children: ReactNode;
  /** Aligner le bord gauche (« debut ») ou le bord droit (« fin ») sur le bouton. */
  alignement?: "debut" | "fin";
  /** Côté préféré : au-dessous (défaut) ou au-dessus (la bulle, en bas d'écran). */
  cotePrefere?: "bas" | "haut";
  /** Hauteur maximale voulue, en pixels ; la place disponible l'emporte si elle est moindre. */
  hauteurMax?: number;
  /** Le panneau prend au moins la largeur du bouton (vrai par défaut). */
  largeurDuBouton?: boolean;
  /** Clic ailleurs, ou Échap si `fermerAEchap` : le parent ferme. */
  surFermeture?: () => void;
  /** Échap ferme (vrai par défaut). Faux quand le contenu gère déjà la touche. */
  fermerAEchap?: boolean;
};

// `useLayoutEffect` avertit au rendu serveur ; le panneau n'y est jamais
// ouvert, mais l'avertissement tomberait quand même à l'import.
const useEffetAvantAffichage = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * Le panneau. À ne rendre QUE lorsqu'il est ouvert : `{ouvert ? <Flottant …/> : null}`.
 */
export function Flottant({
  ancre,
  children,
  alignement = "debut",
  cotePrefere = "bas",
  hauteurMax,
  largeurDuBouton = true,
  surFermeture,
  fermerAEchap = true,
  className,
  ...reste
}: ProprietesFlottant) {
  const id = useId();
  const panneau = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<Position | null>(null);
  const cote = useRef<"bas" | "haut" | null>(null);

  // --- La pile ---------------------------------------------------------------
  useEffect(() => {
    pile.push(id);
    return () => {
      const rang = pile.indexOf(id);
      if (rang >= 0) pile.splice(rang, 1);
    };
  }, [id]);

  // --- Le placement ----------------------------------------------------------
  useEffetAvantAffichage(() => {
    function placer() {
      const bouton = ancre.current?.getBoundingClientRect();
      const element = panneau.current;
      if (!bouton || !element) return;
      const hauteurEcran = window.innerHeight;
      const largeurEcran = window.innerWidth;
      const dessous = hauteurEcran - bouton.bottom - ECART - MARGE;
      const dessus = bouton.top - ECART - MARGE;

      // Le côté se décide une fois, sur la hauteur NATURELLE du contenu.
      if (!cote.current) {
        const naturelle = Math.min(element.scrollHeight, hauteurMax ?? Number.POSITIVE_INFINITY);
        cote.current =
          cotePrefere === "bas"
            ? naturelle <= dessous || dessous >= dessus
              ? "bas"
              : "haut"
            : naturelle <= dessus || dessus >= dessous
              ? "haut"
              : "bas";
      }
      const place = Math.max(0, cote.current === "bas" ? dessous : dessus);
      const maxHeight = hauteurMax ? Math.min(hauteurMax, place) : place;

      const minWidth = largeurDuBouton ? bouton.width : 0;
      const largeur = Math.max(element.offsetWidth, minWidth);
      let left = alignement === "fin" ? bouton.right - largeur : bouton.left;
      left = Math.min(left, largeurEcran - MARGE - largeur);
      left = Math.max(MARGE, left);

      setPosition({
        left,
        minWidth,
        maxHeight,
        ...(cote.current === "bas"
          ? { top: bouton.bottom + ECART }
          : { bottom: hauteurEcran - bouton.top + ECART }),
      });
    }

    placer();
    // Un défilement ne remonte pas ; on l'écoute donc en phase de CAPTURE,
    // pour l'attraper quel que soit le conteneur qui défile (la zone
    // principale du gabarit, une carte, un tableau).
    document.addEventListener("scroll", placer, true);
    window.addEventListener("resize", placer);
    return () => {
      document.removeEventListener("scroll", placer, true);
      window.removeEventListener("resize", placer);
    };
  }, [ancre, alignement, cotePrefere, hauteurMax, largeurDuBouton]);

  // --- Fermer : clic ailleurs, Échap -----------------------------------------
  const fermeture = useRef(surFermeture);
  useEffect(() => {
    fermeture.current = surFermeture;
  });
  useEffect(() => {
    function surClic(evenement: PointerEvent) {
      const cible = evenement.target as Element | null;
      if (!cible) return;
      if (ancre.current?.contains(cible) || panneau.current?.contains(cible)) return;
      // Un clic dans un panneau ouvert après celui-ci (une liste ouverte DANS
      // ce menu) reste un clic dedans.
      const autre = cible.closest?.("[data-flottant]")?.getAttribute("data-flottant");
      if (autre && pile.indexOf(autre) > pile.indexOf(id)) return;
      fermeture.current?.();
    }
    function surTouche(evenement: KeyboardEvent) {
      if (fermerAEchap && evenement.key === "Escape" && estAuDessus(id)) fermeture.current?.();
    }
    document.addEventListener("pointerdown", surClic);
    document.addEventListener("keydown", surTouche);
    return () => {
      document.removeEventListener("pointerdown", surClic);
      document.removeEventListener("keydown", surTouche);
    };
  }, [ancre, id, fermerAEchap]);

  if (typeof document === "undefined") return null;

  const style: CSSProperties = position
    ? {
        position: "fixed",
        top: position.top,
        bottom: position.bottom,
        left: position.left,
        minWidth: position.minWidth || undefined,
        maxHeight: position.maxHeight,
      }
    : // Avant la première mesure : transparent, mais mesurable ET FOCALISABLE.
      // Pas `visibility: hidden` : un élément invisible refuse le focus, et le
      // champ de recherche d'une liste ou de la bulle, focalisé à
      // l'ouverture, ne le recevait pas (vu à l'écran, 13/11/2026).
      { position: "fixed", top: 0, left: 0, opacity: 0, pointerEvents: "none" };

  return createPortal(
    <div
      ref={panneau}
      data-flottant={id}
      style={style}
      // `z-[100]` : au-dessus de la barre haute (30), de la bulle et du
      // repère de base (40), de l'annonce d'ouverture (50).
      className={cn("z-[100] flex flex-col", className)}
      {...reste}
    >
      {children}
    </div>,
    document.body,
  );
}
