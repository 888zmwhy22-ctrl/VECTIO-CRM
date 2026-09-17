/**
 * Badge — pastille colorée qui matérialise un statut.
 *
 * Le composant ne connaît pas les statuts métier : il ne connaît que des
 * « tons » (succès, danger…). C'est le référentiel qui associe un statut à un
 * ton. Cette séparation permet d'ajouter un statut sans jamais toucher ici.
 */

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { TonBadge } from "@/lib/referentiels";

/**
 * Chaque ton combine un fond très transparent, un texte vif et une bordure
 * assortie. Sur fond sombre, c'est ce qui donne l'effet « verre teinté »
 * plutôt qu'une pastille pleine, trop lourde dans un tableau dense.
 */
const TONS: Record<TonBadge, string> = {
  neutre: "bg-white/5 text-texte-doux border-bordure",
  info: "bg-marque/10 text-marque-300 border-marque/30",
  accent: "bg-marque/15 text-marque-300 border-marque/40",
  succes: "bg-succes/10 text-succes border-succes/30",
  attention: "bg-attention/10 text-attention border-attention/30",
  danger: "bg-danger/10 text-danger border-danger/30",
  premium: "bg-accent-profond/15 text-accent-profond border-accent-profond/35",
};

type BadgeProps = {
  children: ReactNode;
  ton?: TonBadge;
  /** Variante compacte, pour les tableaux denses. */
  petit?: boolean;
  /** Texte d'infobulle (on y branche le champ `aide` des référentiels). */
  title?: string;
  className?: string;
};

export function Badge({
  children,
  ton = "neutre",
  petit = false,
  title,
  className,
}: BadgeProps) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border font-medium whitespace-nowrap",
        petit ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs",
        TONS[ton],
        className,
      )}
    >
      {children}
    </span>
  );
}

/**
 * Variante « point » : une puce de couleur suivie du libellé, sans encadré.
 * Plus légère visuellement, idéale quand une colonne entière porte un statut.
 */
export function BadgePoint({
  children,
  ton = "neutre",
  className,
}: Omit<BadgeProps, "petit">) {
  const COULEURS: Record<TonBadge, string> = {
    neutre: "bg-texte-faible",
    info: "bg-marque-400",
    accent: "bg-marque",
    succes: "bg-succes",
    attention: "bg-attention",
    danger: "bg-danger",
    premium: "bg-accent-profond",
  };

  return (
    <span className={cn("inline-flex items-center gap-2 text-sm", className)}>
      <span className={cn("size-1.5 shrink-0 rounded-full", COULEURS[ton])} />
      <span className="text-texte">{children}</span>
    </span>
  );
}
