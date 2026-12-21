/**
 * =============================================================================
 *  « Par origine » et « Par source » (09/12/2026 ; sur la page Indicateurs
 *  qualité depuis le 10/12/2026)
 * =============================================================================
 *  Deux tableaux qui regroupent les MÊMES faits que les cartes du tableau de
 *  bord, l'un par origine du besoin, l'autre par source du candidat. L'écran
 *  n'additionne que pour la ligne « Total » ; tout le reste vient du service
 *  (`lireOriginesEtSources`).
 * =============================================================================
 */

import { Carte } from "@/components/ui/primitives";
import { formaterNombre } from "@/lib/utils";
import {
  COLONNES_PAR_ORIGINE,
  COLONNES_PAR_SOURCE,
  type LigneParOrigine,
  type LigneParSource,
} from "@/lib/services/tableau-de-bord";

/**
 * « PAR SOURCE » (09/12/2026) : pour chaque outil, combien de sourcés, de
 * candidats en RT, de candidats R+ et de RH+ sur la période — pour voir quel outil rapporte
 * vraiment. Les mêmes faits que les cartes, regroupés par la source du
 * candidat.
 */
export function TableauParSource({
  lignes,
  parType = false,
}: {
  lignes: LigneParSource[];
  /** 21/12/2026 : le même tableau, par type d'acquisition (Annonce, Sourcing). */
  parType?: boolean;
}) {
  const total = (indicateur: (typeof COLONNES_PAR_SOURCE)[number]["indicateur"]) =>
    lignes.reduce((somme, ligne) => somme + ligne.compte[indicateur], 0);
  return (
    <Carte
      aria-label={parType ? "Par type d'acquisition" : "Par source"}
      {...(parType ? { "data-tableau-par-type-acquisition": true } : { "data-tableau-par-source": true })}
      className="p-4 sm:p-5"
    >
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-texte">
          {parType ? "Par type d'acquisition · annonce ou sourcing" : "Par source · quel outil rapporte vraiment"}
        </h2>
        <span className="text-xs text-texte-doux">
          Sourcés comptés par « Sourcé par » ; candidats en RT, R+ et RH+ par qui suit le candidat
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-max text-sm">
          <thead>
            <tr className="text-xs text-texte-doux">
              <th className="border-b border-bordure px-2 py-2 text-left font-semibold">{parType ? "Arrivé par" : "Source"}</th>
              {COLONNES_PAR_SOURCE.map((colonne) => (
                <th key={colonne.indicateur} className="border-b border-bordure px-2 py-2 text-right font-semibold">
                  {colonne.libelle}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lignes.map((ligne) => (
              <tr key={ligne.code} data-source={ligne.code} className="border-b border-bordure last:border-b-0">
                <td className="px-2 py-2 text-texte">{ligne.libelle}</td>
                {COLONNES_PAR_SOURCE.map(({ indicateur }) => (
                  <td
                    key={indicateur}
                    data-indicateur={indicateur}
                    data-realise={ligne.compte[indicateur]}
                    className={`px-2 py-2 text-right tabular-nums ${ligne.compte[indicateur] > 0 ? "font-semibold text-texte" : "text-texte-doux"}`}
                  >
                    {formaterNombre(ligne.compte[indicateur])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr {...(parType ? { "data-total-par-type-acquisition": true } : { "data-total-par-source": true })} className="text-texte">
              <td className="px-2 py-2 font-semibold">Total</td>
              {COLONNES_PAR_SOURCE.map(({ indicateur }) => (
                <td key={indicateur} data-indicateur={indicateur} data-realise={total(indicateur)} className="px-2 py-2 text-right font-semibold tabular-nums">
                  {formaterNombre(total(indicateur))}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </Carte>
  );
}

/**
 * 09/12/2026 — « Par origine » : pour chaque origine de besoin, combien de
 * besoins, de CV envoyés, de RT, de R+ et de D+ sur la période. Les mêmes
 * faits que les cartes Business, regroupés par l'origine du besoin.
 */
export function TableauParOrigine({ lignes }: { lignes: LigneParOrigine[] }) {
  const total = (indicateur: (typeof COLONNES_PAR_ORIGINE)[number]["indicateur"]) =>
    lignes.reduce((somme, ligne) => somme + ligne.compte[indicateur], 0);
  return (
    <Carte aria-label="Par origine" data-tableau-par-origine className="p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-texte">Par origine · d&apos;où viennent les affaires</h2>
        <span className="text-xs text-texte-doux">Chaque fait compté sur l&apos;origine de son besoin</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-max text-sm">
          <thead>
            <tr className="text-xs text-texte-doux">
              <th className="border-b border-bordure px-2 py-2 text-left font-semibold">Origine</th>
              {COLONNES_PAR_ORIGINE.map((colonne) => (
                <th key={colonne.indicateur} className="border-b border-bordure px-2 py-2 text-right font-semibold">
                  {colonne.libelle}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lignes.map((ligne) => (
              <tr key={ligne.code} data-origine={ligne.code} className="border-b border-bordure last:border-b-0">
                <td className="px-2 py-2 text-texte">{ligne.libelle}</td>
                {COLONNES_PAR_ORIGINE.map(({ indicateur }) => (
                  <td
                    key={indicateur}
                    data-indicateur={indicateur}
                    data-realise={ligne.compte[indicateur]}
                    className={`px-2 py-2 text-right tabular-nums ${ligne.compte[indicateur] > 0 ? "font-semibold text-texte" : "text-texte-doux"}`}
                  >
                    {formaterNombre(ligne.compte[indicateur])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr data-total-par-origine className="text-texte">
              <td className="px-2 py-2 font-semibold">Total</td>
              {COLONNES_PAR_ORIGINE.map(({ indicateur }) => (
                <td key={indicateur} data-indicateur={indicateur} data-realise={total(indicateur)} className="px-2 py-2 text-right font-semibold tabular-nums">
                  {formaterNombre(total(indicateur))}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </Carte>
  );
}

