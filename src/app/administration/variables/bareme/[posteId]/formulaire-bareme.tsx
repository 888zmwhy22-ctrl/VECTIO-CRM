"use client";

/**
 * =============================================================================
 *  L'éditeur d'un barème (lot « Variable »)
 * =============================================================================
 *  Une section par composante du référentiel, dans son ordre. Chaque section
 *  ne montre que les champs que son type lit (`CHAMPS_DU_TYPE`) : une prime
 *  n'a pas de paliers, un bonus n'a pas de montant fixe. Les valeurs se
 *  saisissent en euros et en pourcents ; le serveur les convertit en
 *  centimes et centièmes (règle 27) et refuse ce qu'il ne sait pas lire.
 * =============================================================================
 */

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Bouton, Carte, Champ, EnTeteCarte } from "@/components/ui/primitives";
import { ChampFormulaire } from "@/components/ui/champ-formulaire";
import {
  CHAMPS_DU_TYPE,
  COMPOSANTES_PROPOSEES,
  JOURS_ACQUISITION_PAR_DEFAUT,
  DELAI_CONFIRMATION_PAR_DEFAUT,
  MOIS_ACQUISITION_PAR_DEFAUT,
  PAS_CONSULTANTS_PAR_DEFAUT,
  type BaremeLu,
} from "@/lib/baremes";
import { TYPES_COMPOSANTE_VARIABLE } from "@/lib/referentiels";
import { enregistrerBareme } from "@/app/administration/variables/actions";

const PALIERS_PROPOSES = 6;

/** Centimes → texte en euros pour un champ (« 1000 », « 12,5 »). */
function enEuros(centimes: number | null | undefined): string {
  return centimes === null || centimes === undefined ? "" : (centimes / 100).toLocaleString("fr-FR", { useGrouping: false });
}

export function FormulaireBareme({
  posteId,
  depart,
  dateEffet,
  dateFigee,
}: {
  posteId: string;
  depart: BaremeLu | null;
  dateEffet: string;
  /** Corriger une version existante : sa date reste la sienne. */
  dateFigee: boolean;
}) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [message, setMessage] = useState<{ ton: "succes" | "danger"; texte: string; erreurs?: string[] } | null>(null);

  // PAR `onSubmit` ET NON PAR `action` : React 19 vide un formulaire non
  // contrôlé à la fin d'une action, même refusée — un barème de neuf
  // composantes ressaisi à cause d'une virgule de trop serait inacceptable.
  function soumettre(evenement: FormEvent<HTMLFormElement>) {
    evenement.preventDefault();
    const donnees = new FormData(evenement.currentTarget);
    setMessage(null);
    demarrer(async () => {
      const resultat = await enregistrerBareme(posteId, donnees);
      if (!resultat.succes) {
        setMessage({
          ton: "danger",
          texte: resultat.message,
          erreurs: "erreurs" in resultat && resultat.erreurs ? Object.values(resultat.erreurs).flat() : undefined,
        });
        return;
      }
      router.push("/administration/variables");
      router.refresh();
    });
  }

  return (
    <form onSubmit={soumettre} className="space-y-6">
      <Carte>
        <EnTeteCarte
          titre="Date d'effet"
          sousTitre="Le premier jour où cette version s'applique. Pour une composante trimestrielle, elle ne vaut qu'à partir du trimestre suivant si elle tombe en cours de trimestre."
        />
        <div className="px-5 py-4">
          {dateFigee ? <input type="hidden" name="dateEffet" value={dateEffet} /> : null}
          <ChampFormulaire id="dateEffet" libelle="À partir du" obligatoire>
            <Champ
              id="dateEffet"
              name={dateFigee ? undefined : "dateEffet"}
              type="date"
              defaultValue={dateEffet}
              disabled={dateFigee}
              className="w-48"
              required
            />
          </ChampFormulaire>
        </div>
      </Carte>

      {/* Lot B : seules les trois primes du Business Manager se règlent. */}
      {TYPES_COMPOSANTE_VARIABLE.filter((entree) => COMPOSANTES_PROPOSEES.includes(entree.valeur)).map((entree) => {
        const type = entree.valeur;
        const champs = CHAMPS_DU_TYPE[type];
        const existante = depart?.composantes.find((composante) => composante.type === type);
        const paliers = [...(existante?.paliers ?? [])].sort((a, b) => a.seuil - b.seuil);
        return (
          <Carte key={type}>
            <EnTeteCarte
              titre={
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    name={`${type}.active`}
                    defaultChecked={existante?.active ?? false}
                    className="size-4 accent-marque"
                  />
                  {entree.libelle}
                </label>
              }
              sousTitre={entree.aide}
            />
            <div className="flex flex-wrap gap-4 px-5 py-4">
              {champs.montant ? (
                <ChampFormulaire id={`${type}.montant`} libelle="Montant (€)">
                  <Champ id={`${type}.montant`} name={`${type}.montant`} inputMode="decimal" defaultValue={enEuros(existante?.montantCentimes)} className="w-40" />
                </ChampFormulaire>
              ) : null}
              {champs.jours && !champs.mois ? (
                <ChampFormulaire id={`${type}.joursAcquisition`} libelle="Jours travaillés pour l'acquérir">
                  <Champ
                    id={`${type}.joursAcquisition`}
                    name={`${type}.joursAcquisition`}
                    inputMode="numeric"
                    defaultValue={existante?.joursAcquisition ?? JOURS_ACQUISITION_PAR_DEFAUT}
                    className="w-40"
                  />
                </ChampFormulaire>
              ) : null}
              {champs.mois ? (
                <ChampFormulaire id={`${type}.moisAcquisition`} libelle="Durée de mission pour l'acquérir (mois)">
                  <Champ
                    id={`${type}.moisAcquisition`}
                    name={`${type}.moisAcquisition`}
                    inputMode="numeric"
                    defaultValue={existante?.moisAcquisition ?? MOIS_ACQUISITION_PAR_DEFAUT}
                    className="w-40"
                  />
                </ChampFormulaire>
              ) : null}
              {champs.pas ? (
                <ChampFormulaire id={`${type}.pasConsultants`} libelle="Écart entre deux paliers (consultants)">
                  <Champ
                    id={`${type}.pasConsultants`}
                    name={`${type}.pasConsultants`}
                    inputMode="numeric"
                    defaultValue={existante?.pasConsultants ?? PAS_CONSULTANTS_PAR_DEFAUT}
                    className="w-40"
                  />
                </ChampFormulaire>
              ) : null}
              {champs.delai ? (
                <ChampFormulaire id={`${type}.delaiMois`} libelle="Délai après le premier D+ (mois)">
                  <Champ
                    id={`${type}.delaiMois`}
                    name={`${type}.delaiMois`}
                    inputMode="numeric"
                    defaultValue={existante?.delaiMois ?? DELAI_CONFIRMATION_PAR_DEFAUT}
                    className="w-40"
                  />
                </ChampFormulaire>
              ) : null}
              {champs.taux ? (
                <ChampFormulaire id={`${type}.taux`} libelle={type === "MODULATION_INTERCONTRAT" ? "Réduction du bonus (%)" : "Pourcentage (%)"}>
                  <Champ id={`${type}.taux`} name={`${type}.taux`} inputMode="decimal" defaultValue={enEuros(existante?.tauxCentiemes)} className="w-40" />
                </ChampFormulaire>
              ) : null}
              {champs.seuil ? (
                <ChampFormulaire id={`${type}.seuil`} libelle="Seuil de marge (€, facultatif)">
                  <Champ id={`${type}.seuil`} name={`${type}.seuil`} inputMode="decimal" defaultValue={enEuros(existante?.seuilCentimes)} className="w-40" />
                </ChampFormulaire>
              ) : null}
              {champs.seuilJours ? (
                <ChampFormulaire id={`${type}.seuilJours`} libelle="Jours d'intercontrat au-delà desquels réduire">
                  <Champ id={`${type}.seuilJours`} name={`${type}.seuilJours`} inputMode="numeric" defaultValue={existante?.seuilJours ?? ""} className="w-40" />
                </ChampFormulaire>
              ) : null}
              {champs.paliers ? (
                <div className="w-full space-y-2">
                  <p className="text-xs text-texte-doux">
                    {champs.paliers === "NOMBRE"
                      ? "Paliers : nombre de D+ acquis dans le trimestre → montant. Seul le plus haut atteint est payé."
                      : "Paliers : pourcentage d'atteinte de l'objectif → montant, ou pourcentage de la marge du trimestre. Seul le plus haut atteint est payé."}
                  </p>
                  {Array.from({ length: PALIERS_PROPOSES }, (_, n) => {
                    const palier = paliers[n];
                    const seuil =
                      palier === undefined ? "" : champs.paliers === "NOMBRE" ? String(palier.seuil) : enEuros(palier.seuil);
                    return (
                      <div key={n} className="flex flex-wrap items-center gap-2">
                        <Champ
                          name={`${type}.p${n}.seuil`}
                          defaultValue={seuil}
                          inputMode="decimal"
                          aria-label={champs.paliers === "NOMBRE" ? `Palier ${n + 1} : nombre de D+` : `Palier ${n + 1} : atteinte (%)`}
                          placeholder={champs.paliers === "NOMBRE" ? "Nb de D+" : "Atteinte %"}
                          className="h-8 w-32 text-xs"
                        />
                        <span className="text-xs text-texte-doux">→</span>
                        <Champ
                          name={`${type}.p${n}.montant`}
                          defaultValue={enEuros(palier?.montantCentimes)}
                          inputMode="decimal"
                          aria-label={`Palier ${n + 1} : montant (€)`}
                          placeholder="Montant €"
                          className="h-8 w-32 text-xs"
                        />
                        {champs.paliers === "ATTEINTE" ? (
                          <Champ
                            name={`${type}.p${n}.taux`}
                            defaultValue={enEuros(palier?.tauxCentiemes)}
                            inputMode="decimal"
                            aria-label={`Palier ${n + 1} : ou pourcentage de la marge`}
                            placeholder="ou % marge"
                            className="h-8 w-32 text-xs"
                          />
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </div>
          </Carte>
        );
      })}

      {message ? (
        <div role="alert" className="rounded-lg border border-danger/30 bg-danger-doux px-4 py-3 text-xs text-danger">
          <p>{message.texte}</p>
          {message.erreurs?.length ? (
            <ul className="mt-1 list-disc pl-4">
              {message.erreurs.map((erreur) => (
                <li key={erreur}>{erreur}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      <Bouton type="submit" variante="principal" disabled={enCours}>
        Enregistrer cette version
      </Bouton>
    </form>
  );
}
