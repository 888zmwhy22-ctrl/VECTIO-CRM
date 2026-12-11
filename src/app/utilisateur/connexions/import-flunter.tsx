"use client";

/**
 * Le bouton « Importer mes appels Flunter » et son compte rendu : combien
 * consignés, combien déjà connus, et chaque appel écarté AVEC SA RAISON —
 * un import qui tairait ses écarts ferait croire à un compte complet.
 */

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import { importerMesAppelsFlunter } from "@/app/utilisateur/connexions/actions";

type Resultat = Awaited<ReturnType<typeof importerMesAppelsFlunter>>;

const PERIODES = [
  { jours: 1, libelle: "Aujourd'hui" },
  { jours: 7, libelle: "7 derniers jours" },
  { jours: 30, libelle: "30 derniers jours" },
] as const;

export function ImportFlunter() {
  const [enCours, demarrer] = useTransition();
  const [resultat, setResultat] = useState<Resultat | null>(null);

  function importer(jours: number) {
    demarrer(async () => setResultat(await importerMesAppelsFlunter(jours)));
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {PERIODES.map((periode) => (
          <Bouton key={periode.jours} type="button" disabled={enCours} onClick={() => importer(periode.jours)} variante={periode.jours === 7 ? "principal" : "secondaire"}>
            {periode.libelle}
          </Bouton>
        ))}
        {enCours ? <Loader2 aria-hidden className="size-4 animate-spin text-marque-texte" /> : null}
      </div>
      {resultat ? (
        resultat.succes ? (
          <div role="status" className="space-y-2 text-sm text-texte-doux">
            <p>
              <strong className="text-texte">{resultat.bilan.consignes}</strong> appel(s) consigné(s) en cold call ·{" "}
              {resultat.bilan.dejaConnus} déjà importé(s)
              {resultat.bilan.resultatsMisAJour > 0 ? (
                <span data-flunter-resultats-mis-a-jour>
                  {" "}· {resultat.bilan.resultatsMisAJour} résultat(s) mis à jour depuis Flunter
                </span>
              ) : null}
              {resultat.bilan.ecartes.length > 0 ? ` · ${resultat.bilan.ecartes.length} non consigné(s) :` : "."}
            </p>
            {resultat.bilan.retour.statutsMisAJour > 0 || resultat.bilan.retour.statutsRefuses > 0 ? (
              <p data-flunter-retour>
                Statut repris de Flunter sur {resultat.bilan.retour.statutsMisAJour} contact(s)
                {resultat.bilan.retour.statutsRefuses > 0
                  ? ` · ${resultat.bilan.retour.statutsRefuses} non modifié(s) : fiche hors de votre périmètre.`
                  : "."}
              </p>
            ) : null}
            {resultat.bilan.ecartes.length > 0 ? (
              <ul className="space-y-1 rounded-lg border border-bordure bg-surface-basse px-4 py-3">
                {resultat.bilan.ecartes.slice(0, 50).map((ecarte, index) => (
                  <li key={index} className="text-xs leading-relaxed">
                    <span className="font-semibold text-texte">{ecarte.repere}</span> — {ecarte.motif}
                  </li>
                ))}
                {resultat.bilan.ecartes.length > 50 ? (
                  <li className="text-xs text-texte-faible">… et {resultat.bilan.ecartes.length - 50} autre(s).</li>
                ) : null}
              </ul>
            ) : null}
            {/* Lot 14 : consignés, mais sur un contact qu'un collègue suivait. */}
            {resultat.bilan.signales.length > 0 ? (
              <ul data-appels-signales="" className="space-y-1 rounded-lg border border-attention/40 bg-attention-doux px-4 py-3">
                {resultat.bilan.signales.slice(0, 50).map((signale, index) => (
                  <li key={index} className="text-xs leading-relaxed">
                    <span className="font-semibold text-texte">{signale.repere}</span> — {signale.motif}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : (
          <p role="alert" className="text-sm text-danger">
            {resultat.message}
          </p>
        )
      ) : null}
    </div>
  );
}
