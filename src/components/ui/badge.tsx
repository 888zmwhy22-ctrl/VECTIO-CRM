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
 * Chaque ton combine un fond teinté, un texte vif et une bordure assortie.
 * Sur fond sombre, c'est ce qui donne l'effet « verre teinté » plutôt qu'une
 * pastille pleine, trop lourde dans un tableau dense.
 *
 * 18/12/2026 (décision de Louis) : un statut doit se lire à la COULEUR, d'un
 * coup d'œil. Les bordures sont franches, et « accent » (Intéressé, RDV
 * planifié) se distingue nettement d'« info » (Contacté) par sa bordure
 * pleine. Seuls le fond et la bordure changent : le texte garde ses jetons,
 * dont le contraste AA est vérifié (`tests/architecture.test.ts`).
 */
const TONS: Record<TonBadge, string> = {
  neutre: "bg-survol text-texte-doux border-bordure-forte",
  info: "bg-marque/10 text-marque-texte border-marque/45",
  accent: "bg-marque-doux text-marque-texte border-marque",
  succes: "bg-succes-doux text-succes border-succes/70",
  attention: "bg-attention-doux text-attention border-attention/70",
  danger: "bg-danger-doux text-danger border-danger/70",
  premium: "bg-accent-profond-doux text-accent-profond border-accent-profond/70",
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
        petit ? "px-2 py-0.5 text-xs" : "px-2.5 py-1 text-xs",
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
    info: "bg-marque",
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
