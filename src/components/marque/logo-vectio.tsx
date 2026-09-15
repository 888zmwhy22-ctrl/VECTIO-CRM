/**
 * =============================================================================
 *  Marque VECTIO
 * =============================================================================
 *  Interprétation vectorielle du logo : un motif d'empreinte formé d'arcs
 *  concentriques, dont les inférieurs se fragmentent en pointillés.
 *
 *  ⚠️ Il s'agit d'une reconstitution fidèle à l'esprit de la charte, pas du
 *  fichier officiel. Quand vous aurez le SVG de votre graphiste, il suffira de
 *  remplacer le contenu de <svg> ci-dessous : aucun autre fichier n'y touche.
 * =============================================================================
 */

import { cn } from "@/lib/utils";

/** Le symbole seul (empreinte), sans le mot « VECTIO ». */
export function MarqueVectio({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      className={cn("size-8", className)}
    >
      <g
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        fill="none"
      >
        {/* Arcs pleins : le cœur de l'empreinte */}
        <path d="M24 6c9.94 0 18 8.06 18 18" />
        <path d="M24 12c6.63 0 12 5.37 12 12" />
        <path d="M24 18c3.31 0 6 2.69 6 6" />

        {/* Arcs symétriques à gauche */}
        <path d="M6 24c0-9.94 8.06-18 18-18" opacity="0.85" />
        <path d="M12 24c0-6.63 5.37-12 12-12" opacity="0.85" />
        <path d="M18 24c0-3.31 2.69-6 6-6" opacity="0.85" />

        {/* Partie basse fragmentée : la signature graphique du logo */}
        <path d="M42 24a18 18 0 0 1-5.27 12.73" strokeDasharray="3 5.5" />
        <path d="M36 24a12 12 0 0 1-3.51 8.49" strokeDasharray="3 5" />
        <path d="M11.27 36.73A18 18 0 0 1 6 24" strokeDasharray="3 5.5" />
        <path d="M15.51 32.49A12 12 0 0 1 12 24" strokeDasharray="3 5" />
        <path d="M30 24a6 6 0 0 1-1.76 4.24" strokeDasharray="2.5 4" />
        <path d="M19.76 28.24A6 6 0 0 1 18 24" strokeDasharray="2.5 4" />
      </g>
    </svg>
  );
}

/** Le symbole accompagné du mot-symbole, en capitales très espacées. */
export function LogoVectio({
  className,
  baseline,
}: {
  className?: string;
  /** Petit texte sous le nom, ex. « CRM ». */
  baseline?: string;
}) {
  return (
    <span className={cn("inline-flex items-center gap-3", className)}>
      <MarqueVectio className="size-8 text-bleu" />
      <span className="flex flex-col leading-none">
        <span className="text-[17px] font-bold tracking-[0.26em] text-texte">
          VECTIO
        </span>
        {baseline ? (
          <span className="mt-1 text-[9px] font-bold tracking-[0.3em] text-texte-faible">
            {baseline}
          </span>
        ) : null}
      </span>
    </span>
  );
}
