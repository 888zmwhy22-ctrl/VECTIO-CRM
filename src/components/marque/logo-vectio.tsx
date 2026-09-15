/**
 * =============================================================================
 *  Marque VECTIO
 * =============================================================================
 *  Reconstitution vectorielle de l'empreinte VECTIO : des arcs concentriques,
 *  pleins sur le haut et la droite, qui se fragmentent en capsules vers le bas
 *  à gauche — de plus en plus courtes à mesure qu'on s'éloigne du centre.
 *
 *  Le symbole prend la couleur du texte (`currentColor`), ce qui lui fait
 *  suivre automatiquement le thème actif : bleu pour MISTRAL, vert pour
 *  CONSULTING. Aucune couleur n'est écrite en dur ici.
 *
 *  ⚠️ Reconstitution fidèle à l'esprit de la charte, pas le fichier officiel.
 *  Quand vous aurez le SVG de votre graphiste, remplacez le contenu de <svg> :
 *  aucun autre fichier de l'application n'a besoin d'être touché.
 * =============================================================================
 */

import { cn } from "@/lib/utils";
import { infosEntite, type Entite } from "@/lib/entite";

/**
 * Les quatre anneaux de l'empreinte.
 *
 * Chacun est coupé en deux : un arc PLEIN qui couvre le haut et la droite
 * (de 160° à −80°, dans le sens horaire), et un arc POINTILLÉ qui referme le
 * bas à gauche. Les coordonnées sont pré-calculées sur un cercle de centre
 * (32, 31) — les recalculer à l'exécution n'apporterait rien.
 */
const ANNEAUX = [
  {
    plein: "M24.95 28.43 A7.5 7.5 0 1 1 33.30 38.39",
    fragmente: "M33.30 38.39 A7.5 7.5 0 0 1 24.95 28.43",
    tirets: "2.6 4.4",
  },
  {
    plein: "M19.31 26.38 A13.5 13.5 0 1 1 34.34 44.29",
    fragmente: "M34.34 44.29 A13.5 13.5 0 0 1 19.31 26.38",
    tirets: "4 5",
  },
  {
    plein: "M13.68 24.33 A19.5 19.5 0 1 1 35.39 50.20",
    fragmente: "M35.39 50.20 A19.5 19.5 0 0 1 13.68 24.33",
    tirets: "5.5 5.5",
  },
  {
    plein: "M8.04 22.28 A25.5 25.5 0 1 1 36.43 56.11",
    fragmente: "M36.43 56.11 A25.5 25.5 0 0 1 8.04 22.28",
    tirets: "7 6",
  },
] as const;

/** Le symbole seul (empreinte), sans le mot « VECTIO ». */
export function MarqueVectio({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={cn("size-8", className)}
    >
      <g
        stroke="currentColor"
        strokeWidth="4.2"
        strokeLinecap="round"
        fill="none"
      >
        {ANNEAUX.map((anneau, index) => (
          <g key={index}>
            <path d={anneau.plein} />
            <path d={anneau.fragmente} strokeDasharray={anneau.tirets} />
          </g>
        ))}

        {/* Le crochet central, cœur de l'empreinte. */}
        <path d="M28.6 33.4 A3.6 3.6 0 0 1 34.8 30.4" strokeWidth="3.8" />
      </g>
    </svg>
  );
}

/**
 * Le symbole accompagné du mot-symbole et de la baseline de l'entité
 * (« MISTRAL » ou « CONSULTING »).
 */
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
      <MarqueVectio className="size-9 text-marque" />
      <span className="flex flex-col leading-none">
        <span className="text-[17px] font-bold tracking-[0.26em] text-texte">
          {infos.nom}
        </span>
        {avecBaseline ? (
          <span className="mt-1.5 text-[9px] font-bold tracking-[0.28em] text-marque-300">
            {infos.baseline}
          </span>
        ) : null}
      </span>
    </span>
  );
}
