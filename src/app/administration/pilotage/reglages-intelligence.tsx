"use client";

/**
 * =============================================================================
 *  Le score de compte : poids et directions attendues (lot « Intelligence de
 *  compte »)
 * =============================================================================
 *  Six poids dont la somme fait 100 — l'écran la montre en direct, le service
 *  la refuse sinon — et les directions qu'on s'attend à trouver sur la carte
 *  d'un compte. Journalisé : un poids changé reclasse les comptes de tous.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Bouton, Carte, Champ, EnTeteCarte } from "@/components/ui/primitives";
import { FAMILLES_DIRECTION } from "@/lib/referentiels";
import { CRITERES_SCORE, TOTAL_DES_POIDS, type CritereScore, type PoidsScore } from "@/lib/score-compte";
import { cn } from "@/lib/utils";
import { modifierReglagesIntelligence } from "@/app/administration/pilotage/actions-intelligence";

/** Le nom du champ de chaque critère, côté service. */
const CHAMP: Record<CritereScore, string> = {
  signaux: "poidsSignaux",
  relation: "poidsRelation",
  couverture: "poidsCouverture",
  nosGens: "poidsNosGens",
  besoins: "poidsBesoins",
  dsi: "poidsDsi",
};

export function ReglagesIntelligence({
  poids,
  directionsAttendues,
}: {
  poids: PoidsScore;
  directionsAttendues: string[];
}) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [valeurs, setValeurs] = useState<Record<CritereScore, string>>(
    Object.fromEntries(CRITERES_SCORE.map(({ cle }) => [cle, String(poids[cle])])) as Record<CritereScore, string>,
  );
  const [familles, setFamilles] = useState<string[]>(directionsAttendues);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);

  const somme = CRITERES_SCORE.reduce((total, { cle }) => total + (Number(valeurs[cle]) || 0), 0);

  function enregistrer() {
    setMessage(null);
    demarrer(async () => {
      const entree = Object.fromEntries(CRITERES_SCORE.map(({ cle }) => [CHAMP[cle], valeurs[cle]]));
      const resultat = await modifierReglagesIntelligence({
        ...(entree as Record<string, string>),
        directionsAttendues: FAMILLES_DIRECTION.map((f) => f.valeur).filter((f) => familles.includes(f)),
      } as Parameters<typeof modifierReglagesIntelligence>[0]);
      setMessage({ ok: resultat.succes, texte: resultat.succes ? "Réglage du score enregistré." : resultat.message });
      router.refresh();
    });
  }

  return (
    <Carte data-bloc-reglage="score-comptes">
      <EnTeteCarte
        titre="Score des comptes"
        sousTitre="Les poids des six critères (leur somme fait 100) et les directions attendues sur la carte d'un compte. Changer un poids reclasse les comptes de tout le monde."
      />
      <div className="grid gap-x-6 gap-y-3 p-5 sm:grid-cols-2 lg:grid-cols-3">
        {CRITERES_SCORE.map(({ cle, libelle }) => (
          <label key={cle} className="flex flex-col gap-1 text-sm">
            <span className="font-semibold">{libelle}</span>
            <Champ
              type="number"
              min={0}
              max={100}
              value={valeurs[cle]}
              onChange={(evenement) => setValeurs({ ...valeurs, [cle]: evenement.target.value })}
            />
          </label>
        ))}
      </div>
      <p className={cn("px-5 text-sm font-semibold", somme === TOTAL_DES_POIDS ? "text-succes" : "text-danger")}>
        Somme : {somme} / {TOTAL_DES_POIDS}
      </p>
      <fieldset className="px-5 pt-4">
        <legend className="text-sm font-semibold">Directions attendues sur la carte d&apos;un compte</legend>
        <p className="text-xs text-texte-doux">Une direction attendue sans personne, ou sans décideur, est un trou de la carte.</p>
        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
          {FAMILLES_DIRECTION.map((famille) => (
            <label key={famille.valeur} className="flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-4 cursor-pointer accent-marque"
                checked={familles.includes(famille.valeur)}
                onChange={(evenement) =>
                  setFamilles(
                    evenement.target.checked
                      ? [...familles, famille.valeur]
                      : familles.filter((f) => f !== famille.valeur),
                  )
                }
              />
              {famille.libelle}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex items-center justify-end gap-3 p-5">
        {message ? (
          <span role="status" className={cn("text-sm", message.ok ? "text-succes" : "text-danger")}>
            {message.texte}
          </span>
        ) : null}
        <Bouton variante="principal" disabled={enCours || somme !== TOTAL_DES_POIDS} onClick={enregistrer}>
          {enCours ? <Loader2 className="size-3.5 animate-spin" /> : null}
          Enregistrer le score
        </Bouton>
      </div>
    </Carte>
  );
}
