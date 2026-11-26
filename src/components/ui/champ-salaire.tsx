"use client";

/**
 * =============================================================================
 *  La saisie d'un salaire — UNE pour tout le CRM (corrections terrain V1)
 * =============================================================================
 *  Prétention, proposition, rémunération du consultant, demain la moulinette
 *  TJM : un salaire se tape en euros (« 3 500 », « 25 380,50 »), on dit s'il
 *  est brut ANNUEL ou brut MENSUEL, et l'équivalent s'affiche dessous. Aucun
 *  minimum, aucun avertissement (décision de Louis) : l'équivalent suffit à
 *  voir une faute de frappe.
 *
 *  CE QUI PART AU SERVEUR est un champ caché `name`, en CENTIMES BRUTS
 *  ANNUELS (règle 27) — le format que le service attend et que l'API
 *  documente. Le serveur revalide (règle 3) : l'écran ne fait que convertir.
 * =============================================================================
 */

import { useId, useState } from "react";
import { Champ } from "@/components/ui/primitives";
import { euros } from "@/lib/baremes";
import { PERIODES_SALAIRE, libelle, type PeriodeSalaire } from "@/lib/referentiels";
import { equivalentSalaire, salaireAnnuelEnCentimes } from "@/lib/salaires";
import { cn } from "@/lib/utils";

/** Un montant en centimes, réécrit pour la saisie : 5 200 000 → « 52000 ». */
function versSaisie(centimes: number | null | undefined): string {
  if (centimes === null || centimes === undefined) return "";
  const enEuros = centimes / 100;
  return Number.isInteger(enEuros) ? String(enEuros) : enEuros.toFixed(2).replace(".", ",");
}

export function ChampSalaire({
  name,
  valeurInitialeCentimes,
  id,
  "aria-label": etiquette,
  compact = false,
  surChangement,
}: {
  /** Le nom du champ caché, en centimes bruts annuels. */
  name: string;
  valeurInitialeCentimes?: number | null;
  id?: string;
  "aria-label"?: string;
  /** Dans une ligne de formulaire étroite (fenêtre de blocage, Propal). */
  compact?: boolean;
  /** Pour un formulaire contrôlé : la valeur annuelle en centimes, ou `null`. */
  surChangement?: (annuelCentimes: number | null) => void;
}) {
  const [texte, setTexte] = useState(versSaisie(valeurInitialeCentimes));
  const [periode, setPeriode] = useState<PeriodeSalaire>("ANNUEL");
  const idAide = useId();

  const annuel = texte.trim() === "" ? null : salaireAnnuelEnCentimes(texte, periode);
  const equivalent = annuel === null ? null : equivalentSalaire(annuel, periode);

  function changer(nouveauTexte: string, nouvellePeriode: PeriodeSalaire) {
    setTexte(nouveauTexte);
    setPeriode(nouvellePeriode);
    surChangement?.(nouveauTexte.trim() === "" ? null : salaireAnnuelEnCentimes(nouveauTexte, nouvellePeriode));
  }

  return (
    <div className={cn("space-y-1", compact ? "w-56" : "w-full")}>
      <div className="flex items-center gap-1.5">
        <Champ
          id={id}
          aria-label={etiquette}
          aria-describedby={idAide}
          inputMode="decimal"
          value={texte}
          onChange={(evenement) => changer(evenement.target.value, periode)}
          placeholder={periode === "MENSUEL" ? "3 500" : "42 000"}
          className={cn("min-w-0 flex-1", compact && "h-8 text-xs")}
        />
        <span className="text-sm text-texte-doux">€</span>
        <div role="group" aria-label="Période du montant" className="flex shrink-0 rounded-md border border-bordure">
          {PERIODES_SALAIRE.map((entree) => (
            <button
              key={entree.valeur}
              type="button"
              aria-pressed={periode === entree.valeur}
              onClick={() => changer(texte, entree.valeur)}
              className={cn(
                "px-2 py-1 text-xs first:rounded-l-md last:rounded-r-md",
                periode === entree.valeur ? "bg-marque-doux font-semibold text-texte" : "text-texte-doux hover:text-texte",
              )}
            >
              {entree.valeur === "ANNUEL" ? "/ an" : "/ mois"}
            </button>
          ))}
        </div>
      </div>
      <p id={idAide} className="text-xs text-texte-faible">
        {annuel === null
          ? texte.trim() === ""
            ? libelle(PERIODES_SALAIRE, periode)
            : "Montant illisible : chiffres, espaces et virgule seulement."
          : `${libelle(PERIODES_SALAIRE, periode)} · soit ${euros(equivalent!.centimes)} ${
              equivalent!.periode === "ANNUEL" ? "brut par an" : "brut par mois"
            }`}
      </p>
      <input type="hidden" name={name} value={annuel ?? ""} />
    </div>
  );
}
