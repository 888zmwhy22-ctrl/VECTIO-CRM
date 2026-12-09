"use client";

/**
 * Les chiffres du mois, saisis par qui pilote la qualité (09/12/2026) : CA
 * réalisé, DSO, trésorerie, factures échues, absentéisme — une ligne par
 * chiffre et par société. Chaque case s'enregistre seule ; le service vérifie
 * tout (`enregistrerSaisieMensuelle`) et journalise qui, quand.
 */

import { useActionState } from "react";
import { Bouton, Champ } from "@/components/ui/primitives";
import { saisirChiffreDuMois } from "@/app/qualite/indicateurs/actions";
import { formaterValeurMgt } from "@/lib/indicateurs-mgt";

type Saisie = { societe: string; code: string; valeurCentiemes: number; saisiePar: string | null; saisieLe: Date };

export function SaisieMensuelle({
  mois,
  societes,
  chiffres,
  saisies,
}: {
  mois: string;
  societes: { valeur: string; libelle: string }[];
  chiffres: { code: string; libelle: string; unite: string }[];
  saisies: Saisie[];
}) {
  return (
    <div className="overflow-x-auto" data-saisie-mensuelle>
      <table className="w-full min-w-max text-sm">
        <thead>
          <tr className="text-xs text-texte-doux">
            <th className="border-b border-bordure px-3 py-2 text-left font-semibold">Chiffre</th>
            {societes.map((societe) => (
              <th key={societe.valeur} className="border-b border-bordure px-3 py-2 text-left font-semibold">
                {societe.libelle}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {chiffres.map((chiffre) => (
            <tr key={chiffre.code} className="border-b border-bordure last:border-b-0">
              <td className="px-3 py-2 text-texte">
                {chiffre.libelle} <span className="text-xs text-texte-doux">({chiffre.unite})</span>
              </td>
              {societes.map((societe) => (
                <td key={societe.valeur} className="px-3 py-2 align-top">
                  <Case
                    mois={mois}
                    societe={societe.valeur}
                    code={chiffre.code}
                    unite={chiffre.unite}
                    saisie={saisies.find((s) => s.societe === societe.valeur && s.code === chiffre.code) ?? null}
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Case({ mois, societe, code, unite, saisie }: { mois: string; societe: string; code: string; unite: string; saisie: Saisie | null }) {
  const [etat, envoyer, enCours] = useActionState(saisirChiffreDuMois, null);
  return (
    <form action={envoyer} className="space-y-1" data-case-saisie={`${societe}:${code}`}>
      <input type="hidden" name="mois" value={mois} />
      <input type="hidden" name="societe" value={societe} />
      <input type="hidden" name="code" value={code} />
      <div className="flex items-center gap-1.5">
        <Champ
          name="valeur"
          aria-label={`${code} ${societe}`}
          defaultValue={saisie ? String(saisie.valeurCentiemes / 100).replace(".", ",") : ""}
          className="h-9 w-32"
          inputMode="decimal"
        />
        <Bouton type="submit" taille="sm" variante="secondaire" disabled={enCours}>
          {enCours ? "…" : "OK"}
        </Bouton>
      </div>
      {etat?.succes === false ? <p className="text-xs text-danger">{etat.erreurs?.valeur?.[0] ?? etat.message}</p> : null}
      {saisie ? (
        <p className="text-xs text-texte-doux">
          {formaterValeurMgt(saisie.valeurCentiemes, unite)} · {saisie.saisiePar ?? "—"}, le {new Date(saisie.saisieLe).toLocaleDateString("fr-FR")}
        </p>
      ) : (
        <p className="text-xs text-texte-doux">Pas encore saisi</p>
      )}
    </form>
  );
}
