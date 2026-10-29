/**
 * =============================================================================
 *  Tableau de données
 * =============================================================================
 *  Enveloppe fine autour des balises HTML natives (`<table>`), qui apporte la
 *  charte VECTIO et, surtout, le défilement horizontal maîtrisé : sur un écran
 *  étroit c'est le tableau qui défile, jamais la page entière.
 *
 *  SOUS `sm`, UN TABLEAU PEUT DEVENIR UNE PILE DE CARTES (`enCartes`). Un
 *  tableau de comptes fait 1 028 px de large : sur un téléphone, il défile
 *  latéralement — utilisable, et désagréable, parce qu'on lit une colonne à
 *  la fois sans jamais voir la ligne entière. En cartes, chaque ligne devient
 *  un bloc où les valeurs s'empilent, chacune précédée de ce que dit sa
 *  colonne (`libelle` sur `Td`) : l'en-tête du tableau disparaît, puisque
 *  chaque valeur porte désormais le sien.
 *
 *  POURQUOI UN CHOIX ET NON UN DÉFAUT : une cellule sans `libelle` empilée
 *  n'est qu'une valeur sans nom. Les écrans d'administration et les tableaux
 *  de chiffres, qu'on ne consulte pas au téléphone, gardent donc le
 *  défilement — qui reste honnête tant que l'en-tête est visible.
 *
 *  TOUT TIENT DANS CE FICHIER, par des sélecteurs de descendance : les écrans
 *  qui passent en cartes n'ont rien à coordonner, ils nomment leurs colonnes
 *  et c'est tout.
 * =============================================================================
 */

import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** Ce qui transforme la ligne en carte, sous `sm` uniquement. */
const EN_CARTES = [
  "max-sm:block",
  "[&_thead]:max-sm:hidden",
  "[&_tbody]:max-sm:block [&_tbody]:max-sm:divide-y-0 [&_tbody]:max-sm:space-y-2",
  "[&_tr]:max-sm:block [&_tr]:max-sm:rounded-lg [&_tr]:max-sm:border [&_tr]:max-sm:border-bordure [&_tr]:max-sm:p-3",
  "[&_td]:max-sm:flex [&_td]:max-sm:items-baseline [&_td]:max-sm:justify-between [&_td]:max-sm:gap-3 [&_td]:max-sm:px-0 [&_td]:max-sm:py-1",
].join(" ");

export function Tableau({
  className,
  enCartes = false,
  ...reste
}: ComponentProps<"table"> & { enCartes?: boolean }) {
  return (
    // Le défilement horizontal ne vaut plus quand les lignes sont empilées :
    // elles tiennent dans la largeur, et un conteneur défilant qui n'a rien à
    // faire défiler capte quand même les gestes latéraux.
    <div className={cn("w-full", enCartes ? "sm:overflow-x-auto" : "overflow-x-auto")}>
      <table
        className={cn("w-full border-collapse text-sm", enCartes && EN_CARTES, className)}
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

/**
 * Cellule de données.
 *
 * `libelle` ne s'affiche QUE sous `sm`, et seulement dans un tableau passé
 * `enCartes` : une valeur empilée sans le nom de sa colonne ne veut rien
 * dire. Au-dessus, c'est l'en-tête du tableau qui le dit, et le répéter dans
 * chaque cellule serait du bruit — y compris pour un lecteur d'écran, d'où
 * l'`aria-hidden`.
 */
export function Td({
  className,
  libelle,
  children,
  ...reste
}: ComponentProps<"td"> & { libelle?: string }) {
  return (
    <td className={cn("px-4 py-3 align-middle text-texte", className)} {...reste}>
      {libelle ? (
        <span
          aria-hidden
          className="hidden text-[11px] font-semibold tracking-[0.1em] text-texte-faible uppercase max-sm:inline"
        >
          {libelle}
        </span>
      ) : null}
      {children}
    </td>
  );
}
