/**
 * =============================================================================
 *  Le langage visuel des chiffres (décision de Louis du 10/12/2026)
 * =============================================================================
 *  LA RÉFÉRENCE est la carte de l'onglet Missions : carte blanche, coins
 *  arrondis, le libellé en petites capitales en haut à gauche, une petite
 *  icône teintée en haut à droite, le grand chiffre, puis un sous-titre gris.
 *  Missions, Finance, Direction et Objectifs la partagent : un seul composant,
 *  pour qu'un écran ne dérive pas de l'autre d'un pixel ou d'une graisse.
 *
 *  Et le sélecteur segmenté (« Semaine | Mois | Année ») : un groupe de liens,
 *  l'actif en surface blanche, comme un interrupteur à plusieurs positions.
 *  Ce sont des LIENS : la période vit dans l'adresse, le serveur recalcule.
 * =============================================================================
 */

import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Jetons de couleur de chaque ton : aucune couleur en dur (règle 1). */
export const TONS_CARTE = {
  marque: "text-marque-texte bg-marque/10 border-marque/25",
  premium: "text-accent-profond bg-accent-profond/10 border-accent-profond/25",
  succes: "text-succes bg-succes-doux border-succes/25",
  attention: "text-attention bg-attention-doux border-attention/25",
  danger: "text-danger bg-danger-doux border-danger/25",
  neutre: "text-texte-doux bg-survol border-bordure",
} as const;

export type TonCarte = keyof typeof TONS_CARTE;

/** Le cadre commun : celui de la carte « Missions en cours ». */
export const CADRE_CARTE_CHIFFRE = "rounded-xl border border-bordure bg-surface p-5";

type ProprietesCarte = {
  libelle: ReactNode;
  icone?: LucideIcon;
  ton?: TonCarte;
  /** Le grand chiffre, déjà mis en forme par l'appelant (l'écran ne calcule rien, règle 21). */
  valeur: ReactNode;
  /** L'unité, à part pour garder l'alignement des chiffres d'une carte à l'autre. */
  suffixe?: ReactNode;
  /** Le sous-titre gris. */
  precision?: ReactNode;
  /** Ce qui suit le sous-titre : une barre, une note. */
  children?: ReactNode;
  /** Un lien rend la carte cliquable ; sans lien, c'est une carte simple. */
  href?: string;
  /** La carte choisie (l'indicateur de la courbe, par exemple). */
  active?: boolean;
  className?: string;
} & Omit<ComponentProps<"div">, "children" | "className">;

function Contenu({ libelle, icone: Icone, ton = "neutre", valeur, suffixe, precision, children }: ProprietesCarte) {
  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <p className="label-vectio">{libelle}</p>
        {Icone ? (
          <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg border", TONS_CARTE[ton])}>
            <Icone className="size-4" strokeWidth={2} />
          </span>
        ) : null}
      </div>
      {/* `tabular-nums` aligne les chiffres verticalement d'une carte à l'autre. */}
      <p className="mt-3 text-chiffre leading-none font-extrabold tracking-tight text-texte tabular-nums">
        {valeur}
        {suffixe ? <span className="ml-1 text-lg font-semibold text-texte-doux">{suffixe}</span> : null}
      </p>
      {precision ? <p className="mt-2 text-xs text-texte-doux">{precision}</p> : null}
      {children}
    </>
  );
}

export function CarteChiffre(proprietes: ProprietesCarte) {
  const { href, active, className, libelle, icone, ton, valeur, suffixe, precision, children, ...reste } = proprietes;
  const contenu = <Contenu {...{ libelle, icone, ton, valeur, suffixe, precision, children }} />;
  const classes = cn(
    CADRE_CARTE_CHIFFRE,
    "block",
    active && "border-marque ring-2 ring-marque/40",
    href && "transition-colors hover:border-bordure-forte hover:bg-surface-haute",
    className,
  );
  if (href) {
    return (
      <Link
        href={href}
        aria-current={active ? "true" : undefined}
        className={classes}
        {...(reste as Omit<ComponentProps<typeof Link>, "href">)}
      >
        {contenu}
      </Link>
    );
  }
  return (
    <div className={classes} {...reste}>
      {contenu}
    </div>
  );
}

/** Le titre d'une section de page, au-dessus d'une rangée de cartes. */
export function TitreSection({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-3">
      <h2 className="text-sm font-semibold text-texte">{children}</h2>
      {action}
    </div>
  );
}

export type OptionSegment = { cle: string; libelle: ReactNode; href: string; actif: boolean };

/**
 * Un sélecteur à plusieurs positions (Semaine | Mois | Année, Groupe |
 * Mistral | Consulting). L'actif porte `aria-current`, et la plage entière
 * se lit d'un coup d'œil.
 */
export function SelecteurSegmente({
  options,
  libelle,
  className,
  ...reste
}: { options: OptionSegment[]; libelle: string; className?: string } & Omit<ComponentProps<"nav">, "className">) {
  return (
    <nav
      aria-label={libelle}
      className={cn("inline-flex flex-wrap items-center gap-0.5 rounded-lg border border-bordure bg-surface-basse p-0.5", className)}
      {...reste}
    >
      {options.map((option) => (
        <Link
          key={option.cle}
          href={option.href}
          aria-current={option.actif ? "page" : undefined}
          data-segment={option.cle}
          className={cn(
            "rounded-md px-3 py-1 text-sm font-medium transition-colors",
            option.actif
              ? "border border-bordure bg-surface text-texte shadow-sm"
              : "border border-transparent text-texte-doux hover:text-texte",
          )}
        >
          {option.libelle}
        </Link>
      ))}
    </nav>
  );
}
