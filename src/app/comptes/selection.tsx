"use client";

/**
 * =============================================================================
 *  Sélectionner plusieurs comptes pour les attribuer d'un coup (lot 9b)
 * =============================================================================
 *  POURQUOI L'ATTRIBUTION EN MASSE EXISTE : le lot décrit un Founder qui confie
 *  une région à un Directeur, lequel en confie une part à ses Responsables.
 *  Faire cela fiche par fiche sur deux cents comptes ne serait pas utilisé —
 *  et un outil qu'on n'utilise pas est un fichier Excel qui revient.
 *
 *  LA MÉCANIQUE : un fournisseur de contexte CLIENT enveloppe le tableau, qui
 *  reste rendu par le SERVEUR. Seules les feuilles — la case à cocher et la
 *  barre d'action — sont des composants client. C'est ce qui permet de garder
 *  la liste des comptes où elle doit être, dans le service (règle 17), sans
 *  recopier le rendu des lignes dans du code client.
 *
 *  LA SÉLECTION NE SURVIT PAS À UN CHANGEMENT DE PAGE, et c'est voulu :
 *  attribuer des comptes qu'on ne voit plus à l'écran est le genre de geste
 *  qu'on regrette. Elle se vide aussi après une attribution réussie.
 * =============================================================================
 */

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { UserRoundCog, X } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import type { OptionSimple } from "@/lib/options-formulaire";
import { FormulaireAttribution } from "@/app/comptes/attribution";

type Selection = {
  choisis: ReadonlySet<string>;
  basculer: (id: string) => void;
  vider: () => void;
};

const ContexteSelection = createContext<Selection | null>(null);

function useSelection(): Selection {
  const valeur = useContext(ContexteSelection);
  if (!valeur) {
    throw new Error("Composant de sélection utilisé hors de son fournisseur.");
  }
  return valeur;
}

export function FournisseurSelection({ children }: { children: ReactNode }) {
  const [choisis, setChoisis] = useState<ReadonlySet<string>>(new Set());

  const basculer = useCallback((id: string) => {
    setChoisis((actuels) => {
      const suivants = new Set(actuels);
      if (suivants.has(id)) suivants.delete(id);
      else suivants.add(id);
      return suivants;
    });
  }, []);

  const vider = useCallback(() => setChoisis(new Set()), []);

  const valeur = useMemo(() => ({ choisis, basculer, vider }), [choisis, basculer, vider]);

  return <ContexteSelection.Provider value={valeur}>{children}</ContexteSelection.Provider>;
}

/** La case d'une ligne. */
export function CaseCompte({ id, nom }: { id: string; nom: string }) {
  const { choisis, basculer } = useSelection();

  return (
    <input
      type="checkbox"
      checked={choisis.has(id)}
      onChange={() => basculer(id)}
      aria-label={`Sélectionner ${nom}`}
      className="size-4 accent-marque"
    />
  );
}

/**
 * La barre qui apparaît dès qu'une ligne est cochée.
 *
 * ELLE EST COLLÉE EN BAS, et non en haut : on coche en descendant la liste, et
 * une barre en tête d'écran obligerait à remonter pour valider.
 */
export function BarreSelection({ collaborateurs }: { collaborateurs: readonly OptionSimple[] }) {
  const { choisis, vider } = useSelection();
  const [ouvert, setOuvert] = useState(false);
  const nombre = choisis.size;

  if (nombre === 0) return null;

  return (
    <div className="sticky bottom-4 z-40 flex justify-center">
      <div className="flex flex-col items-center gap-2">
        {ouvert ? (
          <FormulaireAttribution
            compteIds={[...choisis]}
            collaborateurs={collaborateurs}
            resume={`${nombre} compte${nombre > 1 ? "s" : ""} sélectionné${nombre > 1 ? "s" : ""}`}
            fermer={() => {
              setOuvert(false);
              vider();
            }}
          />
        ) : null}

        <div className="flex items-center gap-3 rounded-full border border-bordure bg-surface-haute px-4 py-2 shadow-lg">
          <span className="text-xs font-medium text-texte">
            {nombre} compte{nombre > 1 ? "s" : ""} sélectionné{nombre > 1 ? "s" : ""}
          </span>
          <Bouton
            type="button"
            variante="principal"
            taille="sm"
            onClick={() => setOuvert((etait) => !etait)}
            aria-expanded={ouvert}
          >
            <UserRoundCog className="size-3.5" />
            Attribuer
          </Bouton>
          <button
            type="button"
            onClick={vider}
            aria-label="Vider la sélection"
            className="rounded p-1 text-texte-faible transition-colors hover:text-texte"
          >
            <X className="size-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
