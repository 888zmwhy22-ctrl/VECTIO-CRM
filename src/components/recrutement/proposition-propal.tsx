"use client";

/**
 * =============================================================================
 *  La proposition de la Propal : un statut, et le montant qui va avec
 * =============================================================================
 *  Corrections terrain V1, point 3. Le montant proposé mêlait un salaire en
 *  k€ et un TJM en euros dans un seul champ. Désormais le STATUT choisi
 *  décide du champ montré (`remunerationDe`, règle 35) :
 *    · salarié          → un salaire, en euros annuels ou mensuels
 *                         (`ChampSalaire`), envoyé en centimes bruts annuels ;
 *    · freelance, porté → un TJM en euros par jour.
 *  Les noms des champs envoyés sont ceux que le service attend :
 *  `propositionContrat`, `propositionSalaireCentimes`, `propositionTjm`.
 * =============================================================================
 */

import { useState } from "react";
import { Champ } from "@/components/ui/primitives";
import { ChampSalaire } from "@/components/ui/champ-salaire";
import { ListeChoix } from "@/components/ui/liste-choix";
import { CONTRATS_PROPOSABLES, remunerationDe } from "@/lib/referentiels";

export function PropositionPropal({
  contratInitial,
  salaireInitialCentimes,
  tjmInitial,
  compact = false,
}: {
  contratInitial: string;
  salaireInitialCentimes: number | null;
  tjmInitial: number | null;
  compact?: boolean;
}) {
  const [contrat, setContrat] = useState(contratInitial);
  const remuneration = remunerationDe(contrat);

  return (
    <div className="space-y-2">
      <ListeChoix
        aria-label="Statut proposé"
        name="propositionContrat"
        options={CONTRATS_PROPOSABLES}
        valeur={contrat}
        surChangement={setContrat}
        libelleVide="À choisir"
      />
      {remuneration === "TJM" ? (
        <div className="flex items-center gap-1.5">
          <Champ
            aria-label="TJM proposé"
            name="propositionTjm"
            inputMode="numeric"
            defaultValue={tjmInitial ?? ""}
            placeholder="TJM"
            className={compact ? "h-8 w-28 text-xs" : "w-32"}
          />
          <span className="text-sm text-texte-doux">€ / jour</span>
        </div>
      ) : remuneration === "SALAIRE" ? (
        <ChampSalaire
          aria-label="Salaire proposé"
          name="propositionSalaireCentimes"
          valeurInitialeCentimes={salaireInitialCentimes}
          compact={compact}
        />
      ) : (
        <p className="text-xs text-texte-faible">Choisissez le statut : le montant suit.</p>
      )}
    </div>
  );
}
