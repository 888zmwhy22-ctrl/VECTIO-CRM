/**
 * L'organigramme dessiné (décision de Louis du 10/12/2026) : une bulle par
 * personne — initiales, nom, rôle —, reliée par des traits fins à ses N-1,
 * un arbre par société. Une grande équipe s'ouvre repliée (`SEUIL_REPLI`),
 * et se déplie d'un clic : un `<details>` natif, sans script.
 *
 * Les gestes (responsable, agence, délégation de signature) restent dans
 * « Rattachements », sous l'arbre : chaque bulle y mène d'un clic.
 * Composant SERVEUR : il ne fait que dessiner ce que la page lui passe.
 */

import { ChevronDown } from "lucide-react";
import { CADRE_CARTE_CHIFFRE } from "@/components/ui/carte-chiffre";
import { SEUIL_REPLI, type ArbreSociete, type Noeud } from "@/lib/organigramme";
import { cn } from "@/lib/utils";

export type FicheBulle = {
  nom: string;
  initiales: string;
  role: string;
  poste: string | null;
  agence: string | null;
  etoile: string | null;
};

function Bulle({ id, fiche, moi }: { id: string; fiche: FicheBulle; moi: boolean }) {
  return (
    <a
      href={`#rattachement-${id}`}
      data-bulle={id}
      className={cn(
        "flex w-44 flex-col items-center gap-1.5 rounded-xl border bg-surface px-3 py-3 text-center shadow-sm transition-colors hover:border-bordure-forte hover:bg-surface-haute",
        moi ? "border-marque ring-2 ring-marque/30" : "border-bordure",
      )}
      title="Voir et modifier son rattachement"
    >
      <span
        className={cn(
          "flex size-10 items-center justify-center rounded-full text-sm font-bold",
          moi ? "bg-marque text-sur-marque" : "border border-bordure bg-surface-basse text-texte",
        )}
        aria-hidden
      >
        {fiche.initiales}
      </span>
      <span className="w-full truncate text-sm font-semibold text-texte">
        {fiche.nom}
        {moi ? <span className="font-normal text-texte-doux"> · vous</span> : null}
      </span>
      <span className="w-full truncate text-xs text-texte-doux">
        {fiche.role}
        {fiche.etoile}
      </span>
      {fiche.poste || fiche.agence ? (
        <span className="w-full truncate text-xs text-texte-faible">{[fiche.poste, fiche.agence].filter(Boolean).join(" · ")}</span>
      ) : null}
    </a>
  );
}

function Branche({ noeud, fiches, moiId }: { noeud: Noeud; fiches: Map<string, FicheBulle>; moiId: string | null }) {
  const fiche = fiches.get(noeud.id);
  if (!fiche) return null;
  return (
    <li data-noeud={noeud.id}>
      <Bulle id={noeud.id} fiche={fiche} moi={noeud.id === moiId} />
      {noeud.enfants.length > 0 ? (
        <details open={noeud.enfants.length <= SEUIL_REPLI} className="group flex flex-col items-center" data-equipe={noeud.enfants.length}>
          <summary className="relative mx-auto mt-0 flex w-max cursor-pointer list-none flex-col items-center [&::-webkit-details-marker]:hidden">
            <span className="h-3 w-px bg-bordure-forte" aria-hidden />
            <span className="flex items-center gap-1 rounded-full border border-bordure bg-surface px-2 py-0.5 text-xs text-texte-doux tabular-nums hover:text-texte">
              {noeud.enfants.length} N-1{noeud.taille > noeud.enfants.length ? ` · ${noeud.taille} en tout` : ""}
              <ChevronDown className="size-3 transition-transform group-open:rotate-180" aria-hidden />
            </span>
          </summary>
          <ul className="organigramme-rangee organigramme-enfants">
            {noeud.enfants.map((enfant) => (
              <Branche key={enfant.id} noeud={enfant} fiches={fiches} moiId={moiId} />
            ))}
          </ul>
        </details>
      ) : null}
    </li>
  );
}

export function ArbreOrganigramme({ arbres, fiches, moiId }: { arbres: ArbreSociete[]; fiches: Map<string, FicheBulle>; moiId: string | null }) {
  return (
    <div className="space-y-5" data-organigramme>
      {arbres.map((arbre) => (
        <section key={arbre.code} className={cn(CADRE_CARTE_CHIFFRE, "p-0")} data-arbre-societe={arbre.code}>
          <div className="flex items-baseline justify-between gap-3 border-b border-bordure px-5 py-3">
            <h3 className="label-vectio">{arbre.nom}</h3>
            <span className="text-xs text-texte-doux tabular-nums">
              {arbre.effectif} personne{arbre.effectif > 1 ? "s" : ""}
            </span>
          </div>
          {/* Un arbre large défile de côté dans sa carte, jamais la page. */}
          <div className="overflow-x-auto px-5 py-6">
            <ul className="organigramme-rangee organigramme-racines mx-auto w-max min-w-full">
              {arbre.racines.map((racine) => (
                <Branche key={racine.id} noeud={racine} fiches={fiches} moiId={moiId} />
              ))}
            </ul>
          </div>
        </section>
      ))}
    </div>
  );
}
