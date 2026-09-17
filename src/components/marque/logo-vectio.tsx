/**
 * =============================================================================
 *  Marque VECTIO
 * =============================================================================
 *  L'empreinte est faite d'anneaux concentriques, pleins sur la moitié
 *  haute-droite, qui se fragmentent vers la basse-gauche en capsules de plus en
 *  plus courtes jusqu'à finir en points. La tangente d'un cercle vers 225° étant
 *  orientée à 45°, ces fragments se lisent comme les traits diagonaux
 *  caractéristiques du logo.
 *
 *  Les tracés ci-dessous sont CALCULÉS, pas dessinés à la main : c'est ce qui
 *  garantit des anneaux réguliers et une fragmentation progressive. Le script
 *  qui les produit vit dans l'historique de cette session ; pour les régénérer,
 *  il suffit de reprendre les constantes en tête de ce commentaire.
 *
 *  Le symbole se colore avec le dégradé de la marque active : bleu pour
 *  MISTRAL, vert pour CONSULTING. Aucune couleur n'est écrite en dur.
 *
 *  ⚠️ Reconstitution. Si vous disposez du SVG officiel, déposez-le dans
 *  `public/` : remplacer le contenu de <svg> suffira, aucun autre fichier de
 *  l'application n'a besoin d'être touché.
 * =============================================================================
 */

import { useId } from "react";
import { cn } from "@/lib/utils";
import { infosEntite, type Entite } from "@/lib/entite";

/** Anneaux pleins : la moitié haute-droite de l'empreinte. */
const ARCS_PLEINS = [
  "M50.34 48.30A13 13 0 1 1 68.70 66.66",
  "M41.79 40.61A24.5 24.5 0 1 1 76.39 75.21",
  "M33.25 32.91A36 36 0 1 1 84.09 83.75",
  "M24.70 25.22A47.5 47.5 0 1 1 91.78 92.30",
];

/** Fragments : la moitié basse-gauche, qui se délite en diagonale. */
const ARCS_FRAGMENTES = [
  "M68.70 66.66A13 13 0 0 1 57.12 69.68",
  "M52.94 67.91A13 13 0 0 1 47.98 61.96",
  "M47.28 54.33A13 13 0 0 1 48.52 50.90",
  "M76.39 75.21A24.5 24.5 0 0 1 65.48 80.88",
  "M60.96 81.48A24.5 24.5 0 0 1 51.16 79.85",
  "M45.67 76.87A24.5 24.5 0 0 1 40.23 71.47",
  "M36.67 64.47A24.5 24.5 0 0 1 35.59 59.12",
  "M36.59 49.77A24.5 24.5 0 0 1 37.79 46.66",
  "M84.09 83.75A36 36 0 0 1 73.61 90.33",
  "M69.29 91.78A36 36 0 0 1 58.61 92.97",
  "M52.93 92.30A36 36 0 0 1 44.26 89.37",
  "M38.42 85.82A36 36 0 0 1 32.84 80.63",
  "M28.33 74.12A36 36 0 0 1 25.89 68.52",
  "M24.10 59.72A36 36 0 0 1 24.05 55.07",
  "M25.97 45.26A36 36 0 0 1 27.16 42.26",
  "M91.78 92.30A47.5 47.5 0 0 1 81.56 99.32",
  "M77.41 101.19A47.5 47.5 0 0 1 66.62 104.04",
  "M61.20 104.48A47.5 47.5 0 0 1 51.29 103.69",
  "M45.19 102.13A47.5 47.5 0 0 1 37.16 98.65",
  "M31.18 94.76A47.5 47.5 0 0 1 25.54 89.69",
  "M20.57 83.48A47.5 47.5 0 0 1 17.34 77.90",
  "M14.23 69.71A47.5 47.5 0 0 1 13.10 64.51",
  "M12.54 54.98A47.5 47.5 0 0 1 12.91 50.76",
  "M15.36 40.76A47.5 47.5 0 0 1 16.54 37.82",
  "M22.15 28.30A47.5 47.5 0 0 1 23.47 26.64",
];

/**
 * Le symbole seul. Le dégradé va du bas-gauche (teinte claire, là où
 * l'empreinte se délite) vers le haut-droite (teinte pleine), comme sur le
 * logo d'origine.
 */
export function MarqueVectio({ className }: { className?: string }) {
  // Un identifiant unique par instance : deux logos sur la même page ne doivent
  // pas se disputer le même dégradé.
  const idDegrade = useId();

  return (
    <svg viewBox="0 0 120 120" fill="none" aria-hidden="true" className={cn("size-9", className)}>
      <defs>
        <linearGradient id={idDegrade} x1="18%" y1="88%" x2="82%" y2="12%">
          <stop offset="0%" stopColor="var(--color-marque-400)" />
          <stop offset="55%" stopColor="var(--color-marque)" />
          <stop offset="100%" stopColor="var(--color-marque-600)" />
        </linearGradient>
      </defs>

      <g
        stroke={`url(#${idDegrade})`}
        strokeWidth="6"
        strokeLinecap="round"
        fill="none"
      >
        {ARCS_PLEINS.map((d) => (
          <path key={d} d={d} />
        ))}
        {ARCS_FRAGMENTES.map((d) => (
          <path key={d} d={d} />
        ))}

        {/* Le crochet central, cœur de l'empreinte. */}
        <path d="M50 66A10 10 0 0 1 69.5 62" strokeWidth="5.6" />
      </g>
    </svg>
  );
}

/**
 * Le mot-symbole « VECTIO », dessiné en tracés.
 *
 * Deux détails font la marque et justifient de ne pas se contenter d'une
 * police : le E est formé de trois barres sans jambage, et le V porte une
 * encoche dans son bras gauche.
 */
function MotSymbole({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 664 100" aria-label="VECTIO" role="img" className={className}>
      <g fill="currentColor">
        {/* V — l'encoche est le second sous-tracé, évidé par la règle evenodd. */}
        <path
          fillRule="evenodd"
          d="M0 0h26l24 66 24-66h26L60 100H40L0 0Zm9.5 7 12 0 8.5 23-20.5-23Z"
        />
        {/* E — trois barres, sans jambage vertical. */}
        <rect x="134" y="0" width="85" height="21" />
        <rect x="134" y="39.5" width="85" height="21" />
        <rect x="134" y="79" width="85" height="21" />
        {/* C — anneau ouvert sur la droite. */}
        <path d="M349 14.5A50 50 0 1 0 349 85.5l-11-17.5a30 30 0 1 1 0-36.5l11-17Z" />
        {/* T */}
        <path d="M385 0h92v21h-35.5v79h-21V21H385V0Z" />
        {/* I */}
        <rect x="511" y="0" width="21" height="100" />
        {/* O — anneau plein. */}
        <path
          fillRule="evenodd"
          d="M614 0a50 50 0 1 1 0 100 50 50 0 0 1 0-100Zm0 21a29 29 0 1 0 0 58 29 29 0 0 0 0-58Z"
        />
      </g>
    </svg>
  );
}

/** Le symbole, le mot-symbole et la baseline de l'entité active. */
export function LogoVectio({
  entite,
  className,
  avecBaseline = true,
}: {
  entite: Entite;
  className?: string;
  avecBaseline?: boolean;
}) {
  const infos = infosEntite(entite);

  return (
    <span className={cn("inline-flex items-center gap-3", className)}>
      <MarqueVectio className="size-10 shrink-0" />
      <span className="flex min-w-0 flex-col">
        <MotSymbole className="h-[15px] w-auto text-texte" />
        {avecBaseline ? (
          <span className="mt-1.5 text-[9px] leading-none font-bold tracking-[0.3em] text-marque-300">
            {infos.baseline}
          </span>
        ) : null}
      </span>
    </span>
  );
}
