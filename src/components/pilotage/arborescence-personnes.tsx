/**
 * =============================================================================
 *  L'arborescence des personnes dans un tableau (décision de Louis du
 *  10/12/2026)
 * =============================================================================
 *  UN SEUL RENDU pour toute ligne de personne rangée par l'organigramme :
 *  « Mon équipe » du tableau de bord et « Autres objectifs » (ETP en
 *  mission) le partagent. Des traits fins relient chaque N-1 à son manager,
 *  le manager est mis en avant (fond, pastille pleine, nom en gras), les N-1
 *  se décalent d'un guide vertical discret, et les chiffres restent alignés
 *  à droite. Jamais d'indentation en escalier par un `padding-left`.
 *
 *  Le calcul des traits est pur (`arborescence`, `src/lib/arborescence.ts`) ;
 *  ce fichier ne fait que dessiner, avec des jetons (règle 1).
 * =============================================================================
 */

import Link from "next/link";
import { cn } from "@/lib/utils";
import { arborescence, type NoeudArborescence } from "@/lib/arborescence";

export { arborescence, type NoeudArborescence };

/** Les classes d'une ligne : survol discret, manager mis en avant, ligne choisie. */
export function classesLigneArborescence(noeud: NoeudArborescence, selectionnee = false): string {
  return cn(
    "border-b border-bordure/60 transition-colors hover:bg-survol/60",
    noeud.aUneEquipe && "bg-surface-basse/70",
    selectionnee && "bg-marque/10 hover:bg-marque/10",
  );
}

/** Les attributs d'une ligne, lus par `npm run test:ecrans`. */
export function attributsLigneArborescence(noeud: NoeudArborescence) {
  return {
    "data-profondeur": noeud.profondeur,
    "data-manager": noeud.aUneEquipe ? "" : undefined,
  } as const;
}

/**
 * La cellule « Personne » : les traits de liaison, la pastille d'initiales et
 * le nom (un lien s'il y en a un). La ligne peut être plus haute que la
 * pastille (des chiffres sur plusieurs lignes) : les guides la traversent de
 * haut en bas, le coude reste à hauteur du nom.
 */
export function CellulePersonneArborescence({
  noeud,
  nom,
  href,
  className,
}: {
  noeud: NoeudArborescence;
  nom: string;
  href?: string;
  className?: string;
}) {
  const contenu = (
    <>
      <span
        aria-hidden
        className={cn(
          "flex shrink-0 items-center justify-center rounded-full font-semibold",
          noeud.aUneEquipe
            ? "size-7 bg-marque text-xs text-sur-marque"
            : "size-6 border border-bordure bg-surface text-xs text-texte-doux",
        )}
      >
        {initiales(nom)}
      </span>
      <span className={cn("truncate", noeud.aUneEquipe ? "font-semibold text-texte" : "text-texte")}>{nom}</span>
    </>
  );
  return (
    // `h-px` sur la cellule et `h-full` dessous : le seul moyen pour qu'un
    // enfant d'une cellule prenne toute la hauteur de la LIGNE.
    <td className={cn("h-px p-0", className)}>
      <div className="flex h-full min-h-11 items-stretch pl-2">
        <LiaisonsArborescence noeud={noeud} />
        {href ? (
          <Link href={href} title={nom} className="flex h-11 min-w-0 items-center gap-2 pr-2 hover:text-marque-texte">
            {contenu}
          </Link>
        ) : (
          <span title={nom} className="flex h-11 min-w-0 items-center gap-2 pr-2">
            {contenu}
          </span>
        )}
      </div>
    </td>
  );
}

/**
 * Les traits de liaison d'une ligne : un guide vertical par niveau
 * au-dessus d'elle (s'il continue), puis son propre coude « ├ » ou « └ »,
 * à mi-hauteur du nom (22 px, la moitié de `h-11`).
 */
export function LiaisonsArborescence({ noeud }: { noeud: NoeudArborescence }) {
  if (noeud.profondeur === 0) return null;
  return (
    <span aria-hidden className="flex shrink-0 items-stretch" data-liaisons>
      {noeud.guides.map((continue_, k) => (
        <span key={k} className="relative w-5">
          {continue_ ? <span className="absolute inset-y-0 left-2.5 w-px bg-bordure-forte" /> : null}
        </span>
      ))}
      <span className="relative w-5">
        <span className={cn("absolute top-0 left-2.5 w-px bg-bordure-forte", noeud.derniere ? "h-5.5" : "bottom-0")} />
        <span className="absolute top-5.5 left-2.5 h-px w-2.5 bg-bordure-forte" />
      </span>
    </span>
  );
}

/** Les initiales d'un nom : « Louis Dubarry » → « LD ». */
export function initiales(nom: string): string {
  return nom
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((mot) => mot[0]!.toUpperCase())
    .join("");
}
