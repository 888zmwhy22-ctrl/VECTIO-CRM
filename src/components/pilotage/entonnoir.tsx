/**
 * =============================================================================
 *  L'entonnoir business
 * =============================================================================
 *  Cold call → P+ → RDV → RT → R+ → D+, avec le taux entre chaque marche, et
 *  le détail par semaine.
 *
 *  CE QUE LE TAUX VEUT DIRE, et il faut le dire à l'écran : c'est un rapport
 *  entre deux VOLUMES de la même période, pas un suivi de cohorte. Un R+ de
 *  cette semaine peut venir d'un cold call du trimestre dernier. Un taux
 *  supérieur à 100 % n'est donc pas une anomalie.
 * =============================================================================
 */

import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import type { Entonnoir } from "@/lib/services/pilotage";
import { cn, formaterNombre } from "@/lib/utils";

/** Jetons de la charte : aucune couleur en dur (règle 1). */
const BARRE = "bg-marque";

export function BlocEntonnoir({
  entonnoir,
  titre = "Entonnoir business",
}: {
  entonnoir: Entonnoir;
  titre?: string;
}) {
  const maximum = Math.max(1, ...entonnoir.entonnoir.map((marche) => marche.nombre));
  const semainesUtiles = entonnoir.semaines.filter(
    (semaine) => Object.keys(semaine.parMarche).length > 0,
  );

  return (
    <Carte>
      <EnTeteCarte
        titre={titre}
        sousTitre={`Sur ${entonnoir.semaines.length} semaines. Le taux compare deux volumes de la même période — ce n'est pas un suivi de cohorte.`}
      />

      <div className="space-y-3.5 p-5">
        {entonnoir.entonnoir.map((marche) => (
          <div key={marche.valeur}>
            <div className="mb-1.5 flex items-baseline justify-between gap-3">
              <span className="truncate text-sm text-texte-doux" title={marche.aide}>
                {marche.libelle}
                {/* Lot 10a : « P+ : 5, dont 3 prospects ». L'étiquette est
                    figée à la prise du rendez-vous. */}
                {marche.dontProspects !== null && marche.nombre > 0 ? (
                  <span className="ml-2 text-xs text-texte-faible">
                    dont {formaterNombre(marche.dontProspects)} prospect{marche.dontProspects > 1 ? "s" : ""}
                  </span>
                ) : null}
              </span>
              <span className="shrink-0 text-sm font-semibold text-texte tabular-nums">
                {formaterNombre(marche.nombre)}
                {marche.tauxDePassage !== null ? (
                  <span
                    className="ml-2 text-xs font-normal text-texte-faible"
                    title="Part de la marche précédente, sur la même période."
                  >
                    {marche.tauxDePassage} %
                  </span>
                ) : null}
              </span>
            </div>
            {/* `role="presentation"` : le chiffre au-dessus porte déjà
                l'information, la barre n'est qu'un repère visuel. */}
            <div role="presentation" className="h-1.5 overflow-hidden rounded-full bg-surface-haute">
              <div
                className={cn("h-full rounded-full transition-all", BARRE)}
                style={{ width: `${Math.round((marche.nombre / maximum) * 100)}%` }}
              />
            </div>
          </div>
        ))}

        {semainesUtiles.length === 0 ? (
          <p className="pt-2 text-xs text-texte-faible">
            Aucune activité consignée sur la période. L&apos;entonnoir se remplit tout seul à
            mesure que les échanges, les RT et les démarrages sont enregistrés.
          </p>
        ) : null}
      </div>

      {semainesUtiles.length > 0 ? (
        <div className="overflow-x-auto border-t border-bordure">
          <table className="w-full min-w-[520px] text-sm">
            <thead>
              <tr className="border-b border-bordure">
                <th className="px-5 py-2 text-left text-[11px] font-medium tracking-wide text-texte-faible uppercase">
                  Semaine du
                </th>
                {entonnoir.entonnoir.map((marche) => (
                  <th
                    key={marche.valeur}
                    className="px-3 py-2 text-right text-[11px] font-medium tracking-wide text-texte-faible uppercase"
                  >
                    {marche.libelle}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-bordure">
              {semainesUtiles.map((semaine) => (
                <tr key={semaine.debut.toISOString()}>
                  <td className="px-5 py-2 whitespace-nowrap text-texte-doux">
                    {semaine.debut.toLocaleDateString("fr-FR", { day: "2-digit", month: "short" })}
                  </td>
                  {entonnoir.entonnoir.map((marche) => {
                    const nombre = semaine.parMarche[marche.valeur] ?? 0;
                    return (
                      <td
                        key={marche.valeur}
                        className={cn(
                          "px-3 py-2 text-right tabular-nums",
                          nombre === 0 ? "text-texte-faible" : "text-texte",
                        )}
                      >
                        {nombre === 0 ? "·" : formaterNombre(nombre)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </Carte>
  );
}
