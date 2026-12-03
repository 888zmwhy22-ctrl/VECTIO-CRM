/**
 * Tuile de statistique cliquable, en haut des tableaux de bord : un chiffre,
 * ce qu'il compte, et un lien vers la liste qui le détaille. Un chiffre qu'on
 * ne peut pas ouvrir n'aide pas à agir.
 */

import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { cn, formaterNombre } from "@/lib/utils";

/** Jetons de couleur de chaque ton : aucune couleur en dur (règle 1). */
const TONS_INDICATEUR = {
  marque: "text-marque-texte bg-marque/10 border-marque/25",
  premium: "text-accent-profond bg-accent-profond/10 border-accent-profond/25",
  succes: "text-succes bg-succes-doux border-succes/25",
  attention: "text-attention bg-attention-doux border-attention/25",
  danger: "text-danger bg-danger-doux border-danger/25",
  neutre: "text-texte-doux bg-survol border-bordure",
} as const;

export type TonIndicateur = keyof typeof TONS_INDICATEUR;

export function Indicateur({
  icone: Icone,
  libelle,
  valeur,
  suffixe,
  precision,
  href,
  ton,
}: {
  icone: LucideIcon;
  libelle: string;
  valeur: number;
  /**
   * Unité collée au chiffre (« € », « €/j », « % »). À part plutôt que dans
   * `valeur` pour que le nombre garde son formatage par milliers et son
   * alignement `tabular-nums` d'une tuile à l'autre.
   */
  suffixe?: string;
  precision: string;
  href: string;
  ton: TonIndicateur;
}) {
  return (
    <Link
      href={href}
      // Lot 12 : l'export de la page relit ce chiffre tel qu'il est affiché.
      data-export-chiffre={libelle}
      data-export-valeur={valeur}
      data-export-unite={suffixe ?? ""}
      data-export-precision={precision}
      className="group rounded-xl border border-bordure bg-surface p-5 transition-colors hover:border-bordure-forte hover:bg-surface-haute"
    >
      <div className="flex items-start justify-between">
        <p className="label-vectio">{libelle}</p>
        <span
          className={cn(
            "flex size-8 items-center justify-center rounded-lg border",
            TONS_INDICATEUR[ton],
          )}
        >
          <Icone className="size-4" strokeWidth={2} />
        </span>
      </div>
      {/* `tabular-nums` aligne les chiffres verticalement d'une tuile à l'autre. */}
      <p className="mt-3 text-chiffre font-extrabold tracking-tight text-texte tabular-nums">
        {formaterNombre(valeur)}
        {suffixe ? (
          <span className="ml-1 text-lg font-semibold text-texte-doux">{suffixe}</span>
        ) : null}
      </p>
      <p className="mt-1 text-xs text-texte-doux">{precision}</p>
    </Link>
  );
}
