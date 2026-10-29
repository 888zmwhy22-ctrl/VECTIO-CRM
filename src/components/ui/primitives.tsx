/**
 * =============================================================================
 *  Briques d'interface de base
 * =============================================================================
 *  Ces composants sont volontairement simples et sans dépendance externe : ils
 *  encapsulent les décisions de charte (rayons, bordures, couleurs) pour que le
 *  reste de l'application n'ait jamais à les redire.
 *
 *  Tous acceptent une prop `className` : grâce à l'utilitaire `cn`, une classe
 *  passée depuis l'extérieur écrase proprement celle par défaut.
 * =============================================================================
 */

import type { ComponentProps, ReactNode } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

// -----------------------------------------------------------------------------
//  Carte
// -----------------------------------------------------------------------------

export function Carte({
  children,
  className,
  ...reste
}: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        // Un liseré clair sur le bord supérieur : le relief vient de la
        // lumière captée par l'arête, pas d'une ombre portée. C'est le
        // procédé du matériel haut de gamme.
        "arete-lumineuse rounded-xl border border-bordure bg-surface",
        className,
      )}
      {...reste}
    >
      {children}
    </div>
  );
}

export function EnTeteCarte({
  titre,
  sousTitre,
  action,
  className,
}: {
  titre: ReactNode;
  sousTitre?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex items-start justify-between gap-4 border-b border-bordure px-5 py-4",
        className,
      )}
    >
      <div className="min-w-0">
        <h2 className="text-sm font-semibold text-texte">{titre}</h2>
        {sousTitre ? (
          <p className="mt-0.5 text-xs text-texte-doux">{sousTitre}</p>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

// -----------------------------------------------------------------------------
//  Boutons
// -----------------------------------------------------------------------------

type VarianteBouton = "principal" | "secondaire" | "fantome" | "danger";
type TailleBouton = "sm" | "md";

const VARIANTES_BOUTON: Record<VarianteBouton, string> = {
  // Le bleu VECTIO plein, réservé à l'action principale d'un écran.
  principal:
    "bg-marque text-white hover:bg-marque-600 border border-marque shadow-[0_0_24px_-6px] shadow-marque/60",
  secondaire:
    "bg-surface-haute text-texte hover:bg-bordure border border-bordure",
  fantome:
    "bg-transparent text-texte-doux hover:text-texte hover:bg-white/5 border border-transparent",
  danger:
    "bg-danger/10 text-danger hover:bg-danger/20 border border-danger/30",
};

/**
 * SUR UN POINTEUR GROSSIER, tout grandit : un doigt n'est pas un curseur.
 * 32 et 36 pixels suffisent à la souris et se manquent au pouce, alors qu'une
 * cible de 44 pixels est la recommandation d'Apple comme de Google. On passe
 * par `pointer-coarse` et non par une largeur d'écran : une tablette de
 * 1 280 px se touche, et une fenêtre étroite sur un portable se clique.
 */
const TAILLES_BOUTON: Record<TailleBouton, string> = {
  sm: "h-8 pointer-coarse:h-10 px-3 text-xs gap-1.5",
  md: "h-9 pointer-coarse:h-11 px-4 text-sm gap-2",
};

const BASE_BOUTON =
  "inline-flex items-center justify-center rounded-lg font-medium transition-colors " +
  "disabled:opacity-50 disabled:pointer-events-none whitespace-nowrap";

export function Bouton({
  variante = "secondaire",
  taille = "md",
  className,
  ...reste
}: ComponentProps<"button"> & {
  variante?: VarianteBouton;
  taille?: TailleBouton;
}) {
  return (
    <button
      className={cn(
        BASE_BOUTON,
        VARIANTES_BOUTON[variante],
        TAILLES_BOUTON[taille],
        className,
      )}
      {...reste}
    />
  );
}

/** Même apparence qu'un bouton, mais c'est un lien de navigation. */
export function BoutonLien({
  variante = "secondaire",
  taille = "md",
  className,
  ...reste
}: ComponentProps<typeof Link> & {
  variante?: VarianteBouton;
  taille?: TailleBouton;
}) {
  return (
    <Link
      className={cn(
        BASE_BOUTON,
        VARIANTES_BOUTON[variante],
        TAILLES_BOUTON[taille],
        className,
      )}
      {...reste}
    />
  );
}

// -----------------------------------------------------------------------------
//  Champs de formulaire
// -----------------------------------------------------------------------------

const BASE_CHAMP =
  "w-full rounded-lg border border-bordure bg-surface-basse px-3 text-sm text-texte " +
  "placeholder:text-texte-faible transition-colors " +
  "hover:border-bordure-forte focus:border-marque focus:outline-none " +
  "disabled:opacity-50";

export function Champ({ className, ...reste }: ComponentProps<"input">) {
  // Même raison que les boutons : un champ se vise aussi avec le pouce.
  return <input className={cn(BASE_CHAMP, "h-9 pointer-coarse:h-11", className)} {...reste} />;
}

export function ZoneTexte({ className, ...reste }: ComponentProps<"textarea">) {
  return (
    <textarea className={cn(BASE_CHAMP, "py-2 leading-relaxed", className)} {...reste} />
  );
}

export function Selecteur({ className, children, ...reste }: ComponentProps<"select">) {
  return (
    <select
      className={cn(
        BASE_CHAMP,
        "h-9 pointer-coarse:h-11 cursor-pointer appearance-none bg-no-repeat pr-8",
        // Chevron dessiné en CSS : évite de charger une icône dans un <select>,
        // qui n'accepte pas d'enfant autre que <option>.
        "bg-[length:16px] bg-[right_0.6rem_center]",
        "bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%238fa1bd%22 stroke-width=%222%22 stroke-linecap=%22round%22><path d=%22M6 9l6 6 6-6%22/></svg>')]",
        className,
      )}
      {...reste}
    >
      {children}
    </select>
  );
}

/** Libellé de champ, avec indicateur d'obligation. */
export function Libelle({
  children,
  obligatoire,
  className,
  ...reste
}: ComponentProps<"label"> & { obligatoire?: boolean }) {
  return (
    <label
      className={cn("mb-1.5 block text-xs font-medium text-texte-doux", className)}
      {...reste}
    >
      {children}
      {obligatoire ? <span className="ml-0.5 text-danger">*</span> : null}
    </label>
  );
}

// -----------------------------------------------------------------------------
//  Avatar
// -----------------------------------------------------------------------------

/**
 * Pastille d'initiales. La teinte est dérivée du texte (somme des codes de
 * caractères) : une même personne garde donc toujours la même couleur, ce qui
 * aide à la repérer dans une longue liste.
 */
export function Avatar({
  texte,
  taille = "md",
  className,
}: {
  texte: string;
  taille?: "sm" | "md" | "lg";
  className?: string;
}) {
  const TEINTES = [
    "bg-marque/20 text-marque-300 border-marque/30",
    "bg-accent-profond/20 text-accent-profond border-accent-profond/30",
    "bg-accent-vif/15 text-accent-vif border-accent-vif/30",
    "bg-succes/15 text-succes border-succes/30",
    "bg-attention/15 text-attention border-attention/30",
  ];
  const somme = [...texte].reduce((total, c) => total + c.charCodeAt(0), 0);
  const teinte = TEINTES[somme % TEINTES.length];

  const TAILLES = {
    sm: "size-6 text-[10px]",
    md: "size-8 text-xs",
    lg: "size-11 text-sm",
  };

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-lg border font-semibold",
        TAILLES[taille],
        teinte,
        className,
      )}
    >
      {texte}
    </span>
  );
}

// -----------------------------------------------------------------------------
//  État vide
// -----------------------------------------------------------------------------

/**
 * Message affiché quand une liste ne contient rien. Un bon état vide explique
 * POURQUOI c'est vide et propose l'action suivante — c'est souvent le premier
 * écran que voit un nouvel utilisateur.
 */
export function EtatVide({
  icone,
  titre,
  description,
  action,
}: {
  icone?: ReactNode;
  titre: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
      {icone ? (
        <div className="mb-4 flex size-12 items-center justify-center rounded-xl border border-bordure bg-surface-haute text-texte-doux">
          {icone}
        </div>
      ) : null}
      <p className="text-sm font-semibold text-texte">{titre}</p>
      {description ? (
        <p className="mt-1.5 max-w-sm text-sm text-texte-doux">{description}</p>
      ) : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

// -----------------------------------------------------------------------------
//  Ligne d'information (fiches détail)
// -----------------------------------------------------------------------------

/** Couple libellé / valeur utilisé dans les fiches. */
export function LigneInfo({
  libelle,
  children,
  className,
}: {
  libelle: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex gap-4 py-2.5", className)}>
      <span className="w-40 shrink-0 text-xs text-texte-doux">{libelle}</span>
      <span className="min-w-0 flex-1 text-sm text-texte">{children}</span>
    </div>
  );
}

/** Valeur absente, affichée de façon homogène partout. */
export function Vide() {
  return <span className="text-texte-faible">—</span>;
}
