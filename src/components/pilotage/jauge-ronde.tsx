/**
 * =============================================================================
 *  La jauge ronde d'un objectif (lot 10b)
 * =============================================================================
 *  Un anneau qui se remplit, la valeur au centre, une mini-courbe du cumul et
 *  le petit mot d'état. Composant d'affichage pur : tout ce qu'il montre a été
 *  calculé et jugé par les services (`tableau-de-bord.ts`, `rythme.ts`) — il
 *  ne compare rien lui-même.
 *
 *  LA COULEUR SUIT LE MOT, pas le pourcentage : « Dans les clous » à 40 % en
 *  début de mois est une bonne nouvelle, et doit en avoir la couleur.
 * =============================================================================
 */

import type { ReactNode } from "react";
import type { CodeMotDEtat, MotDEtat } from "@/lib/rythme";
import { cn } from "@/lib/utils";

const RAYON = 26;
const CIRCONFERENCE = 2 * Math.PI * RAYON;

const COULEUR_ANNEAU: Record<CodeMotDEtat | "AUCUN", string> = {
  ATTEINT: "stroke-atteint",
  EN_AVANCE: "stroke-equilibre",
  DANS_LES_CLOUS: "stroke-equilibre",
  A_RATTRAPER: "stroke-attention",
  NON_ATTEINT: "stroke-danger",
  AUCUN: "stroke-marque",
};

const COULEUR_MOT: Record<CodeMotDEtat | "AUCUN", string> = {
  ATTEINT: "text-atteint",
  EN_AVANCE: "text-equilibre",
  DANS_LES_CLOUS: "text-equilibre",
  A_RATTRAPER: "text-attention",
  NON_ATTEINT: "text-danger",
  AUCUN: "text-texte-doux",
};

/** La mini-courbe : le cumul, mis à l'échelle de la cible (ou du maximum atteint). */
function points(serie: readonly number[], cible: number | null): string {
  if (serie.length === 0) return "";
  const haut = Math.max(cible ?? 0, ...serie, 1);
  const pas = serie.length > 1 ? 120 / (serie.length - 1) : 0;
  return serie
    .map((valeur, i) => `${Math.round(i * pas * 10) / 10},${Math.round((24 - (valeur / haut) * 22) * 10) / 10}`)
    .join(" ");
}

export function JaugeRonde({
  libelle,
  valeur,
  sur,
  ratio,
  cible,
  serie,
  mot,
  details,
}: {
  libelle: string;
  /** Ce qui s'écrit au centre, déjà formaté. */
  valeur: string;
  /** « sur 36 », déjà formaté ; absent sans objectif. */
  sur: string | null;
  /** Réalisé ÷ cible, ou `null` sans cible (l'anneau reste vide). */
  ratio: number | null;
  cible: number | null;
  serie: readonly number[] | null;
  mot: MotDEtat | null;
  details?: ReactNode;
}) {
  const code = mot?.code ?? "AUCUN";
  const rempli = ratio === null ? 0 : Math.max(0, Math.min(1, ratio));
  const pourcentage = ratio === null ? null : Math.round(ratio * 100);

  return (
    <div
      className="flex min-w-0 flex-col gap-2 rounded-lg border border-bordure bg-surface-basse p-3"
      // Lot 12 : l'export de la page relit la jauge telle qu'elle est affichée.
      data-export-chiffre={libelle}
      data-export-valeur={valeur}
      data-export-precision={[sur, pourcentage === null ? null : `${pourcentage} % de l'objectif`].filter(Boolean).join(" · ")}
    >
      <span className="text-xs leading-tight font-semibold tracking-wider text-texte-doux uppercase">
        {libelle}
      </span>
      <div className="flex items-center gap-3">
        <svg
          role="img"
          aria-label={
            pourcentage === null
              ? `${libelle} : ${valeur}, sans objectif`
              : `${libelle} : ${valeur} ${sur ?? ""}, ${pourcentage} % de l'objectif`
          }
          width="64"
          height="64"
          viewBox="0 0 64 64"
          className="shrink-0"
        >
          <circle cx="32" cy="32" r={RAYON} fill="none" strokeWidth="7" className="stroke-piste" />
          <circle
            cx="32"
            cy="32"
            r={RAYON}
            fill="none"
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={`${Math.round(CIRCONFERENCE * rempli * 10) / 10} ${Math.round(CIRCONFERENCE * 10) / 10}`}
            transform="rotate(-90 32 32)"
            className={COULEUR_ANNEAU[code]}
          />
        </svg>
        <div className="flex min-w-0 flex-col">
          <span className="text-titre font-extrabold text-texte tabular-nums">{valeur}</span>
          {sur ? <span className="text-xs text-texte-doux tabular-nums">{sur}</span> : null}
        </div>
      </div>
      {serie && serie.length > 1 ? (
        <svg aria-hidden="true" width="100%" height="26" viewBox="0 0 120 26" preserveAspectRatio="none">
          <polyline
            points={points(serie, cible)}
            fill="none"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
            className={COULEUR_ANNEAU[code]}
          />
        </svg>
      ) : null}
      {mot ? <span className={cn("text-xs font-semibold", COULEUR_MOT[code])}>{mot.libelle}</span> : null}
      {details ? <div className="text-xs leading-snug text-texte-doux">{details}</div> : null}
    </div>
  );
}
