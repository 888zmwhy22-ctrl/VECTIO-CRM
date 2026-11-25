/**
 * Le compte rendu chiffré d'un import de contacts (correctif « import des
 * panels », 25/11/2026) : ce que l'import a fait de chaque ligne, montré à la
 * fin de l'assistant ET sur la page de détail du lot — un bilan qu'on ne
 * retrouve plus le lendemain ne se vérifie pas.
 */

import type { LigneRapport } from "@/lib/import/moteur-import";
import { formaterNombre } from "@/lib/utils";

export function RapportImport({ lignes }: { lignes: LigneRapport[] }) {
  if (lignes.length === 0) return null;
  return (
    <dl className="divide-y divide-bordure rounded-lg border border-bordure text-left">
      {lignes.map((ligne) => (
        <div key={ligne.libelle} className="flex items-baseline justify-between gap-4 px-4 py-2.5">
          <dt className="text-sm text-texte-doux">
            {ligne.libelle}
            {ligne.detail ? (
              <span className="mt-0.5 block text-xs text-texte-faible">{ligne.detail}</span>
            ) : null}
          </dt>
          <dd className="shrink-0 text-sm font-semibold tabular-nums text-texte">
            {formaterNombre(ligne.nombre)}
          </dd>
        </div>
      ))}
    </dl>
  );
}
