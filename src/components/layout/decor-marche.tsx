"use client";

/**
 * =============================================================================
 *  Le décor « salle de marché » (lot K, décision de Louis du 08/12/2026)
 * =============================================================================
 *  Les pièces communes au R+ et à l'ouverture de compte : pluie de billets en
 *  euros, pièces d'or qui rebondissent, confettis dorés, feux d'artifice, le
 *  tampon « R+ ! », un compteur qui défile, un nom qui s'écrit lettre par
 *  lettre, et le son.
 *
 *  - AUCUNE IMAGE, AUCUNE BIBLIOTHÈQUE : billets et pièces sont dessinés en
 *    CSS (`globals.css`), les feux d'artifice dans un petit canvas. Seules
 *    `transform` et `opacity` bougent : fluide sur un portable de bureau.
 *  - AUCUNE COULEUR ÉCRITE ICI (règle 1) : le canvas lit celles de la charte
 *    (`--color-or`…) par un élément témoin, une fois résolues.
 *  - « RÉDUIRE LES ANIMATIONS » : la pluie, les feux et le tremblement
 *    disparaissent en CSS (`marche-pluie`, `marche-feux`) ; le canvas ne
 *    démarre même pas, et le compteur affiche directement son nombre.
 *  - RIEN QUI SE RÉVEILLE (règles 16 et 20) : `requestAnimationFrame` le
 *    temps des effets, arrêté quand ils ont joué ou quand la carte se ferme.
 *  - LES EFFETS JOUENT À L'ARRIVÉE PUIS S'ARRÊTENT (décision de Louis du
 *    08/12/2026) : chaque animation CSS a un nombre de tours fini, les feux
 *    s'éteignent ; la carte, elle, reste jusqu'au clic.
 * =============================================================================
 */

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { adresseSon } from "@/lib/animations";
import { cn } from "@/lib/utils";

/** « Réduire les animations », du système ou de Mon profil. */
export function animationsReduites(): boolean {
  if (typeof window === "undefined") return true;
  return (
    document.documentElement.dataset.animations === "reduites" ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Quelqu'un est-il en train de taper ? Alors on ne lui couvre pas l'écran :
 * la célébration se pose en bandeau doré, en haut (règle 30).
 */
export function saisieEnCours(): boolean {
  const actif = document.activeElement;
  if (!(actif instanceof HTMLElement)) return false;
  if (actif.isContentEditable || actif instanceof HTMLTextAreaElement) return true;
  if (!(actif instanceof HTMLInputElement)) return false;
  return !["button", "submit", "reset", "checkbox", "radio", "file", "hidden"].includes(actif.type);
}

/** Un tirage stable : des positions qui ne changent pas à chaque rendu. */
function tirage(nombre: number, graine: number) {
  let etat = graine;
  const hasard = () => {
    // Générateur congruentiel : le même nombre donne toujours la même pluie.
    etat = (etat * 1103515245 + 12345) % 2147483648;
    return etat / 2147483648;
  };
  return Array.from({ length: nombre }, () => ({
    gauche: hasard() * 100,
    delai: hasard(),
    duree: hasard(),
    rotation: hasard(),
    derive: hasard(),
  }));
}

const BILLETS_DENSES = tirage(70, 7);
const BILLETS = tirage(34, 11);
const PIECES = tirage(26, 23);
const CONFETTIS = tirage(80, 31);

/** La pluie de billets en euros. `dense` : celle de l'ouverture de compte. */
export function PluieBillets({ dense = false, dureeS }: { dense?: boolean; dureeS: number }) {
  const billets = dense ? BILLETS_DENSES : BILLETS;
  return (
    <div aria-hidden className="marche-pluie pointer-events-none absolute inset-0 overflow-hidden">
      {billets.map((b, index) => (
        <span
          key={index}
          className="marche-billet text-sm"
          style={
            {
              left: `${b.gauche * 96}%`,
              animationDelay: `${(b.delai * (dureeS * 0.55)).toFixed(2)}s`,
              animationDuration: `${(2.2 + b.duree * 1.8).toFixed(2)}s`,
              "--rotation-depart": `${Math.round(b.rotation * 90 - 45)}deg`,
              "--rotation-fin": `${Math.round(b.rotation * 720 - 360)}deg`,
              "--derive": `${Math.round(b.derive * 160 - 80)}px`,
            } as CSSProperties
          }
        >
          €
        </span>
      ))}
    </div>
  );
}

/** Les pièces d'or qui tombent et rebondissent sur le bas de l'écran. */
export function PiecesOr({ nombre = PIECES.length, dureeS }: { nombre?: number; dureeS: number }) {
  return (
    <div aria-hidden className="marche-pluie pointer-events-none absolute inset-0 overflow-hidden">
      {PIECES.slice(0, nombre).map((p, index) => (
        <span
          key={index}
          className="marche-piece"
          style={
            {
              left: `${4 + p.gauche * 90}%`,
              animationDelay: `${(0.3 + p.delai * (dureeS * 0.5)).toFixed(2)}s`,
              animationDuration: `${(1.9 + p.duree * 0.9).toFixed(2)}s`,
              "--derive": `${Math.round(p.derive * 120 - 60)}px`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}

const TEINTES_CONFETTIS = ["bg-or", "bg-or-clair", "bg-or-fonce", "bg-sur-nuit"];

/** Les confettis dorés de l'ouverture de compte. */
export function ConfettisDores({ dureeS }: { dureeS: number }) {
  return (
    <div aria-hidden className="marche-pluie pointer-events-none absolute inset-0 overflow-hidden">
      {CONFETTIS.map((c, index) => (
        <span
          key={index}
          className={cn("marche-confetti", TEINTES_CONFETTIS[index % TEINTES_CONFETTIS.length])}
          style={
            {
              left: `${c.gauche * 100}%`,
              animationDelay: `${(c.delai * (dureeS * 0.6)).toFixed(2)}s`,
              animationDuration: `${(2.4 + c.duree * 2).toFixed(2)}s`,
              "--rotation-fin": `${Math.round(c.rotation * 900 - 450)}deg`,
              "--derive": `${Math.round(c.derive * 200 - 100)}px`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}

/** Lit une couleur de la charte, résolue par le navigateur, pour le canvas. */
function couleursDeLaCharte(): string[] {
  const temoin = document.createElement("span");
  temoin.style.display = "none";
  document.body.appendChild(temoin);
  const couleurs = ["--color-or", "--color-or-clair", "--color-sur-nuit", "--color-billet"].map((jeton) => {
    temoin.style.color = `var(${jeton})`;
    return getComputedStyle(temoin).color;
  });
  temoin.remove();
  return couleurs;
}

type Etincelle = { x: number; y: number; vx: number; vy: number; vie: number; couleur: string };

/**
 * Les feux d'artifice derrière la carte de l'ouverture : quelques bouquets
 * qui éclatent, retombent et s'éteignent, le temps de la célébration.
 */
export function FeuxArtifice({ dureeMs }: { dureeMs: number }) {
  const toile = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = toile.current;
    if (!canvas || animationsReduites()) return;
    const contexte = canvas.getContext("2d");
    if (!contexte) return;
    const couleurs = couleursDeLaCharte();
    const echelle = Math.min(window.devicePixelRatio || 1, 2);
    const ajuster = () => {
      canvas.width = canvas.clientWidth * echelle;
      canvas.height = canvas.clientHeight * echelle;
    };
    ajuster();

    let etincelles: Etincelle[] = [];
    const debut = performance.now();
    // Un bouquet toutes les 450 ms pendant les deux tiers de la célébration.
    const bouquets = Math.floor((dureeMs * 0.66) / 450);
    let tires = 0;
    let image = 0;

    const tirer = () => {
      const x = canvas.width * (0.15 + Math.random() * 0.7);
      const y = canvas.height * (0.12 + Math.random() * 0.35);
      const couleur = couleurs[tires % couleurs.length];
      for (let i = 0; i < 46; i += 1) {
        const angle = (Math.PI * 2 * i) / 46;
        const vitesse = (2.2 + Math.random() * 2.6) * echelle;
        etincelles.push({ x, y, vx: Math.cos(angle) * vitesse, vy: Math.sin(angle) * vitesse, vie: 1, couleur });
      }
      tires += 1;
    };

    const peindre = (instant: number) => {
      const ecoule = instant - debut;
      while (tires < bouquets && ecoule >= tires * 450) tirer();
      contexte.clearRect(0, 0, canvas.width, canvas.height);
      etincelles = etincelles.filter((e) => e.vie > 0);
      for (const e of etincelles) {
        e.x += e.vx;
        e.y += e.vy;
        e.vy += 0.045 * echelle; // la pesanteur
        e.vx *= 0.985;
        e.vie -= 0.013;
        contexte.globalAlpha = Math.max(0, e.vie);
        contexte.fillStyle = e.couleur;
        contexte.beginPath();
        contexte.arc(e.x, e.y, 2.1 * echelle, 0, Math.PI * 2);
        contexte.fill();
      }
      // Les effets jouent à l'arrivée, PUIS S'ARRÊTENT : le ciel se vide,
      // la carte reste.
      if (ecoule < dureeMs || etincelles.length > 0) image = requestAnimationFrame(peindre);
      else contexte.clearRect(0, 0, canvas.width, canvas.height);
    };
    image = requestAnimationFrame(peindre);
    window.addEventListener("resize", ajuster);
    return () => {
      cancelAnimationFrame(image);
      window.removeEventListener("resize", ajuster);
    };
  }, [dureeMs]);

  return <canvas ref={toile} aria-hidden className="marche-feux pointer-events-none absolute inset-0 size-full" />;
}

/** Un nombre qui défile de 0 jusqu'à lui (1,2 s), ou s'affiche tout de suite en version sobre. */
export function Compteur({ jusqua, delaiMs = 700 }: { jusqua: number; delaiMs?: number }) {
  const [valeur, setValeur] = useState(0);
  useEffect(() => {
    // Version sobre : la valeur finale dès la première image, sans défilement.
    const sobre = animationsReduites();
    let image = 0;
    const debut = performance.now() + delaiMs;
    const avancer = (instant: number) => {
      const part = sobre ? 1 : Math.min(1, Math.max(0, (instant - debut) / 1200));
      // Ralentit à la fin, comme un tableau d'affichage qui se pose.
      setValeur(Math.round(jusqua * (1 - Math.pow(1 - part, 3))));
      if (part < 1) image = requestAnimationFrame(avancer);
    };
    image = requestAnimationFrame(avancer);
    return () => cancelAnimationFrame(image);
  }, [jusqua, delaiMs]);
  return <span className="tabular-nums">{valeur}</span>;
}

/** Un nom qui s'écrit lettre par lettre, après `delaiMs`. */
export function LettreParLettre({ texte, delaiMs = 0, pasMs = 55 }: { texte: string; delaiMs?: number; pasMs?: number }) {
  return (
    <span aria-label={texte}>
      {Array.from(texte).map((lettre, index) => (
        <span key={index} aria-hidden className="marche-lettre" style={{ animationDelay: `${delaiMs + index * pasMs}ms` }}>
          {lettre}
        </span>
      ))}
    </span>
  );
}

/**
 * Le son de l'événement, s'il y en a un ET si la personne l'a allumé dans
 * « Mon profil » (coupé par défaut). Un navigateur peut refuser de jouer sans
 * geste de l'utilisateur : on se tait alors, sans message.
 */
export function useSonCelebration(sonId: string | undefined, sonActif: boolean, cle: string | null) {
  useEffect(() => {
    if (!cle || !sonId || !sonActif) return;
    const audio = new Audio(adresseSon(sonId));
    void audio.play().catch(() => undefined);
    return () => audio.pause();
  }, [cle, sonId, sonActif]);
}

/** « 1 / 3 » : la place de cette célébration dans la série qui attend (décision de Louis du 08/12/2026). */
export function RangFile({ position, className }: { position: { rang: number; total: number } | null; className?: string }) {
  if (!position) return null;
  return (
    <span
      data-rang-celebration={`${position.rang}/${position.total}`}
      aria-label={`Célébration ${position.rang} sur ${position.total}`}
      className={cn("rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums", className)}
    >
      {position.rang} / {position.total}
    </span>
  );
}
