"use client";

/**
 * Le taux d'occupation d'une mission à temps partiel (correction du lot
 * 10a). Vide = plein temps. Depuis le lot 16, les « ETP en mission » comptent
 * des personnes entières : le taux ne joue plus sur eux.
 * Le service vérifie le droit et journalise (règle 15) ; l'écran transmet.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { changerTauxOccupation } from "@/app/missions/actions";

export function TauxOccupation({
  missionId,
  taux,
  modifiable,
}: {
  missionId: string;
  taux: number | null;
  modifiable: boolean;
}) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [valeur, setValeur] = useState(taux === null ? "" : String(taux));
  const [erreur, setErreur] = useState<string | null>(null);

  if (!modifiable) return <span>{taux === null ? "Plein temps" : `${taux} %`}</span>;

  function enregistrer() {
    if (valeur === (taux === null ? "" : String(taux))) return;
    setErreur(null);
    demarrer(async () => {
      const resultat = await changerTauxOccupation(missionId, valeur);
      if (!resultat.succes) setErreur(resultat.message);
      router.refresh();
    });
  }

  return (
    <span className="flex flex-col items-end gap-1">
      <span className="flex items-center gap-1.5">
        <input
          inputMode="numeric"
          aria-label="Taux d'occupation (%)"
          value={valeur}
          placeholder="100"
          disabled={enCours}
          onChange={(evenement) => setValeur(evenement.target.value)}
          onBlur={enregistrer}
          onKeyDown={(evenement) => {
            if (evenement.key === "Enter") (evenement.target as HTMLInputElement).blur();
          }}
          className="h-7 w-16 rounded-md border border-bordure bg-surface-haute px-2 text-right text-sm tabular-nums text-texte outline-none focus:border-marque"
        />
        <span className="text-texte-doux">%</span>
        {enCours ? <Loader2 className="size-3.5 animate-spin text-marque-texte" /> : null}
      </span>
      {erreur ? <span role="alert" className="text-xs text-danger">{erreur}</span> : null}
    </span>
  );
}
