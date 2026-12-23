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
 *
 *  L'HABILLAGE DU 23/12/2026 (décision de Louis), toujours sans rien calculer :
 *  - sans objectif, un anneau en POINTILLÉS, vide, et « pas d'objectif » ;
 *  - dépassé, l'anneau vert plein, un halo doré FIXE (`halo-dore`) et le
 *    badge « +X » en haut à droite ;
 *  - un petit badge de conversion ▲ / ▼ « Y % » en haut à droite, l'étape
 *    d'avant en info-bulle et en nom accessible ;
 *  - une fine barre prospects / clients en bas, quand l'appelant la donne.
 * =============================================================================
 */

import type { ReactNode } from "react";
import type { CodeMotDEtat, MotDEtat } from "@/lib/rythme";
import type { TonConversion } from "@/lib/taux-transformation";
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

const CLASSE_CONVERSION: Record<TonConversion, string> = {
  ENTREE: "border-bordure text-texte-doux",
  NEUTRE: "border-bordure text-texte-doux",
  BON: "border-equilibre text-equilibre",
  FAIBLE: "border-danger text-danger",
};
const FLECHE_CONVERSION: Record<TonConversion, string> = { ENTREE: "", NEUTRE: "", BON: "▲ ", FAIBLE: "▼ " };

export type ConversionJauge = {
  /** En % arrondi, ou `null` si l'étape d'avant est vide. */
  taux: number | null;
  ton: TonConversion;
  /** L'étape d'avant, nommée en info-bulle seulement ; `null` pour l'entrée. */
  depuis: string | null;
  /** Le taux que supposent les objectifs, pour l'info-bulle. */
  tauxCible: number | null;
};

export function JaugeRonde({
  libelle,
  valeur,
  sur,
  ratio,
  cible,
  serie,
  mot,
  details,
  conversion = null,
  depassement = null,
  repartition = null,
}: {
  libelle: string;
  /** Ce qui s'écrit au centre, déjà formaté. */
  valeur: string;
  /** « / 36 », déjà formaté ; absent sans objectif. */
  sur: string | null;
  /** Réalisé ÷ cible, ou `null` sans cible (l'anneau reste vide). */
  ratio: number | null;
  cible: number | null;
  serie: readonly number[] | null;
  mot: MotDEtat | null;
  details?: ReactNode;
  conversion?: ConversionJauge | null;
  /** « +3 », déjà formaté, quand le réalisé dépasse la cible. */
  depassement?: string | null;
  /** La barre prospects / clients ; l'appelant ne la donne jamais pour un stock. */
  repartition?: { prospects: number; total: number } | null;
}) {
  const sansObjectif = ratio === null;
  const depasse = ratio !== null && ratio > 1;
  // Dépassé, l'anneau est celui de l'objectif atteint, quel que soit le mot.
  const code = depasse ? "ATTEINT" : (mot?.code ?? "AUCUN");
  const rempli = ratio === null ? 0 : Math.max(0, Math.min(1, ratio));
  const pourcentage = ratio === null ? null : Math.round(ratio * 100);
  const clients = repartition ? Math.max(0, repartition.total - repartition.prospects) : 0;
  const partProspects =
    repartition && repartition.total > 0 ? Math.round((Math.min(repartition.prospects, repartition.total) / repartition.total) * 1000) / 10 : 0;
  const nomConversion = conversion
    ? conversion.depuis === null
      ? "Première étape de l'entonnoir"
      : conversion.taux === null
        ? `Taux depuis les ${conversion.depuis} : non mesurable`
        : `${conversion.taux} % des ${conversion.depuis}${conversion.tauxCible !== null ? ` (objectif : ${conversion.tauxCible} %)` : ""}`
    : null;

  return (
    <div
      className="flex min-w-0 flex-col gap-2 rounded-lg border border-bordure bg-surface-basse p-3"
      // Lot 12 : l'export de la page relit la jauge telle qu'elle est affichée.
      data-export-chiffre={libelle}
      data-export-valeur={valeur}
      data-export-precision={[sur ? `${valeur} ${sur}` : null, pourcentage === null ? null : `${pourcentage} % de l'objectif`].filter(Boolean).join(" · ")}
      data-jauge-etat={sansObjectif ? "sans-objectif" : depasse ? "depassee" : "normale"}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="min-w-0 text-xs leading-tight font-semibold tracking-wider text-texte-doux uppercase">
          {libelle}
        </span>
        {conversion || depasse ? (
          <span className="flex shrink-0 items-center gap-1">
            {depasse && depassement ? (
              <span
                className="rounded-full border border-dore bg-dore-doux px-1.5 text-xs leading-5 font-bold text-dore-texte tabular-nums"
                data-depassement={depassement}
                title="Au-delà de l'objectif"
              >
                {depassement}
              </span>
            ) : null}
            {conversion && nomConversion ? (
              <span
                className={cn(
                  "rounded-full border px-1.5 text-xs leading-5 font-semibold tabular-nums",
                  CLASSE_CONVERSION[conversion.ton],
                )}
                title={nomConversion}
                aria-label={nomConversion}
                data-conversion={conversion.ton}
                data-taux={conversion.depuis === null ? undefined : (conversion.taux ?? "")}
              >
                {conversion.depuis === null
                  ? "entrée"
                  : `${FLECHE_CONVERSION[conversion.ton]}${conversion.taux === null ? "—" : `${conversion.taux} %`}`}
              </span>
            ) : null}
          </span>
        ) : null}
      </div>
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
          className={cn("shrink-0", depasse && "halo-dore")}
          data-halo={depasse ? "" : undefined}
        >
          {sansObjectif ? (
            // Sans objectif : rien à remplir. Des pointillés neutres disent
            // « pas de cible », là où un trait de couleur promettait un progrès.
            <circle
              cx="32"
              cy="32"
              r={RAYON}
              fill="none"
              strokeWidth="3"
              strokeDasharray="3 5"
              className="stroke-bordure-forte"
              data-anneau-vide=""
            />
          ) : (
            <>
              <circle cx="32" cy="32" r={RAYON} fill="none" strokeWidth="7" className="stroke-piste" />
              {/* Rien de fait : la piste seule. Un trait de longueur nulle à
                  bout arrondi dessinerait un point qui ne veut rien dire. */}
              {rempli > 0 ? (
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
                data-anneau-rempli=""
              />
              ) : null}
            </>
          )}
        </svg>
        <div className="flex min-w-0 flex-col">
          <span className="text-titre font-extrabold text-texte tabular-nums">{valeur}</span>
          {sur ? (
            <span className="text-xs text-texte-doux tabular-nums">
              {sur}
              {pourcentage !== null ? ` · ${pourcentage} %` : ""}
            </span>
          ) : sansObjectif ? (
            <span className="text-xs text-texte-doux">pas d&apos;objectif</span>
          ) : null}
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
      {mot ? <span className={cn("text-xs font-semibold", COULEUR_MOT[mot.code])}>{mot.libelle}</span> : null}
      {details ? <div className="text-xs leading-snug text-texte-doux">{details}</div> : null}
      {repartition && repartition.total > 0 ? (
        <div className="mt-auto flex flex-col gap-1" data-barre-prospects="">
          <div className="flex h-1.5 overflow-hidden rounded-full bg-piste" aria-hidden="true">
            <span className="h-full bg-marque" style={{ width: `${partProspects}%` }} />
            <span className="h-full flex-1 bg-dore" />
          </div>
          <span className="text-xs text-texte-doux tabular-nums">
            <span className="text-marque-texte">
              {repartition.prospects} prospect{repartition.prospects > 1 ? "s" : ""}
            </span>{" "}
            ·{" "}
            <span className="text-dore-texte">
              {clients} client{clients > 1 ? "s" : ""}
            </span>
          </span>
        </div>
      ) : null}
    </div>
  );
}
