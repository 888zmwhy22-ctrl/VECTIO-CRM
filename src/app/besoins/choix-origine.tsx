"use client";

/**
 * =============================================================================
 *  L'origine d'un besoin, d'un clic (09/12/2026, indicateurs qualité)
 * =============================================================================
 *  Des PUCES pour l'origine, une liste pour la plateforme quand c'en est une,
 *  et la case « Appel d'offres », cochée d'office pour une plateforme ou un
 *  appel d'offres public. Les valeurs partent dans des champs cachés ; c'est
 *  le SERVICE qui décide (`preparerOrigineDuBesoin`) et exige l'origine à la
 *  création à l'écran.
 * =============================================================================
 */

import { useState } from "react";
import { ListeChoix } from "@/components/ui/liste-choix";
import { ORIGINE_NON_RENSEIGNEE, ORIGINE_PLATEFORME, ORIGINES_APPEL_OFFRES } from "@/lib/referentiels";
import { cn } from "@/lib/utils";

type Option = { valeur: string; libelle: string };

export function ChoixOrigineBesoin({
  origines,
  plateformes,
  origineInitiale,
  plateformeInitiale,
  appelOffresInitial,
  erreurOrigine,
  erreurPlateforme,
}: {
  origines: readonly Option[];
  plateformes: readonly Option[];
  origineInitiale: string;
  plateformeInitiale: string;
  appelOffresInitial: boolean;
  erreurOrigine?: string;
  erreurPlateforme?: string;
}) {
  const [origine, setOrigine] = useState(origineInitiale === ORIGINE_NON_RENSEIGNEE ? "" : origineInitiale);
  const [plateforme, setPlateforme] = useState(plateformeInitiale);
  const [appelOffres, setAppelOffres] = useState(appelOffresInitial);
  const imposee = ORIGINES_APPEL_OFFRES.includes(origine);

  const choisir = (code: string) => {
    setOrigine(code);
    if (ORIGINES_APPEL_OFFRES.includes(code)) setAppelOffres(true);
  };

  return (
    <div className="space-y-3" data-choix-origine>
      {/* Vide si rien n'est choisi : le service dit alors ce qui manque. */}
      <input type="hidden" name="origine" value={origine} />
      <input type="hidden" name="plateformeCode" value={origine === ORIGINE_PLATEFORME ? plateforme : ""} />
      <input type="hidden" name="appelOffres" value={imposee || appelOffres ? "true" : "false"} />

      <div role="radiogroup" aria-label="Origine du besoin" className="flex flex-wrap gap-1.5">
        {origines.map((option) => {
          const choisie = option.valeur === origine;
          return (
            <button
              key={option.valeur}
              type="button"
              role="radio"
              aria-checked={choisie}
              data-origine={option.valeur}
              onClick={() => choisir(option.valeur)}
              className={cn(
                "rounded-full border px-3 py-1 text-sm font-medium transition-colors",
                choisie
                  ? "border-marque bg-marque text-sur-marque"
                  : "border-bordure bg-surface text-texte hover:border-marque-texte hover:text-marque-texte",
              )}
            >
              {option.libelle}
            </button>
          );
        })}
      </div>
      {erreurOrigine ? (
        <p className="text-xs text-danger" data-erreur-origine>
          {erreurOrigine}
        </p>
      ) : null}

      {origine === ORIGINE_PLATEFORME ? (
        <div className="max-w-sm space-y-1">
          <span className="text-xs font-medium text-texte-doux">Quelle plateforme ?</span>
          <ListeChoix
            id="plateformeCode-choix"
            aria-label="Plateforme de référencement"
            options={plateformes}
            valeur={plateforme}
            surChangement={setPlateforme}
            placeholder="— Choisir —"
            enErreur={Boolean(erreurPlateforme)}
          />
          {erreurPlateforme ? <p className="text-xs text-danger">{erreurPlateforme}</p> : null}
        </div>
      ) : null}

      <label className="flex items-center gap-2 text-sm text-texte">
        <input
          type="checkbox"
          className="size-4 accent-marque"
          checked={imposee || appelOffres}
          disabled={imposee}
          onChange={(evenement) => setAppelOffres(evenement.target.checked)}
          data-case-appel-offres
        />
        Appel d&apos;offres
        {imposee ? <span className="text-xs text-texte-doux">(cochée d&apos;office pour cette origine)</span> : null}
      </label>
    </div>
  );
}
