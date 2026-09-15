/**
 * =============================================================================
 *  Tableau de données
 * =============================================================================
 *  Enveloppe fine autour des balises HTML natives (`<table>`), qui apporte la
 *  charte VECTIO et, surtout, le défilement horizontal maîtrisé : sur un écran
 *  étroit c'est le tableau qui défile, jamais la page entière.
 * =============================================================================
 */

import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Tableau({ className, ...reste }: ComponentProps<"table">) {
  return (
    <div className="w-full overflow-x-auto">
      <table
        className={cn("w-full border-collapse text-sm", className)}
        {...reste}
      />
    </div>
  );
}

export function EnTeteTableau({ className, ...reste }: ComponentProps<"thead">) {
  return (
    <thead
      className={cn("border-b border-bordure bg-surface-basse", className)}
      {...reste}
    />
  );
}

export function CorpsTableau({ className, ...reste }: ComponentProps<"tbody">) {
  return <tbody className={cn("divide-y divide-bordure", className)} {...reste} />;
}

export function LigneTableau({ className, ...reste }: ComponentProps<"tr">) {
  return (
    <tr
      className={cn("transition-colors hover:bg-white/[0.03]", className)}
      {...reste}
    />
  );
}

/** Cellule d'en-tête. */
export function Th({ className, ...reste }: ComponentProps<"th">) {
  return (
    <th
      scope="col"
      className={cn(
        "px-4 py-3 text-left text-[11px] font-semibold tracking-[0.12em] text-texte-doux uppercase whitespace-nowrap",
        className,
      )}
      {...reste}
    />
  );
}

/** Cellule de données. */
export function Td({ className, ...reste }: ComponentProps<"td">) {
  return (
    <td className={cn("px-4 py-3 align-middle text-texte", className)} {...reste} />
  );
}
