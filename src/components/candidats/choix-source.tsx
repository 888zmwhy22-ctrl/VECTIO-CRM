"use client";

/**
 * =============================================================================
 *  La source d'un candidat, et qui l'a coopté (09/12/2026)
 * =============================================================================
 *  Un seul composant pour le sourcing éclair (des PUCES, un clic) et le
 *  formulaire de modification (une liste). Les valeurs partent dans des champs
 *  cachés — `source`, `coopteParUtilisateurId`, `coopteParCandidatId`,
 *  `coopteParNom` — et c'est le SERVICE qui vérifie tout
 *  (`preparerSourceEtSourcePar`).
 *
 *  « Coopté par » n'apparaît que pour la source « Cooptation » : un collègue,
 *  un consultant, ou un nom libre — un seul des trois.
 * =============================================================================
 */

import { useState } from "react";
import { ListeChoix, optionsDeFiches } from "@/components/ui/liste-choix";
import type { OptionSimple } from "@/lib/options-formulaire";
import { cn } from "@/lib/utils";

export type OptionSource = { valeur: string; libelle: string };

export type Cooptation = {
  coopteParUtilisateurId: string | null;
  coopteParCandidatId: string | null;
  coopteParNom: string | null;
};

type Genre = "COLLEGUE" | "CONSULTANT" | "NOM";

function genreDe(cooptation: Cooptation): Genre {
  if (cooptation.coopteParCandidatId) return "CONSULTANT";
  if (cooptation.coopteParNom) return "NOM";
  return "COLLEGUE";
}

export function ChoixSource({
  sources,
  valeur,
  surChangement,
  mode,
  utilisateurs,
  consultants,
  cooptation,
  surCooptation,
  messageErreur,
}: {
  sources: readonly OptionSource[];
  valeur: string;
  surChangement: (code: string) => void;
  /** « puces » au sourcing éclair (un clic), « liste » ailleurs. */
  mode: "puces" | "liste";
  utilisateurs: readonly OptionSimple[];
  consultants: readonly OptionSimple[];
  cooptation: Cooptation;
  surCooptation: (cooptation: Cooptation) => void;
  messageErreur?: string;
}) {
  const [genre, setGenre] = useState<Genre>(genreDe(cooptation));
  const choisir = (nouveau: Genre) => {
    setGenre(nouveau);
    surCooptation({ coopteParUtilisateurId: null, coopteParCandidatId: null, coopteParNom: null });
  };

  return (
    <div className="space-y-3" data-choix-source>
      <input type="hidden" name="source" value={valeur} />
      {mode === "puces" ? (
        <div role="radiogroup" aria-label="Source" className="flex flex-wrap gap-1.5">
          {sources.map((source) => {
            const choisie = source.valeur === valeur;
            return (
              <button
                key={source.valeur}
                type="button"
                role="radio"
                aria-checked={choisie}
                data-source={source.valeur}
                onClick={() => surChangement(source.valeur)}
                className={cn(
                  "rounded-full border px-3 py-1 text-sm font-medium transition-colors",
                  choisie
                    ? "border-marque bg-marque text-sur-marque"
                    : "border-bordure bg-surface text-texte hover:border-marque-texte hover:text-marque-texte",
                )}
              >
                {source.libelle}
              </button>
            );
          })}
        </div>
      ) : (
        <ListeChoix
          id="source"
          aria-label="Source"
          options={sources}
          valeur={valeur}
          surChangement={surChangement}
          enErreur={Boolean(messageErreur)}
        />
      )}
      {messageErreur ? <p className="text-xs text-danger">{messageErreur}</p> : null}

      {valeur === "COOPTATION" ? (
        <div className="space-y-2 rounded-lg border border-bordure p-3" data-cooptation>
          {/* Les trois partent toujours : celui qu'on n'a pas choisi part VIDE,
              sinon le service garderait l'ancien et en verrait deux. */}
          <input type="hidden" name="coopteParUtilisateurId" value={cooptation.coopteParUtilisateurId ?? ""} />
          <input type="hidden" name="coopteParCandidatId" value={cooptation.coopteParCandidatId ?? ""} />
          <input type="hidden" name="coopteParNom" value={cooptation.coopteParNom ?? ""} />
          <p className="text-xs font-semibold text-texte-doux">Coopté par</p>
          <div role="radiogroup" aria-label="Coopté par" className="flex flex-wrap gap-1.5">
            {(
              [
                ["COLLEGUE", "Un collègue"],
                ["CONSULTANT", "Un consultant"],
                ["NOM", "Une autre personne"],
              ] as const
            ).map(([cle, libelle]) => (
              <button
                key={cle}
                type="button"
                role="radio"
                aria-checked={genre === cle}
                onClick={() => choisir(cle)}
                className={cn(
                  "rounded-md border px-2.5 py-1 text-xs font-medium",
                  genre === cle ? "border-marque bg-marque-doux text-texte" : "border-bordure text-texte-doux hover:text-texte",
                )}
              >
                {libelle}
              </button>
            ))}
          </div>
          {genre === "COLLEGUE" ? (
            <ListeChoix
              aria-label="Collègue qui a coopté"
              options={optionsDeFiches(utilisateurs)}
              valeur={cooptation.coopteParUtilisateurId ?? ""}
              surChangement={(id) => surCooptation({ coopteParUtilisateurId: id || null, coopteParCandidatId: null, coopteParNom: null })}
              libelleVide="Choisir un collègue"
            />
          ) : genre === "CONSULTANT" ? (
            <ListeChoix
              aria-label="Consultant qui a coopté"
              options={optionsDeFiches(consultants)}
              valeur={cooptation.coopteParCandidatId ?? ""}
              surChangement={(id) => surCooptation({ coopteParUtilisateurId: null, coopteParCandidatId: id || null, coopteParNom: null })}
              libelleVide="Choisir un consultant"
              messageVide="Aucun consultant visible."
            />
          ) : (
            <input
              aria-label="Nom de la personne qui a coopté"
              maxLength={120}
              value={cooptation.coopteParNom ?? ""}
              onChange={(evenement) =>
                surCooptation({ coopteParUtilisateurId: null, coopteParCandidatId: null, coopteParNom: evenement.target.value || null })
              }
              placeholder="Prénom Nom"
              className="h-9 w-full rounded-lg border border-bordure bg-surface px-3 text-sm text-texte"
            />
          )}
        </div>
      ) : null}
    </div>
  );
}
