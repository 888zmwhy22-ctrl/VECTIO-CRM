/**
 * =============================================================================
 *  Tuile d'un chiffre financier
 * =============================================================================
 *  Comme `Indicateur` du lot 5, avec trois différences qui comptent ici :
 *
 *   1. ELLE SAIT DIRE « INCONNU ». Un montant absent s'affiche « — », pas
 *      zéro. C'est le principe de tout le lot : un coût qu'on n'a pas, une
 *      marge réelle qu'on n'a pas le droit de voir et une marge nulle sont
 *      trois choses différentes, et un tableau de bord qui les confond est
 *      flatteur et faux.
 *   2. ELLE N'EST PAS TOUJOURS UN LIEN. Les écrans financiers s'ouvrent à
 *      l'ingénieur d'affaires, qui n'a pas accès à l'explorateur : une tuile
 *      cliquable qui mène à une page interdite est pire qu'une tuile fixe.
 *   3. ELLE PORTE SA VARIATION, quand on compare à une période précédente —
 *      dans l'unité de l'indicateur (des points pour un pourcentage).
 *
 *  Aucune couleur en dur (règle 1) : les jetons de la charte uniquement.
 * =============================================================================
 */

import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { cn, formaterNombre } from "@/lib/utils";

/** Jetons de couleur de chaque ton, comme `Indicateur`. */
const TONS = {
  marque: "text-marque-texte bg-marque/10 border-marque/25",
  premium: "text-accent-profond bg-accent-profond/10 border-accent-profond/25",
  succes: "text-succes bg-succes-doux border-succes/25",
  attention: "text-attention bg-attention-doux border-attention/25",
  danger: "text-danger bg-danger-doux border-danger/25",
  neutre: "text-texte-doux bg-survol border-bordure",
} as const;

export type TonTuile = keyof typeof TONS;

export type VariationAffichee = {
  ecart: number;
  pourcent: number | null;
  favorable: boolean | null;
};

export function TuileFinanciere({
  icone: Icone,
  libelle,
  valeur,
  suffixe,
  precision,
  ton,
  href,
  variation,
  /** Ce qu'on affiche quand la valeur est inconnue, et pourquoi elle l'est. */
  motifInconnu = "Inconnu — ce n'est pas zéro.",
}: {
  icone: LucideIcon;
  libelle: string;
  valeur: number | null;
  suffixe?: string;
  precision: string;
  ton: TonTuile;
  href?: string;
  variation?: VariationAffichee | null;
  motifInconnu?: string;
}) {
  const contenu = (
    <>
      <div className="flex items-start justify-between">
        <p className="label-vectio">{libelle}</p>
        <span
          className={cn("flex size-8 items-center justify-center rounded-lg border", TONS[ton])}
        >
          <Icone className="size-4" strokeWidth={2} />
        </span>
      </div>

      {/* `tabular-nums` aligne les chiffres d'une tuile à l'autre. */}
      <p className="mt-3 text-chiffre font-extrabold tracking-tight text-texte tabular-nums">
        {valeur === null ? (
          <span className="text-texte-faible" title={motifInconnu}>
            —
          </span>
        ) : (
          <>
            {formaterNombre(valeur)}
            {suffixe ? (
              <span className="ml-1 text-lg font-semibold text-texte-doux">{suffixe}</span>
            ) : null}
          </>
        )}
      </p>

      <p className="mt-1 text-xs text-texte-doux">
        {valeur === null ? motifInconnu : precision}
      </p>

      {variation ? (
        <p
          className={cn(
            "mt-1 text-xs tabular-nums",
            variation.favorable === null
              ? "text-texte-faible"
              : variation.favorable
                ? "text-succes"
                : "text-danger",
          )}
        >
          {variation.ecart > 0 ? "+" : ""}
          {formaterNombre(variation.ecart)}
          {suffixe ? ` ${suffixe}` : ""}
          {variation.pourcent !== null
            ? ` (${variation.pourcent > 0 ? "+" : ""}${variation.pourcent} %)`
            : ""}{" "}
          <span className="text-texte-faible">vs période précédente</span>
        </p>
      ) : null}
    </>
  );

  const habillage = "rounded-xl border border-bordure bg-surface p-5";
  // Lot 12 : l'export de la page relit ce chiffre tel qu'il est affiché — une
  // valeur inconnue part vide, jamais à zéro.
  const exportable = {
    "data-export-chiffre": libelle,
    "data-export-valeur": valeur === null ? "" : String(valeur),
    "data-export-unite": suffixe ?? "",
    "data-export-precision": valeur === null ? motifInconnu : precision,
  };

  if (!href) return <div className={habillage} {...exportable}>{contenu}</div>;

  return (
    <Link
      href={href}
      {...exportable}
      className={cn(
        habillage,
        "transition-colors hover:border-bordure-forte hover:bg-surface-haute",
      )}
    >
      {contenu}
    </Link>
  );
}
