/**
 * =============================================================================
 *  L'arborescence des personnes dans un tableau (décision de Louis du
 *  10/12/2026)
 * =============================================================================
 *  TROIS NIVEAUX (21/12/2026) : la RACINE (le lecteur de « Mon équipe »,
 *  pastille pleine, barre d'accent et marque « moi »), les MANAGERS (une
 *  équipe sous eux : pastille teintée, nom en gras), les FEUILLES.
 *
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

/** Les classes d'une ligne : survol discret, racine et manager mis en avant, ligne choisie. */
export function classesLigneArborescence(noeud: NoeudArborescence, selectionnee = false, racine = false): string {
  return cn(
    "border-b border-bordure/60 transition-colors hover:bg-survol/60",
    racine ? "border-b-bordure-forte bg-surface-basse" : noeud.aUneEquipe && "bg-surface-basse/50",
    selectionnee && "bg-marque/10 hover:bg-marque/10",
  );
}

/** Les attributs d'une ligne, lus par `npm run test:ecrans`. */
export function attributsLigneArborescence(noeud: NoeudArborescence, racine = false) {
  return {
    "data-profondeur": noeud.profondeur,
    "data-manager": noeud.aUneEquipe && !racine ? "" : undefined,
    "data-racine": racine ? "" : undefined,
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
  racine = false,
  libelle,
}: {
  noeud: NoeudArborescence;
  nom: string;
  /** Le texte affiché, s'il diffère du nom (« Louis D. ») ; le nom complet reste au survol. */
  libelle?: string;
  href?: string;
  className?: string;
  /** La racine de l'arbre : le lecteur de « Mon équipe », marqué « moi ». */
  racine?: boolean;
}) {
  const contenu = (
    <>
      <span
        aria-hidden
        className={cn(
          "flex shrink-0 items-center justify-center rounded-full font-semibold",
          racine
            ? "size-8 bg-marque text-xs text-sur-marque"
            : noeud.aUneEquipe
              ? "size-7 border border-marque bg-marque-doux text-xs text-marque-texte"
              : "size-6 border border-bordure bg-surface text-xs text-texte-doux",
        )}
      >
        {initiales(nom)}
      </span>
      <span data-libelle-personne className={cn("truncate", racine ? "font-bold text-texte" : noeud.aUneEquipe ? "font-semibold text-texte" : "text-texte")}>
        {libelle ?? nom}
      </span>
      {racine ? (
        <span data-marque-moi className="shrink-0 rounded-full bg-marque px-2 py-0.5 text-xs font-semibold text-sur-marque">
          moi
        </span>
      ) : null}
    </>
  );
  return (
    // `h-px` sur la cellule et `h-full` dessous : le seul moyen pour qu'un
    // enfant d'une cellule prenne toute la hauteur de la LIGNE.
    <td className={cn("h-px p-0", className)}>
      <div className={cn("flex h-full min-h-11 items-stretch pl-2", racine && "border-l-4 border-marque pl-1")}>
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
