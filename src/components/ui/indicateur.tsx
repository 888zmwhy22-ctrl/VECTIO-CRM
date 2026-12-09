/**
 * Tuile de statistique cliquable, en haut des tableaux de bord : un chiffre,
 * ce qu'il compte, et un lien vers la liste qui le détaille. Un chiffre qu'on
 * ne peut pas ouvrir n'aide pas à agir. Son cadre et ses tons sont ceux de
 * `CarteChiffre` (`carte-chiffre.tsx`), la référence visuelle du CRM.
 */

import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { formaterNombre } from "@/lib/utils";
import { CADRE_CARTE_CHIFFRE, TONS_CARTE, type TonCarte } from "@/components/ui/carte-chiffre";
import { cn } from "@/lib/utils";

export type TonIndicateur = TonCarte;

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
      className={cn(CADRE_CARTE_CHIFFRE, "group transition-colors hover:border-bordure-forte hover:bg-surface-haute")}
    >
      <div className="flex items-start justify-between">
        <p className="label-vectio">{libelle}</p>
        <span
          className={cn(
            "flex size-8 items-center justify-center rounded-lg border",
            TONS_CARTE[ton],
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
